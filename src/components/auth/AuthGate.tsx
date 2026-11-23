import { ReactNode, useEffect, useRef, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import AppLoader from "@/components/system/AppLoader";
import { supabase } from "@/integrations/supabase/client";
import { AccessStatusScreen, AccessStatus } from "@/components/auth/AccessStatusScreen";
import { claimCompanyAccess, claimOrganizationAccess } from "@/lib/ownerApi";
import { notifyBrandingChanged } from "@/lib/brandingEvents";
import {
  JOIN_COMPANY_STORAGE_KEY,
  JOIN_ORG_STORAGE_KEY,
} from "@/store/BrandingContext";

const POLL_MS = 8000;

export function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading, profile } = useAuth();
  const location = useLocation();
  const uid = session?.user?.id ?? null;
  const [status, setStatus] = useState<AccessStatus | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const prev = useRef<AccessStatus | null>(null);

  // Attach this worker to the tenant (organization) and the carrier company
  // behind their invite link, then re-resolve branding. Covers OAuth returns.
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    const orgSlug = localStorage.getItem(JOIN_ORG_STORAGE_KEY);
    claimOrganizationAccess(orgSlug)
      .catch(() => null)
      .then(() => claimCompanyAccess(localStorage.getItem(JOIN_COMPANY_STORAGE_KEY)))
      .catch(() => null)
      .then((claimed) => {
        if (!alive) return;
        // Use the claim response so a freshly attached worker does not sit on
        // the loader until the next 8s poll.
        if (claimed?.status) {
          setStatus((current) => current ?? (claimed.status as AccessStatus));
        }
        // The invite is spent once the account is attached, so a later signup
        // on this browser is not pulled into the same tenant.
        try {
          localStorage.removeItem(JOIN_ORG_STORAGE_KEY);
        } catch {
          // storage unavailable
        }
        notifyBrandingChanged();
      });
    return () => {
      alive = false;
    };
  }, [uid]);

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

  // Approved but not attached to any tenant: send them back to /auth with an
  // informative empty state instead of showing an empty workspace.
  if (
    status === "approved" &&
    !celebrate &&
    profile &&
    profile.id === uid &&
    !profile.organization_id
  ) {
    return <Navigate to="/auth?reason=no-org" replace />;
  }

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
