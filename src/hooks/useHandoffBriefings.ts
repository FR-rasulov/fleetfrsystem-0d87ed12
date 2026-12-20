import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { useAuth } from "@/hooks/useAuth";
import { loadOrgConfig, saveOrgConfig } from "@/lib/orgConfig";
import type { PublishedHandoff } from "@/lib/shiftHandoff";

/**
 * Published (immutable) shift handoff snapshots, scoped to the active
 * organization. Stored in app_config under an organization-scoped key.
 */
export function useHandoffBriefings() {
  const { organizationId, profile, user } = useAuth();
  const [snapshots, setSnapshots] = useState<PublishedHandoff[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyPublish, setBusyPublish] = useState(false);
  const [busyAckId, setBusyAckId] = useState<string | null>(null);
  const publishInFlight = useRef(false);
  const ackInFlight = useRef<Set<string>>(new Set());
  const orgRef = useRef(organizationId);
  orgRef.current = organizationId;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const loaded = await loadOrgConfig<PublishedHandoff[]>("shift_handoffs", organizationId, []);
      if (cancelled) return;
      setSnapshots(Array.isArray(loaded) ? loaded : []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  const persist = useCallback(
    async (next: PublishedHandoff[]) => {
      setSnapshots(next);
      const ok = await saveOrgConfig("shift_handoffs", orgRef.current, next);
      if (!ok) {
        // Reload to keep the UI true to what is actually saved.
        const loaded = await loadOrgConfig<PublishedHandoff[]>("shift_handoffs", orgRef.current, []);
        setSnapshots(Array.isArray(loaded) ? loaded : []);
      }
      return ok;
    },
    [],
  );

  const publish = useCallback(
    async (snapshot: Omit<PublishedHandoff, "id" | "author" | "publishedAt">): Promise<PublishedHandoff | null> => {
      if (publishInFlight.current) return null;
      publishInFlight.current = true;
      setBusyPublish(true);
      try {
        const author = {
          id: user?.id || "unknown",
          name: profile?.display_name || profile?.email || "Unknown dispatcher",
        };
        const entry: PublishedHandoff = {
          ...snapshot,
          id: uuid(),
          author,
          publishedAt: new Date().toISOString(),
        };
        const next = [entry, ...snapshots];
        const ok = await persist(next);
        return ok ? entry : null;
      } finally {
        publishInFlight.current = false;
        setBusyPublish(false);
      }
    },
    [snapshots, persist, profile, user],
  );

  const acknowledge = useCallback(
    async (id: string): Promise<PublishedHandoff | null> => {
      if (ackInFlight.current.has(id)) return null;
      const current = snapshots.find((s) => s.id === id);
      if (!current || current.acknowledgedBy) return current ?? null;
      ackInFlight.current.add(id);
      setBusyAckId(id);
      try {
        const snapshot: PublishedHandoff = {
          ...current,
          acknowledgedBy: {
            id: user?.id || "unknown",
            name: profile?.display_name || profile?.email || "Unknown dispatcher",
            at: new Date().toISOString(),
          },
        };
        const next = snapshots.map((s) => (s.id === id ? snapshot : s));
        const ok = await persist(next);
        return ok ? snapshot : null;
      } finally {
        ackInFlight.current.delete(id);
        setBusyAckId((prev) => (prev === id ? null : prev));
      }
    },
    [snapshots, persist, profile, user],
  );

  return { snapshots, loading, busyPublish, busyAckId, publish, acknowledge };
}
