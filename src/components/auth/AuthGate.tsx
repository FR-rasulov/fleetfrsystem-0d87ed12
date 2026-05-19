import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import AppLoader from "@/components/system/AppLoader";

export function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) return <AppLoader />;
  if (!session) {
    if (location.pathname === "/auth" || location.pathname === "/reset-password") {
      return <>{children}</>;
    }
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}
