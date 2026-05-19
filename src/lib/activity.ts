import { supabase } from "@/integrations/supabase/client";
import type { Profile } from "@/hooks/useAuth";

export interface ActorSnapshot {
  displayName: string;
  avatarUrl: string | null;
  email: string;
}

export type ActivityAction =
  | "case.created" | "case.updated" | "case.status_changed" | "case.message"
  | "case.payment" | "case.service_stop"
  | "company.created" | "company.updated" | "company.deleted"
  | "vehicle.created" | "vehicle.updated" | "vehicle.deleted"
  | "vehicle.mileage_updated" | "vehicle.maintenance_enabled" | "vehicle.compliance_enabled"
  | "pm.updated"
  | "inspection.renewed" | "inspection.deleted" | "inspection.uploaded"
  | "file.uploaded" | "file.deleted"
  | "shop.created" | "shop.updated" | "shop.deleted"
  | "gallery.uploaded" | "gallery.deleted"
  | "note.added" | "note.edited";

export interface LogActivityArgs {
  action: ActivityAction | string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
}

export function snapshotFromProfile(p: Profile | null): ActorSnapshot {
  return {
    displayName: p?.display_name || p?.email?.split("@")[0] || "Unknown",
    avatarUrl: p?.avatar_url ?? null,
    email: p?.email ?? "",
  };
}

let currentActor: { id: string; snapshot: ActorSnapshot } | null = null;

/** Called by AuthProvider whenever profile changes so non-React modules can attribute. */
export function setCurrentActor(userId: string | null, profile: Profile | null) {
  currentActor = userId ? { id: userId, snapshot: snapshotFromProfile(profile) } : null;
}

export function getCurrentActor() {
  return currentActor;
}

/**
 * Centralized audit logger.
 * Writes immutable actor snapshot — never re-render history against latest profile.
 */
export async function logActivity(args: LogActivityArgs) {
  const actor = currentActor;
  if (!actor) return;
  try {
    await supabase.from("activity_events").insert({
      actor_id: actor.id,
      actor_snapshot: actor.snapshot as any,
      action: args.action,
      entity_type: args.entityType,
      entity_id: args.entityId,
      metadata: (args.metadata ?? {}) as any,
    });
  } catch (e) {
    // Never block UX on audit failure
    console.warn("[activity] log failed", e);
  }
}
