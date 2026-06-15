import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Periodically updates user_last_seen so the Owner Portal shows accurate real-time data.
 * Call this in the AuthProvider whenever a user session is active.
 * Updates every 60 seconds while the user has the app open.
 */
export function useUserActivityHeartbeat(userId: string | null) {
  useEffect(() => {
    if (!userId) return;

    const heartbeat = async () => {
      try {
        await supabase.from("user_last_seen").upsert(
          {
            user_id: userId,
            last_seen_at: new Date().toISOString(),
            online_status: "online",
          },
          { onConflict: "user_id", ignoreDuplicates: false }
        );
      } catch {
        // Silently fail — heartbeat is non-critical
      }
    };

    // Immediate first update
    heartbeat();

    // Then every 60 seconds
    const interval = setInterval(heartbeat, 60_000);
    return () => clearInterval(interval);
  }, [userId]);
}
