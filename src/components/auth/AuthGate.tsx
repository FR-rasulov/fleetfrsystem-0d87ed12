import { ReactNode, useEffect, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import AppLoader from "@/components/system/AppLoader";
import { supabase } from "@/integrations/supabase/client";
import { AccessStatusScreen, AccessStatus } from "@/components/auth/AccessStatusScreen";

const POLL_MS = 8000;

export function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();
  const uid = session?.user?.id ?? null;
  const [status, setStatus] = useState<AccessStatus | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const prev = useRef<AccessStatus | null>(null);

  useEffect(() => {
    if (!uid) { setStatus(null); prev.current = null; return; }
    let alive = true;
    const check = async () => {
      const { data, error } = await supabase
        .from("access_requests")
        .select("status")
        .eq("user_id", uid)
        .maybeSingle();
      if (!alive || error) return;
      const next = ((data?.status as AccessStatus) ?? "pending");
      if (prev.current && prev.current !== "approved" && next === "approved") setCelebrate(true);
      prev.current = next;
      setStatus(next);
    };
    check();
    const t = setInterval(check, POLL_MS);
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    return () => { alive = false; clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [uid]);

  if (loading) return <AppLoader />;
  if (!session) {
    if (location.pathname === "/auth" || location.pathname === "/reset-password") {
      return <>{children}</>;
    }
    return <Navigate to="/auth" replace />;
  }
  if (status === null) return <AppLoader />;
  if (status !== "approved" || celebrate) {
    return (
      <AccessStatusScreen
        status={celebrate ? "approved" : status}
        email={session.user.email ?? ""}
        onContinue={() => setCelebrate(false)}
      />
    );
  }
  return <>{children}</>;
}
