import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { supabase } from "@/integrations/supabase/client";

export interface ShiftHandover {
  id: string;
  text: string;
  author: string;
  createdAt: string;
  pinned: boolean;
}

/** app_config key — shared by every dispatcher, not just this browser. */
const CONFIG_KEY = "shift_handovers";

/** Minimal typed view of the app_config key/value table used by this hook. */
interface ConfigResult {
  data: { value: unknown } | null;
  error: { message: string } | null;
}
interface ConfigTable {
  select: (columns: string) => {
    eq: (column: string, value: string) => {
      maybeSingle: () => Promise<ConfigResult>;
    };
  };
  upsert: (row: { key: string; value: unknown }) => Promise<{
    error: { message: string } | null;
  }>;
}

const configTable = (): ConfigTable =>
  (supabase as unknown as { from: (table: string) => ConfigTable }).from(
    "app_config",
  );

/**
 * Pinned shift handovers for round-the-clock dispatcher teams.
 * Notes live in the shared app_config store so a handover written at the end of
 * one shift is immediately visible to the agent picking up the next one.
 */
export function useShiftHandovers(authorName: string) {
  const [notes, setNotes] = useState<ShiftHandover[]>([]);
  const [loading, setLoading] = useState(true);
  const authorRef = useRef(authorName);
  authorRef.current = authorName;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await configTable()
        .select("value")
        .eq("key", CONFIG_KEY)
        .maybeSingle();
      if (error) console.warn("[handovers] load failed", error.message);
      if (cancelled) return;
      if (Array.isArray(data?.value)) setNotes(data.value as ShiftHandover[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback(async (next: ShiftHandover[]) => {
    setNotes(next);
    const { error } = await configTable().upsert({
      key: CONFIG_KEY,
      value: next,
    });
    if (error) console.warn("[handovers] save failed", error.message);
  }, []);

  const add = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const note: ShiftHandover = {
        id: uuid(),
        text: trimmed,
        author: authorRef.current || "Unknown",
        createdAt: new Date().toISOString(),
        pinned: false,
      };
      persist([note, ...notes]);
    },
    [notes, persist],
  );

  const togglePin = useCallback(
    (id: string) => {
      persist(notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)));
    },
    [notes, persist],
  );

  const remove = useCallback(
    (id: string) => {
      persist(notes.filter((n) => n.id !== id));
    },
    [notes, persist],
  );

  return { handovers: notes, loading, add, togglePin, remove };
}
