import { requireSupabase } from "../lib/supabaseClient";
import type {
  Residential,
  ResidentialUser,
  Unit,
  UnitMember,
  Profile,
  InsertResidential,
  InsertUnit,
  InsertUnitMember,
  ResidentialRole,
} from "../types/database.types";
import type { TablesUpdate } from "../types/database.types";
import type { UnitWithWizardData } from "../types/unit-wizard.types";
import { unwrap, wrapResult, type ApiResult } from "./apiResult";

export * from "./apiResult";

// ============================================================================
// Extended Types for Queries with Joins
// ============================================================================

export type ResidentialWithOwner = Residential & {
  profiles: Pick<Profile, "email" | "first_name" | "last_name"> | null;
};

export type PlatformAdminWithProfile = {
  user_id: string;
  created_at: string;
  profiles: Pick<Profile, "email" | "first_name" | "last_name"> | null;
};

export type UnitWithOwner = Unit & {
  profiles: Pick<Profile, "email"> | null;
  unit_type: { id: string; name: string } | null;
  location: { id: string; name: string; type: string } | null;
};

export type ResidentialUserWithProfile = ResidentialUser & {
  profiles: Pick<Profile, "email" | "first_name" | "last_name" | "username" | "phone"> | null;
};

export type UnitMemberWithProfile = UnitMember & {
  profiles: Pick<Profile, "email"> | null;
};

// ============================================================================
// Profile Service
// ============================================================================

export const profileService = {
  getProfile(userId: string): Promise<ApiResult<Profile | null>> {
    return wrapResult("Failed to get profile", () =>
      unwrap<Profile | null>(
        requireSupabase().from("profiles").select("*").eq("user_id", userId).maybeSingle(),
      ),
    );
  },

  updateProfile(
    userId: string,
    updates: Partial<Omit<Profile, "user_id" | "created_at">>,
  ): Promise<ApiResult<Profile>> {
    return wrapResult("Failed to update profile", () =>
      unwrap<Profile>(
        requireSupabase()
          .from("profiles")
          .update(updates)
          .eq("user_id", userId)
          .select()
          .single(),
      ),
    );
  },
};

// ============================================================================
// Platform Admin Service
// ============================================================================

export const platformAdminService = {
  isPlatformAdmin(userId: string): Promise<ApiResult<boolean>> {
    return wrapResult("Failed to check platform admin status", async () => {
      const row = await unwrap<{ user_id: string } | null>(
        requireSupabase().from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
      );
      return !!row;
    });
  },

  // platform_admins.user_id references auth.users, not public.profiles, so
  // there's no FK for PostgREST to auto-embed profiles(email) — fetch both
  // and join them by hand instead.
  list(): Promise<ApiResult<PlatformAdminWithProfile[]>> {
    return wrapResult("Failed to list platform admins", async () => {
      const admins = await unwrap<{ user_id: string; created_at: string }[]>(
        requireSupabase().from("platform_admins").select("*").order("created_at", { ascending: false }),
      );
      if (!admins?.length) return [];

      const profiles = await unwrap<Pick<Profile, "user_id" | "email" | "first_name" | "last_name">[]>(
        requireSupabase()
          .from("profiles")
          .select("user_id, email, first_name, last_name")
          .in(
            "user_id",
            admins.map((a) => a.user_id),
          ),
      );
      const profileByUserId = new Map((profiles ?? []).map((p) => [p.user_id, p]));

      return admins.map((admin) => {
        const profile = profileByUserId.get(admin.user_id);
        return {
          ...admin,
          profiles: profile
            ? { email: profile.email, first_name: profile.first_name, last_name: profile.last_name }
            : null,
        };
      });
    });
  },

  /**
   * Grants platform admin access to an existing account, found by email via
   * the find_profile_id_by_email RPC (same lookup residentialUserService
   * uses) — only finds people who've signed in at least once.
   */
  addByEmail(email: string): Promise<ApiResult<string | null>> {
    return wrapResult("Failed to add platform admin", async () => {
      const userId = await unwrap<string | null>(
        requireSupabase().rpc("find_profile_id_by_email", { _email: email }),
      );
      if (!userId) return null;
      await unwrap<{ user_id: string }>(
        requireSupabase().from("platform_admins").insert({ user_id: userId }).select().single(),
      );
      return userId;
    });
  },

  /** Sets the admin's first/last name on their profile (platform-admin-only RPC). */
  setName(userId: string, firstName: string, lastName: string): Promise<ApiResult<void>> {
    return wrapResult("Failed to save admin name", () =>
      unwrap<void>(
        requireSupabase().rpc("set_platform_admin_name", {
          _user_id: userId,
          _first_name: firstName,
          _last_name: lastName,
        }),
      ),
    );
  },

  remove(userId: string): Promise<ApiResult<void>> {
    return wrapResult("Failed to remove platform admin", () =>
      unwrap<void>(requireSupabase().from("platform_admins").delete().eq("user_id", userId)),
    );
  },
};

// ============================================================================
// Residential Service
// ============================================================================

export const residentialService = {
  list(): Promise<ApiResult<ResidentialWithOwner[]>> {
    return wrapResult("Failed to list residentials", async () => {
      const rows = await unwrap<ResidentialWithOwner[]>(
        requireSupabase()
          .from("residentials")
          .select("*, profiles!residentials_owner_user_id_fkey(email, first_name, last_name)")
          .order("created_at", { ascending: false }),
      );
      return rows ?? [];
    });
  },

  getById(id: string): Promise<ApiResult<ResidentialWithOwner | null>> {
    return wrapResult("Failed to get residential", () =>
      unwrap<ResidentialWithOwner | null>(
        requireSupabase()
          .from("residentials")
          .select("*, profiles!residentials_owner_user_id_fkey(email, first_name, last_name)")
          .eq("id", id)
          .maybeSingle(),
      ),
    );
  },

  create(residential: InsertResidential): Promise<ApiResult<Residential>> {
    return wrapResult("Failed to create residential", () =>
      unwrap<Residential>(requireSupabase().from("residentials").insert(residential).select().single()),
    );
  },

  update(id: string, updates: TablesUpdate<"residentials">): Promise<ApiResult<Residential>> {
    return wrapResult("Failed to update residential", () =>
      unwrap<Residential>(
        requireSupabase().from("residentials").update(updates).eq("id", id).select().single(),
      ),
    );
  },

  delete(id: string): Promise<ApiResult<void>> {
    return wrapResult("Failed to delete residential", () =>
      unwrap<void>(requireSupabase().from("residentials").delete().eq("id", id)),
    );
  },
};

// ============================================================================
// Residential User Service
// ============================================================================

export const residentialUserService = {
  /**
   * Gives an email a role, creating the account when there is none (names are
   * only needed then). Runs in the add-member edge function.
   */
  addMember(input: {
    residentialId: string;
    email: string;
    role: ResidentialRole;
    firstName?: string;
    lastName?: string;
  }): Promise<ApiResult<{ status: "added" | "already_member" | "needs_name" }>> {
    return wrapResult("Failed to add the user", async () => {
      const { data, error } = await requireSupabase().functions.invoke<{
        status: "added" | "already_member" | "needs_name";
      }>("add-member", { body: input });
      if (error || !data) {
        const context = (error as { context?: unknown } | null)?.context;
        const body = context instanceof Response ? await context.json().catch(() => null) : null;
        throw new Error(body?.error ?? error?.message ?? "No response");
      }
      return data;
    });
  },

  listByResidential(residentialId: string): Promise<ApiResult<ResidentialUserWithProfile[]>> {
    return wrapResult("Failed to list residential users", async () => {
      const rows = await unwrap<ResidentialUserWithProfile[]>(
        requireSupabase()
          .from("residential_users")
          .select("*, profiles(email, first_name, last_name, username, phone)")
          .eq("residential_id", residentialId)
          .order("created_at", { ascending: false }),
      );
      return rows ?? [];
    });
  },

  add(
    residentialId: string,
    userId: string,
    role: ResidentialRole,
  ): Promise<ApiResult<ResidentialUser>> {
    return wrapResult("Failed to add residential user", () =>
      unwrap<ResidentialUser>(
        requireSupabase()
          .from("residential_users")
          .insert({ residential_id: residentialId, user_id: userId, role })
          .select()
          .single(),
      ),
    );
  },

  /** Sets the member's first/last name on their profile (admin-only RPC). */
  setName(
    residentialId: string,
    userId: string,
    firstName: string,
    lastName: string,
  ): Promise<ApiResult<void>> {
    return wrapResult("Failed to save member name", () =>
      unwrap<void>(
        requireSupabase().rpc("set_member_name", {
          _residential_id: residentialId,
          _user_id: userId,
          _first_name: firstName,
          _last_name: lastName,
        }),
      ),
    );
  },

  /** Activates/deactivates a member — inactive members keep their row but lose all access. */
  setActive(residentialId: string, userId: string, active: boolean): Promise<ApiResult<void>> {
    return wrapResult("Failed to update member status", () =>
      unwrap<void>(
        requireSupabase().rpc("set_member_active", {
          _residential_id: residentialId,
          _user_id: userId,
          _active: active,
        }),
      ),
    );
  },

  /** Edits a member's first/last name and phone (admin-only RPC). */
  updateProfile(
    residentialId: string,
    userId: string,
    fields: { firstName: string; lastName: string; phone: string },
  ): Promise<ApiResult<void>> {
    return wrapResult("Failed to update member", () =>
      unwrap<void>(
        requireSupabase().rpc("update_member_profile", {
          _residential_id: residentialId,
          _user_id: userId,
          _first_name: fields.firstName,
          _last_name: fields.lastName,
          _phone: fields.phone,
        }),
      ),
    );
  },

  updateRole(
    residentialId: string,
    userId: string,
    role: ResidentialRole,
  ): Promise<ApiResult<ResidentialUser>> {
    return wrapResult("Failed to update residential user role", () =>
      unwrap<ResidentialUser>(
        requireSupabase()
          .from("residential_users")
          .update({ role })
          .eq("residential_id", residentialId)
          .eq("user_id", userId)
          .select()
          .single(),
      ),
    );
  },

  remove(residentialId: string, userId: string): Promise<ApiResult<void>> {
    return wrapResult("Failed to remove residential user", () =>
      unwrap<void>(
        requireSupabase()
          .from("residential_users")
          .delete()
          .eq("residential_id", residentialId)
          .eq("user_id", userId),
      ),
    );
  },

  /**
   * Looks up a user_id by email via the find_profile_id_by_email RPC —
   * only finds people who've signed in at least once, and only when the
   * caller is themselves an owner/admin of some residential (or platform
   * admin); see the migration for the full explanation.
   */
  findUserIdByEmail(email: string): Promise<ApiResult<string | null>> {
    return wrapResult("Failed to look up user", () =>
      unwrap<string | null>(requireSupabase().rpc("find_profile_id_by_email", { _email: email })),
    );
  },
};

// ============================================================================
// Unit Service
// ============================================================================

function toUnitWithOwner(
  unit: Record<string, any>, // eslint-disable-line @typescript-eslint/no-explicit-any
  email: string | null,
): UnitWithOwner {
  return {
    id: unit.id,
    residential_id: unit.residential_id,
    name: unit.name,
    unit_type_id: unit.unit_type_id,
    location_id: unit.location_id,
    owner_user_id: unit.owner_user_id,
    price: unit.price,
    is_active: unit.is_active,
    created_at: unit.created_at,
    updated_at: unit.updated_at,
    profiles: email ? { email } : null,
    unit_type: unit.unit_types ? { id: unit.unit_types.id, name: unit.unit_types.name } : null,
    location: unit.locations
      ? { id: unit.locations.id, name: unit.locations.name, type: unit.locations.type }
      : null,
  };
}

/**
 * Email of each unit's owner — the resident flagged is_owner (one per unit).
 * Units without an owner are absent from the map.
 */
async function fetchOwnerEmails(unitIds: string[]): Promise<Map<string, string | null>> {
  const owners = new Map<string, string | null>();
  if (unitIds.length === 0) return owners;
  const rows = await unwrap<{ unit_id: string; email: string | null }[]>(
    requireSupabase().from("unit_residents").select("unit_id,email").eq("is_owner", true).in("unit_id", unitIds),
  );
  for (const row of rows ?? []) owners.set(row.unit_id, row.email ?? null);
  return owners;
}

export const unitService = {
  listByResidential(residentialId: string): Promise<ApiResult<UnitWithOwner[]>> {
    return wrapResult("Failed to list units", async () => {
      const units = await unwrap<Record<string, any>[]>( // eslint-disable-line @typescript-eslint/no-explicit-any
        requireSupabase()
          .from("units")
          .select(
            `
          *,
          unit_types(id, name),
          locations(id, name, type)
        `,
          )
          .eq("residential_id", residentialId)
          .order("name", { ascending: true }),
      );

      const rows = units ?? [];
      const ownerEmailByUnitId = await fetchOwnerEmails(rows.map((u) => u.id));
      return rows.map((unit) => toUnitWithOwner(unit, ownerEmailByUnitId.get(unit.id) ?? null));
    });
  },

  getById(id: string): Promise<ApiResult<UnitWithOwner | null>> {
    return wrapResult("Failed to get unit", async () => {
      const unit = await unwrap<Record<string, any> | null>( // eslint-disable-line @typescript-eslint/no-explicit-any
        requireSupabase()
          .from("units")
          .select(
            `
          *,
          unit_types(id, name),
          locations(id, name, type)
        `,
          )
          .eq("id", id)
          .maybeSingle(),
      );

      if (!unit) return null;

      const ownerEmailByUnitId = await fetchOwnerEmails([unit.id]);
      return toUnitWithOwner(unit, ownerEmailByUnitId.get(unit.id) ?? null);
    });
  },

  /** Units that count against the residential's contracted limit (active and inactive). */
  countByResidential(residentialId: string): Promise<ApiResult<number>> {
    return wrapResult("Failed to count units", async () => {
      const { count, error } = await requireSupabase()
        .from("units")
        .select("id", { count: "exact", head: true })
        .eq("residential_id", residentialId);
      if (error) throw error;
      return count ?? 0;
    });
  },

  create(unit: InsertUnit): Promise<ApiResult<Unit>> {
    return wrapResult("Failed to create unit", () =>
      unwrap<Unit>(requireSupabase().from("units").insert(unit).select().single()),
    );
  },

  update(id: string, updates: TablesUpdate<"units">): Promise<ApiResult<Unit>> {
    return wrapResult("Failed to update unit", () =>
      unwrap<Unit>(requireSupabase().from("units").update(updates).eq("id", id).select().single()),
    );
  },

  delete(id: string): Promise<ApiResult<void>> {
    return wrapResult("Failed to delete unit", () =>
      unwrap<void>(requireSupabase().from("units").delete().eq("id", id)),
    );
  },

  listWithRelations(residentialId: string): Promise<ApiResult<UnitWithWizardData[]>> {
    return wrapResult("Failed to list units with relations", async () => {
      const supabase = requireSupabase();

      const unitsData = await unwrap<any[]>( // eslint-disable-line @typescript-eslint/no-explicit-any
        supabase
          .from("units")
          .select("*")
          .eq("residential_id", residentialId)
          .order("name", { ascending: true }),
      );

      if (!unitsData || unitsData.length === 0) {
        return [];
      }

      const unitIds = unitsData.map((u) => u.id);
      const unitTypeIds = unitsData.map((u) => u.unit_type_id).filter(Boolean) as string[];
      const locationIds = unitsData.map((u) => u.location_id).filter(Boolean) as string[];
      const [unitTypesResult, locationsResult, unitAddonsResult, ownerEmailByUnitId] = await Promise.all([
        unitTypeIds.length > 0
          ? supabase.from("unit_types").select("*").in("id", unitTypeIds)
          : Promise.resolve({ data: [], error: null }),
        locationIds.length > 0
          ? supabase.from("locations").select("*").in("id", locationIds)
          : Promise.resolve({ data: [], error: null }),
        supabase.from("unit_addons").select("*, addon_items(*, addons(*))").in("unit_id", unitIds),
        fetchOwnerEmails(unitIds),
      ]);

      if (unitTypesResult.error) throw unitTypesResult.error;
      if (locationsResult.error) throw locationsResult.error;
      if (unitAddonsResult.error) throw unitAddonsResult.error;

      const unitTypesMap = new Map((unitTypesResult.data || []).map((ut) => [ut.id, ut]));
      const locationsMap = new Map((locationsResult.data || []).map((loc) => [loc.id, loc]));

      const unitsWithRelations = unitsData.map((unit) => ({
        ...unit,
        unit_types: unit.unit_type_id ? unitTypesMap.get(unit.unit_type_id) : undefined,
        locations: unit.location_id ? locationsMap.get(unit.location_id) : undefined,
        unit_addons: (unitAddonsResult.data || []).filter((ua) => ua.unit_id === unit.id),
        profiles: ownerEmailByUnitId.has(unit.id) ? { email: ownerEmailByUnitId.get(unit.id) ?? "" } : undefined,
      }));

      return unitsWithRelations as unknown as UnitWithWizardData[];
    });
  },
};

// ============================================================================
// Unit Member Service
// ============================================================================

export const unitMemberService = {
  listByUnit(unitId: string): Promise<ApiResult<UnitMemberWithProfile[]>> {
    return wrapResult("Failed to list unit members", async () => {
      const rows = await unwrap<UnitMemberWithProfile[]>(
        requireSupabase()
          .from("unit_members")
          .select("*, profiles(email)")
          .eq("unit_id", unitId)
          .order("created_at", { ascending: false }),
      );
      return rows ?? [];
    });
  },

  add(member: InsertUnitMember): Promise<ApiResult<UnitMember>> {
    return wrapResult("Failed to add unit member", () =>
      unwrap<UnitMember>(requireSupabase().from("unit_members").insert(member).select().single()),
    );
  },

  remove(unitId: string, userId: string): Promise<ApiResult<void>> {
    return wrapResult("Failed to remove unit member", () =>
      unwrap<void>(
        requireSupabase().from("unit_members").delete().eq("unit_id", unitId).eq("user_id", userId),
      ),
    );
  },
};
