import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import AppLoader from "./components/system/AppLoader";
import {
  BOOT_FLAG_KEY,
  FIRST_BOOT_MIN_MS,
  RETURNING_BOOT_MIN_MS,
  SHELL_ENTER_TRANSITION,
} from "@/lib/bootMotion";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom";

import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";

import { FleetProvider, useFleet } from "@/store/FleetContext";
import { BrandingProvider } from "@/store/BrandingContext";
import { ThemeProvider } from "@/hooks/useTheme";

import { AppLayout } from "@/components/AppLayout";
import { OfflineOverlay } from "@/components/OfflineOverlay";

import Dashboard from "@/pages/Dashboard";
import AuthPage from "@/pages/Auth";
import OwnerLogin from "@/pages/owner/OwnerLogin";
import { OwnerLayout } from "@/components/owner/OwnerLayout";
import { lazy, Suspense } from "react";

// Heavy pages load on demand so the first screen opens fast.
const Cases = lazy(() => import("@/pages/Cases"));
const CaseDetail = lazy(() => import("@/pages/CaseDetail"));
const Fleet = lazy(() => import("@/pages/Fleet"));
const Gallery = lazy(() => import("@/pages/Gallery"));
const Companies = lazy(() => import("@/pages/Companies"));
const Shops = lazy(() => import("@/pages/Shops"));
const MaintenanceCompliance = lazy(() => import("@/pages/MaintenanceCompliance"));
const Reports = lazy(() => import("@/pages/Reports"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const ControlPanel = lazy(() => import("@/pages/ControlPanel"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const Inbox = lazy(() => import("@/pages/Inbox"));
const Bin = lazy(() => import("@/pages/Bin"));
const OwnerDashboard = lazy(() => import("@/pages/owner/OwnerDashboard"));
const OwnerAnnouncements = lazy(() => import("@/pages/owner/OwnerAnnouncements"));
const OwnerUsers = lazy(() => import("@/pages/owner/OwnerUsers"));
const OwnerRequests = lazy(() => import("@/pages/owner/OwnerRequests"));
const OwnerBranding = lazy(() => import("@/pages/owner/OwnerBranding"));
const DevAdmin = lazy(() => import("@/pages/DevAdmin"));

const PageFallback = () => (
  <div className="flex min-h-[40vh] items-center justify-center">
    <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
  </div>
);
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { OwnerAuthProvider, useOwnerAuth } from "@/hooks/useOwnerAuth";
import { NotificationProvider } from "@/hooks/useNotificationContext";
import { AuthGate } from "@/components/auth/AuthGate";
import { RouteMeta } from "@/components/seo/RouteMeta";

const queryClient = new QueryClient();

function ProtectedApp() {
  const { loading: fleetLoading } = useFleet();
  const { loading: authLoading } = useAuth();

  const [minDisplayMs] = useState(() =>
    localStorage.getItem(BOOT_FLAG_KEY) ? RETURNING_BOOT_MIN_MS : FIRST_BOOT_MIN_MS,
  );
  const [minElapsed, setMinElapsed] = useState(false);

  // Guaranteed minimum display: the loader is never cut off mid-animation.
  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), minDisplayMs);
    return () => clearTimeout(t);
  }, [minDisplayMs]);

  const ready = !fleetLoading && !authLoading;

  useEffect(() => {
    if (ready) localStorage.setItem(BOOT_FLAG_KEY, "true");
  }, [ready]);

  const showLoader = !ready || !minElapsed;

  return (
    // mode="wait" keeps the loader on screen until its own exit animation has
    // finished, so the dashboard never interrupts the dissolve.
    <AnimatePresence mode="wait">
      {showLoader ? (
        <AppLoader key="boot-loader" />
      ) : (
        <motion.div
          key="app-shell"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={SHELL_ENTER_TRANSITION}
          className="min-h-screen"
        >
          <AppLayout>
            <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/cases" element={<Cases />} />
              <Route path="/cases/:id" element={<CaseDetail />} />
              <Route path="/fleet" element={<Fleet />} />
              <Route path="/gallery" element={<Gallery />} />
              <Route path="/companies" element={<Companies />} />
              <Route path="/shops" element={<Shops />} />
              <Route path="/maintenance-compliance" element={<MaintenanceCompliance />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/control-panel" element={<ControlPanel />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/inbox" element={<Inbox />} />
              <Route path="/bin" element={<Bin />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
          </AppLayout>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function AppContent() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18, ease: "linear" }}
      className="min-h-screen"
    >
      <TooltipProvider>
        <ConfirmProvider>
          <Toaster />
          <Sonner />
          <OfflineOverlay />

          <BrowserRouter>
            <BrandingProvider>
              <RouteMeta />
              <Suspense fallback={<PageFallback />}>
              <Routes>
                {/* Owner Portal (isolated, separate from worker) */}
                <Route path="/owner" element={<OwnerAuthProvider><Outlet /></OwnerAuthProvider>}>
                  <Route index element={<Navigate to="/owner/login" replace />} />
                  <Route path="login" element={<OwnerLogin />} />
                  {/* Persistent shell: sidebar/topbar never unmount between pages. */}
                  <Route element={<OwnerLayout />}>
                    <Route path="dashboard" element={<OwnerDashboard />} />
                    <Route path="announcements" element={<OwnerAnnouncements />} />
                    <Route path="users" element={<OwnerUsers />} />
                    <Route path="requests" element={<OwnerRequests />} />
                    <Route path="branding" element={<OwnerBranding />} />
                  </Route>
                </Route>

              {/* Dev-team command center (secret-gated, isolated from worker + owner auth) */}
              <Route path="/dev-admin" element={<DevAdmin />} />

              {/* Worker routes */}
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route
                path="/*"
                element={
                  <AuthGate>
                    <FleetProvider>
                      <NotificationProvider>
                        <ProtectedApp />
                      </NotificationProvider>
                    </FleetProvider>
                  </AuthGate>
                }
              />
              </Routes>
              </Suspense>
            </BrandingProvider>
          </BrowserRouter>
        </ConfirmProvider>
      </TooltipProvider>
    </motion.div>
  );
}

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;

