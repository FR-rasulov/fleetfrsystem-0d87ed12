import type {
  ActivityLogEntry,
  Case,
  CaseShop,
  Company,
  Payment,
  Vehicle,
  WorkflowStatus,
} from "@/types";
import { computeComplianceStatus, complianceDocLabel } from "@/lib/compliance";
import { computeServiceReminders, reminderStateLabel } from "@/lib/serviceReminders";
import {
  groundingStatuses,
  resolveReleaseStatus,
  type AutoStatusSyncConfig,
} from "@/lib/vehicleStatusSync";

export type HandoffGroup = "critical" | "action_required" | "in_progress" | "resolved";

export const HANDOFF_GROUP_LABELS: Record<HandoffGroup, string> = {
  critical: "Critical",
  action_required: "Action Required",
  in_progress: "In Progress",
  resolved: "Resolved During Period",
};

export const HANDOFF_GROUP_ORDER: HandoffGroup[] = [
  "critical",
  "action_required",
  "in_progress",
  "resolved",
];

export interface HandoffEntry {
  id: string;
  group: HandoffGroup;
  sourceType: "case" | "vehicle";
  sourceId: string;
  link: string;
  title: string;
  why: string;
}

export interface HandoffBriefing {
  periodStart: string;
  periodEnd: string;
  timeZone: string;
  generatedAt: string;
  entries: HandoffEntry[];
  counts: Record<HandoffGroup, number>;
}

export interface HandoffBriefingInput {
  cases: Case[];
  vehicles: Vehicle[];
  companies: Company[];
  statuses: WorkflowStatus[];
  caseShops: CaseShop[];
  payments: Payment[];
  activityLog?: ActivityLogEntry[];
  autoSync: AutoStatusSyncConfig;
  vehicleStatuses: string[];
  periodStart: string;
  periodEnd: string;
  generatedAt?: string;
  now?: Date;
}

export function currentTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function inPeriod(iso: string | undefined, startMs: number, endMs: number): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  return t >= startMs && t <= endMs;
}

function vehicleLink(v: Vehicle): string {
  return `/companies?company=${encodeURIComponent(v.companyId)}&vehicle=${encodeURIComponent(v.id)}`;
}

function caseLink(c: Case): string {
  return `/cases/${encodeURIComponent(c.id)}`;
}

/**
 * Build the handoff briefing from recorded facts only. No urgency, repair
 * completion time, or approval state is invented. "Awaiting approval" is never
 * shown because no approval workflow supplies that state.
 */
export function buildHandoffBriefing(input: HandoffBriefingInput): HandoffBriefing {
  const {
    cases,
    vehicles,
    statuses,
    caseShops,
    payments,
    activityLog = [],
    autoSync,
    vehicleStatuses,
    periodStart,
    periodEnd,
  } = input;
  const now = input.now ?? new Date();
  const startMs = new Date(periodStart).getTime();
  const endMs = new Date(periodEnd).getTime();
  const validPeriod = Number.isFinite(startMs) && Number.isFinite(endMs) && startMs <= endMs;

  const finalIds = new Set(statuses.filter((s) => s.isFinal).map((s) => s.id));
  const statusName = (id: string) => statuses.find((s) => s.id === id)?.name || "Unknown status";
  const companyName = (id: string) => input.companies.find((c) => c.id === id)?.name || "Unknown company";
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
  const linkedCaseIds = new Set(caseShops.map((cs) => cs.caseId));
  const releaseStatus = resolveReleaseStatus(autoSync, vehicleStatuses);
  const grounding = new Set(groundingStatuses(autoSync, vehicleStatuses));

  const entries: HandoffEntry[] = [];
  const seenVehicleReminder = new Set<string>();

  // Critical — grounded units and expired compliance documents.
  for (const v of vehicles) {
    if (v.status && grounding.has(v.status)) {
      entries.push({
        id: `critical-vehicle-${v.id}`,
        group: "critical",
        sourceType: "vehicle",
        sourceId: v.id,
        link: vehicleLink(v),
        title: `Unit ${v.unitNumber} — ${v.status}`,
        why: `Vehicle status is "${v.status}", a configured grounding status.`,
      });
    }
    const compliance = computeComplianceStatus(v);
    for (const doc of compliance.documents) {
      if (doc.kind === "expired") {
        entries.push({
          id: `critical-compliance-${v.id}-${doc.docKind}`,
          group: "critical",
          sourceType: "vehicle",
          sourceId: v.id,
          link: vehicleLink(v),
          title: `Unit ${v.unitNumber} — ${complianceDocLabel(doc.docKind)} expired`,
          why: `Recorded ${complianceDocLabel(doc.docKind)} expired ${Math.abs(doc.daysRemaining ?? 0)} day${
            Math.abs(doc.daysRemaining ?? 0) === 1 ? "" : "s"
          } ago.`,
        });
      }
    }
  }

  // Action Required — PM/DOT reminders needing attention, and open cases with no linked shop.
  for (const v of vehicles) {
    const reminders = computeServiceReminders(v, { now });
    for (const reminder of [reminders.pm, reminders.dot]) {
      if (!reminder) continue;
      if (reminder.state === "due_soon") continue;
      const key = `${v.id}-${reminder.kind}`;
      if (seenVehicleReminder.has(key)) continue;
      seenVehicleReminder.add(key);
      entries.push({
        id: `action-reminder-${key}`,
        group: "action_required",
        sourceType: "vehicle",
        sourceId: v.id,
        link: vehicleLink(v),
        title: `Unit ${v.unitNumber} — ${reminder.kind === "pm" ? "PM service" : "Annual DOT"} ${reminderStateLabel(reminder.state)}`,
        why: `${reminder.summary}. ${reminder.detail}`,
      });
    }
  }

  const openCases = cases.filter((c) => !finalIds.has(c.statusId));
  const openCaseIdsWithoutShop = new Set<string>();
  for (const c of openCases) {
    if (!linkedCaseIds.has(c.id)) {
      openCaseIdsWithoutShop.add(c.id);
      entries.push({
        id: `action-case-noshop-${c.id}`,
        group: "action_required",
        sourceType: "case",
        sourceId: c.id,
        link: caseLink(c),
        title: `Case ${c.caseNumber} — no shop linked`,
        why: `Open case for ${companyName(c.companyId)} has no shop recorded in Linked Shops.`,
      });
    }
  }

  // In Progress — remaining open cases.
  for (const c of openCases) {
    if (openCaseIdsWithoutShop.has(c.id)) continue;
    const v = vehicleById.get(c.vehicleId);
    entries.push({
      id: `progress-case-${c.id}`,
      group: "in_progress",
      sourceType: "case",
      sourceId: c.id,
      link: caseLink(c),
      title: `Case ${c.caseNumber} — ${c.category || "Uncategorized"}`,
      why: `Status is "${statusName(c.statusId)}" (not a final status).${v ? ` Unit ${v.unitNumber}.` : ""}`,
    });
  }

  // Resolved During Period — cases finalized in the period, payments recorded in the period,
  // and vehicle releases recorded in activity during the period.
  if (validPeriod) {
    for (const c of cases) {
      if (!finalIds.has(c.statusId)) continue;
      if (!inPeriod(c.doneDate, startMs, endMs)) continue;
      entries.push({
        id: `resolved-case-${c.id}`,
        group: "resolved",
        sourceType: "case",
        sourceId: c.id,
        link: caseLink(c),
        title: `Case ${c.caseNumber} — ${c.category || "Uncategorized"}`,
        why: `Moved to final status "${statusName(c.statusId)}" during the reporting period.`,
      });
    }
    for (const p of payments) {
      if (!inPeriod(p.createdAt, startMs, endMs)) continue;
      const c = cases.find((x) => x.id === p.caseId);
      if (!c) continue;
      const paid = p.paidAmount ?? p.amount;
      entries.push({
        id: `resolved-payment-${p.id}`,
        group: "resolved",
        sourceType: "case",
        sourceId: c.id,
        link: caseLink(c),
        title: `Payment $${Number(paid).toFixed(2)} — Case ${c.caseNumber}`,
        why: `Payment via ${p.method || "recorded method"} was recorded during the reporting period.`,
      });
    }
    const releasedVehicles = new Set<string>();
    for (const log of activityLog) {
      if (!inPeriod(log.createdAt, startMs, endMs)) continue;
      const vehicleId = log.metadata?.vehicleId;
      const to = log.metadata?.to;
      const from = log.metadata?.from;
      if (!vehicleId || !to || to === from) continue;
      if (!releaseStatus || to !== releaseStatus) continue;
      if (releasedVehicles.has(vehicleId)) continue;
      const v = vehicleById.get(vehicleId);
      if (!v) continue;
      releasedVehicles.add(vehicleId);
      entries.push({
        id: `resolved-vehicle-${vehicleId}`,
        group: "resolved",
        sourceType: "vehicle",
        sourceId: vehicleId,
        link: vehicleLink(v),
        title: `Unit ${v.unitNumber} — released to ${to}`,
        why: `Vehicle status changed from "${from || "Unset"}" to "${to}" during the reporting period.`,
      });
    }
  }

  const counts: Record<HandoffGroup, number> = {
    critical: 0,
    action_required: 0,
    in_progress: 0,
    resolved: 0,
  };
  for (const e of entries) counts[e.group]++;

  return {
    periodStart,
    periodEnd,
    timeZone: currentTimeZone(),
    generatedAt: input.generatedAt ?? now.toISOString(),
    entries,
    counts,
  };
}

export interface PublishedHandoff {
  id: string;
  briefing: HandoffBriefing;
  notes: string;
  author: { id: string; name: string };
  publishedAt: string;
  acknowledgedBy?: { id: string; name: string; at: string };
}

export function formatPeriodLabel(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function formatHandoffText(
  briefing: HandoffBriefing,
  meta: { notes?: string; author?: string; publishedAt?: string; acknowledgedBy?: { name: string; at: string } },
): string {
  const lines: string[] = [];
  lines.push("DISPATCH SHIFT HANDOFF");
  lines.push(`Period: ${formatPeriodLabel(briefing.periodStart, briefing.timeZone)} → ${formatPeriodLabel(briefing.periodEnd, briefing.timeZone)}`);
  lines.push(`Time zone: ${briefing.timeZone}`);
  if (meta.author) lines.push(`Author: ${meta.author}`);
  if (meta.publishedAt) lines.push(`Published: ${formatPeriodLabel(meta.publishedAt, briefing.timeZone)}`);
  if (meta.acknowledgedBy) {
    lines.push(`Acknowledged by: ${meta.acknowledgedBy.name} at ${formatPeriodLabel(meta.acknowledgedBy.at, briefing.timeZone)}`);
  }
  if (meta.notes?.trim()) {
    lines.push("");
    lines.push("HANDOFF NOTES");
    lines.push(meta.notes.trim());
  }
  for (const group of HANDOFF_GROUP_ORDER) {
    const groupEntries = briefing.entries.filter((e) => e.group === group);
    lines.push("");
    lines.push(`${HANDOFF_GROUP_LABELS[group]} (${groupEntries.length})`);
    if (groupEntries.length === 0) {
      lines.push("- None recorded");
      continue;
    }
    for (const e of groupEntries) {
      lines.push(`- ${e.title}`);
      lines.push(`  Why: ${e.why}`);
      lines.push(`  Link: ${e.link}`);
    }
  }
  return lines.join("\n");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildHandoffPrintHtml(
  briefing: HandoffBriefing,
  meta: { notes?: string; author?: string; publishedAt?: string; acknowledgedBy?: { name: string; at: string }; brandingName?: string },
): string {
  const sections = HANDOFF_GROUP_ORDER.map((group) => {
    const groupEntries = briefing.entries.filter((e) => e.group === group);
    const items = groupEntries.length
      ? groupEntries
          .map(
            (e) =>
              `<li><strong>${escapeHtml(e.title)}</strong><div>${escapeHtml(e.why)}</div><div class="link">${escapeHtml(e.link)}</div></li>`,
          )
          .join("")
      : "<li>None recorded</li>";
    return `<section><h2>${escapeHtml(HANDOFF_GROUP_LABELS[group])} (${groupEntries.length})</h2><ul>${items}</ul></section>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Shift Handoff</title>
<style>body{font-family:Georgia,serif;color:#1c1c1c;margin:32px;line-height:1.45}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:20px 0 6px;border-bottom:1px solid #ccc;padding-bottom:3px}ul{margin:0;padding-left:18px}li{margin-bottom:8px}.meta{font-size:12px;color:#555}.link{font-size:11px;color:#666}section{break-inside:avoid}</style>
</head><body>
<h1>${escapeHtml(meta.brandingName || "Dispatch")} — Shift Handoff</h1>
<p class="meta">Period: ${escapeHtml(formatPeriodLabel(briefing.periodStart, briefing.timeZone))} → ${escapeHtml(formatPeriodLabel(briefing.periodEnd, briefing.timeZone))} · Time zone: ${escapeHtml(briefing.timeZone)}</p>
${meta.author ? `<p class="meta">Author: ${escapeHtml(meta.author)}</p>` : ""}
${meta.publishedAt ? `<p class="meta">Published: ${escapeHtml(formatPeriodLabel(meta.publishedAt, briefing.timeZone))}</p>` : ""}
${meta.acknowledgedBy ? `<p class="meta">Acknowledged by ${escapeHtml(meta.acknowledgedBy.name)} at ${escapeHtml(formatPeriodLabel(meta.acknowledgedBy.at, briefing.timeZone))}</p>` : ""}
${meta.notes?.trim() ? `<section><h2>Handoff Notes</h2><p>${escapeHtml(meta.notes.trim())}</p></section>` : ""}
${sections}
</body></html>`;
}
