import type { Case, Vehicle, WorkflowStatus } from "@/types";

export interface AutoStatusSyncConfig {
  /** Default OFF for every organization. */
  enabled: boolean;
  /** Configured case category → configured vehicle status name. */
  categoryStatusMap: Record<string, string>;
  /** Configured vehicle status used when releasing a unit after case resolution. */
  releaseStatusName: string;
}

export const DEFAULT_AUTO_STATUS_SYNC: AutoStatusSyncConfig = {
  enabled: false,
  categoryStatusMap: {},
  releaseStatusName: "",
};

export function normalizeAutoStatusSync(raw: unknown): AutoStatusSyncConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_AUTO_STATUS_SYNC };
  const r = raw as Partial<AutoStatusSyncConfig>;
  const map: Record<string, string> = {};
  if (r.categoryStatusMap && typeof r.categoryStatusMap === "object") {
    for (const [k, v] of Object.entries(r.categoryStatusMap)) {
      if (typeof k === "string" && typeof v === "string" && v.trim()) map[k] = v;
    }
  }
  return {
    enabled: r.enabled === true,
    categoryStatusMap: map,
    releaseStatusName: typeof r.releaseStatusName === "string" ? r.releaseStatusName : "",
  };
}

/**
 * Resolve the organization's configured release status. Uses the configured
 * release status when it still exists; otherwise uses a configured status
 * literally named "Active" if one exists. Never invents a status.
 */
export function resolveReleaseStatus(
  config: AutoStatusSyncConfig,
  vehicleStatuses: string[],
): string | null {
  if (config.releaseStatusName && vehicleStatuses.includes(config.releaseStatusName)) {
    return config.releaseStatusName;
  }
  return vehicleStatuses.includes("Active") ? "Active" : null;
}

export function mappedStatusForCategory(
  config: AutoStatusSyncConfig,
  category: string,
  vehicleStatuses: string[],
): string | null {
  const mapped = config.categoryStatusMap[category];
  if (!mapped) return null;
  return vehicleStatuses.includes(mapped) ? mapped : null;
}

/** Statuses that represent a grounding state (mapped targets other than release). */
export function groundingStatuses(
  config: AutoStatusSyncConfig,
  vehicleStatuses: string[],
): string[] {
  const release = resolveReleaseStatus(config, vehicleStatuses);
  const set = new Set<string>();
  for (const status of Object.values(config.categoryStatusMap)) {
    if (vehicleStatuses.includes(status) && status !== release) set.add(status);
  }
  return [...set];
}

export interface ReleaseEligibility {
  offer: boolean;
  releaseStatus: string | null;
  blockers: { id: string; caseNumber: string }[];
  reason?: string;
}

/**
 * Decide whether to offer "Mark vehicle <release>" when a case becomes final.
 * Another unresolved grounding case on the same unit blocks release.
 */
export function evaluateReleaseEligibility(args: {
  caseItem: Case;
  cases: Case[];
  vehicles: Vehicle[];
  statuses: WorkflowStatus[];
  config: AutoStatusSyncConfig;
  vehicleStatuses: string[];
}): ReleaseEligibility {
  const { caseItem, cases, vehicles, statuses, config, vehicleStatuses } = args;
  const releaseStatus = resolveReleaseStatus(config, vehicleStatuses);
  const finalIds = new Set(statuses.filter((s) => s.isFinal).map((s) => s.id));
  const caseStatus = statuses.find((s) => s.id === caseItem.statusId);

  const blockers = cases
    .filter((c) => {
      if (c.id === caseItem.id || c.vehicleId !== caseItem.vehicleId) return false;
      if (finalIds.has(c.statusId)) return false;
      const mapped = mappedStatusForCategory(config, c.category, vehicleStatuses);
      return !!mapped && mapped !== releaseStatus;
    })
    .map((c) => ({ id: c.id, caseNumber: c.caseNumber }));

  if (!config.enabled) {
    return { offer: false, releaseStatus, blockers, reason: "Auto-sync is off." };
  }
  if (!caseStatus?.isFinal) {
    return { offer: false, releaseStatus, blockers, reason: "Case is not in a final status." };
  }
  if (!releaseStatus) {
    return {
      offer: false,
      releaseStatus,
      blockers,
      reason: "No release status is configured for this organization.",
    };
  }
  const mapped = mappedStatusForCategory(config, caseItem.category, vehicleStatuses);
  if (!mapped) {
    return {
      offer: false,
      releaseStatus,
      blockers,
      reason: "This case category has no mapped vehicle status.",
    };
  }
  const vehicle = vehicles.find((v) => v.id === caseItem.vehicleId);
  if (!vehicle) {
    return { offer: false, releaseStatus, blockers, reason: "Assigned vehicle was not found." };
  }
  if (vehicle.status === releaseStatus) {
    return { offer: false, releaseStatus, blockers, reason: "Vehicle is already in the release status." };
  }
  if (blockers.length > 0) {
    return {
      offer: false,
      releaseStatus,
      blockers,
      reason: `Another unresolved grounding case still affects this unit: ${blockers
        .map((b) => `Case ${b.caseNumber}`)
        .join(", ")}.`,
    };
  }
  return { offer: true, releaseStatus, blockers: [] };
}

export function autoSyncReason(caseItem: Case, statusName: string): string {
  return `Case ${caseItem.caseNumber} (${caseItem.category || "uncategorized"}) mapped to "${statusName}".`;
}
