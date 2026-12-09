import "server-only";
import { db } from "./supabase";

/** Append-only audit trail for every privileged action. */
export async function logAdmin(adminId: string, action: string, targetType: string, targetId: string | null, details: Record<string, unknown> = {}) {
  const { error } = await db().from("admin_actions").insert({ admin_id: adminId, action, target_type: targetType, target_id: targetId, details });
  if (error) console.error("[audit] failed", error.message);
}
