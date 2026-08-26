import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface CompanyUser {
  /** auth user / profile id — also used as the schedule (shift) owner id */
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  /** true when the user reported activity within ONLINE_WINDOW_MS */
  online: boolean;
}

/** A heartbeat lands every 60s — allow a little slack before flipping to offline. */
const ONLINE_WINDOW_MS = 3 * 60_000;
const POLL_MS = 30_000;

function mapRow(r: any): CompanyUser {
  const lastSeen = r.last_seen_at ?? null;
  const fresh = lastSeen ? Date.now() - new Date(lastSeen).getTime() < ONLINE_WINDOW_MS : false;
  return {
    id: r.id,
    name: r.display_name || "Unnamed user",
    createdAt: r.created_at,
    lastSeenAt: lastSeen,
    online: fresh && (r.online_status ?? "offline") !== "offline",
  };
}

/**
 * Real registered users of the company, ordered by account creation (oldest first).
 * Backed by the `list_staff_directory` security-definer RPC, which exposes only
 * non-sensitive fields (no emails) and is gated to staff callers.
 */
export function useCompanyUsers() {
  const [users, setUsers] = useState<CompanyUser[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data, error } = await (supabase as any).rpc("list_staff_directory");
    if (error) {
      console.warn("[companyUsers] load failed", error.message);
    } else {
      setUsers(((data as any[]) || []).map(mapRow));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(load, POLL_MS);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  return { users, loading, refresh: load };
}
