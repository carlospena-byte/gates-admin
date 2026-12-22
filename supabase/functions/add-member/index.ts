// add-member
// Gives someone a role in a residential by email, creating their account when
// they don't have one, so owners, admins, treasurers and board members never
// need to install the app just to exist.
//
//   { residentialId, email, role, firstName?, lastName? }
//     -> { status: "added" | "already_member" | "needs_name" }
//
// Who may assign which role is enforced by the residential_users row policies:
// the row is inserted with the caller's own JWT. The service role is only used
// to look the email up and to create the account.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CORS_HEADERS } from "../_shared/guard.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Guards are created by manage-guard; residents arrive through invitations.
const ROLES = ["owner", "admin", "treasurer", "board"];

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS_HEADERS });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return reply({ error: "Missing Authorization header" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "Invalid JSON body" }, 400);
  }
  const residentialId = String(body.residentialId ?? "");
  const email = String(body.email ?? "").trim().toLowerCase();
  const role = String(body.role ?? "");
  const firstName = String(body.firstName ?? "").trim();
  const lastName = String(body.lastName ?? "").trim();
  if (!residentialId || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !ROLES.includes(role)) {
    return reply({ error: "Invalid request" }, 400);
  }

  const caller = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: isAdmin, error: adminError } = await caller.rpc("is_residential_admin", {
    _residential_id: residentialId,
  });
  if (adminError || isAdmin !== true) return reply({ error: "Not authorized" }, 403);

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: existing, error: lookupError } = await admin
    .from("profiles")
    .select("user_id")
    .eq("email", email)
    .maybeSingle();
  if (lookupError) return reply({ error: lookupError.message }, 400);

  let userId: string | null = existing?.user_id ?? null;
  let createdNow = false;
  if (!userId) {
    if (!firstName || !lastName) return reply({ status: "needs_name" });
    // Confirmed, so they sign in with an email code like everyone else.
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { first_name: firstName, last_name: lastName },
    });
    if (error || !created.user) return reply({ error: error?.message ?? "Could not create the account" }, 400);
    userId = created.user.id;
    createdNow = true;
    // The sign-up trigger doesn't copy the names from the metadata.
    const { error: nameError } = await admin
      .from("profiles")
      .update({ first_name: firstName, last_name: lastName })
      .eq("user_id", userId);
    if (nameError) {
      await admin.auth.admin.deleteUser(userId);
      return reply({ error: nameError.message }, 400);
    }
  }

  const { error: insertError } = await caller
    .from("residential_users")
    .insert({ residential_id: residentialId, user_id: userId, role });
  if (insertError) {
    // Don't leave behind an account nobody asked for.
    if (createdNow) await admin.auth.admin.deleteUser(userId!);
    if (insertError.code === "23505") return reply({ status: "already_member" });
    return reply({ error: insertError.message }, insertError.code === "42501" ? 403 : 400);
  }
  return reply({ status: "added" });
});
