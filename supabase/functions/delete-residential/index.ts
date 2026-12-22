// Platform admins permanently delete a residential and all of its data.
//
// 1. delete_residential() (SQL, runs as the caller so it can check platform-admin)
//    wipes every row of the residential in one transaction and returns the users
//    whose ONLY tie to the platform was this residential.
// 2. Files under "{residentialId}/" in every storage bucket are removed.
// 3. Those orphaned users (and their avatars) are removed from auth. Anyone who
//    also belongs to another residential, plus platform admins, is never touched:
//    the SQL function excludes them and this function re-checks before each delete.
//
// Needs the service role (auth.admin.deleteUser, storage), so it cannot run client-side.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Buckets whose first path segment is the residential id.
const RESIDENTIAL_BUCKETS = [
  "payment-proofs",
  "incident-attachments",
  "amenity-images",
  "visitor-id-photos",
  "visit-qrcodes",
  "provider-logos",
  "bulletin-attachments",
  "finance-receipts",
];

async function listFilesRecursive(admin: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const files: string[] = [];
  const queue = [prefix];
  while (queue.length) {
    const dir = queue.pop()!;
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await admin.storage.from(bucket).list(dir, { limit: 100, offset });
      if (error || !data || data.length === 0) break;
      for (const entry of data) {
        // Folders come back without an id.
        if (entry.id) files.push(`${dir}/${entry.name}`);
        else queue.push(`${dir}/${entry.name}`);
      }
      if (data.length < 100) break;
    }
  }
  return files;
}

async function removeFolder(admin: SupabaseClient, bucket: string, prefix: string): Promise<number> {
  const files = await listFilesRecursive(admin, bucket, prefix);
  for (let i = 0; i < files.length; i += 100) {
    await admin.storage.from(bucket).remove(files.slice(i, i + 100));
  }
  return files.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const url = Deno.env.get("SUPABASE_URL")!;
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: userData } = await caller.auth.getUser();
  if (!userData.user) return json({ error: "Unauthorized" }, 401);
  const { data: isAdmin } = await admin
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!isAdmin) return json({ error: "Forbidden" }, 403);

  const b = await req.json();
  const residentialId = String(b.residentialId ?? "");
  const confirmName = String(b.confirmName ?? "");
  if (!residentialId || !confirmName.trim()) return json({ error: "Missing fields" }, 400);

  // 1. Database wipe (single transaction; fails as a whole, e.g. on a wrong confirmation name).
  const { data: result, error: rpcError } = await caller.rpc("delete_residential", {
    _residential_id: residentialId,
    _confirm_name: confirmName,
  });
  if (rpcError) {
    const status = /not match/i.test(rpcError.message) ? 400 : /not found/i.test(rpcError.message) ? 404 : 500;
    return json({ error: rpcError.message }, status);
  }
  const orphanUserIds: string[] = (result as { orphanUserIds?: string[] })?.orphanUserIds ?? [];

  // 2. Storage. The data is already gone, so a failure here only leaves stray files.
  let filesRemoved = 0;
  const warnings: string[] = [];
  for (const bucket of RESIDENTIAL_BUCKETS) {
    try {
      filesRemoved += await removeFolder(admin, bucket, residentialId);
    } catch (e) {
      warnings.push(`storage ${bucket}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // 3. Accounts that belonged only to this residential.
  let accountsRemoved = 0;
  for (const userId of orphanUserIds) {
    try {
      // Re-check against the post-delete state: never remove a platform admin or anyone still a member somewhere.
      const [{ data: pa }, { data: ru }, { data: um }, { data: owned }] = await Promise.all([
        admin.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
        admin.from("residential_users").select("user_id").eq("user_id", userId).limit(1),
        admin.from("unit_members").select("user_id").eq("user_id", userId).limit(1),
        admin.from("residentials").select("id").eq("owner_user_id", userId).limit(1),
      ]);
      if (pa || ru?.length || um?.length || owned?.length) continue;

      const { data: avatars } = await admin.storage.from("avatars").list(userId);
      if (avatars?.length) {
        await admin.storage.from("avatars").remove(avatars.map((f) => `${userId}/${f.name}`));
      }
      const { error: delError } = await admin.auth.admin.deleteUser(userId);
      if (delError) throw delError;
      accountsRemoved++;
    } catch (e) {
      warnings.push(`user ${userId}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return json({
    deleted: true,
    name: (result as { name?: string })?.name,
    keptUsers: (result as { keptUsers?: number })?.keptUsers ?? 0,
    accountsRemoved,
    filesRemoved,
    warnings,
  });
});
