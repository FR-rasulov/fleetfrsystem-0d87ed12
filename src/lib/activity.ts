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
 * Dual-writes to activity_events (primary) and user_activity_logs (Owner Portal stream),
 * plus updates user_last_seen so the Owner Portal shows accurate real-time data.
 */
export async function logActivity(args: LogActivityArgs) {
  const actor = currentActor;
  if (!actor) return;

  const userActivityMessage = formatMessage(args.action, args.entityType, args.metadata);

  try {
    // Primary: activity_events (detailed, with actor snapshot)
    await supabase.from("activity_events").insert({
      actor_id: actor.id,
      actor_snapshot: actor.snapshot as any,
      action: args.action,
      entity_type: args.entityType,
      entity_id: args.entityId,
      metadata: (args.metadata ?? {}) as any,
    });
  } catch (e) {
    console.warn("[activity] activity_events write failed", e);
  }

  try {
    // Dual-write to user_activity_logs for Owner Portal global feed
    await supabase.from("user_activity_logs").insert({
      user_id: actor.id,
      user_name: actor.snapshot.displayName,
      activity_type: args.action,
      entity_type: args.entityType,
      entity_id: args.entityId,
      message: userActivityMessage,
      metadata: (args.metadata ?? {}) as any,
    });
  } catch (e) {
    console.warn("[activity] user_activity_logs write failed", e);
  }

  try {
    // Update user_last_seen so Owner Portal stops showing "Never"
    await supabase.from("user_last_seen").upsert(
      {
        user_id: actor.id,
        last_seen_at: new Date().toISOString(),
        online_status: "online",
      },
      { onConflict: "user_id", ignoreDuplicates: false }
    );
  } catch (e) {
    console.warn("[activity] user_last_seen upsert failed", e);
  }
}

function formatMessage(action: string, entityType: string, metadata?: Record<string, unknown>): string {
  const actionClean = action.replace(/\./g, " ");
  const entity = entityType || "";
  const entityLabel = entity.charAt(0).toUpperCase() + entity.slice(1);

  // Add specific details for common actions
  const meta = metadata || {};

  if (action.includes("created")) {
    const name = meta.name || meta.caseNumber || meta.unit || "";
    return name ? `${actionClean} ${entityLabel} #${name}` : `${actionClean} ${entityLabel}`;
  }
  if (action.includes("updated") || action.includes("changed")) {
    const name = meta.name || meta.caseNumber || meta.unit || "";
    return name ? `${actionClean} ${entityLabel} #${name}` : `${actionClean} ${entityLabel}`;
  }
  if (action.includes("deleted")) {
    const name = meta.name || meta.caseNumber || meta.unit || "";
    return name ? `${actionClean} ${entityLabel} #${name}` : `${actionClean} ${entityLabel}`;
  }
  if (action.includes("upload") || action.includes("file")) {
    const fileName = meta.fileName || meta.firstFileName || "";
    return fileName ? `Uploaded ${fileName}` : `Uploaded file to ${entityLabel}`;
  }
  if (action.includes("payment")) {
    const amount = meta.amount || "";
    return amount ? `Payment of $${amount} on ${entityLabel}` : `Payment on ${entityLabel}`;
  }
  if (action.includes("status")) {
    const to = meta.to || "";
    return to ? `Changed status to ${to}` : `Updated status on ${entityLabel}`;
  }
  if (action.includes("note")) {
    return `Added note to ${entityLabel}`;
  }

  return `${actionClean} ${entityLabel}`;
}
