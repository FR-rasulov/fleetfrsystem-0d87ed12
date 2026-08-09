import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import AppLoader from "./components/system/AppLoader";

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
import Cases from "@/pages/Cases";
import CaseDetail from "@/pages/CaseDetail";
import Fleet from "@/pages/Fleet";
import Gallery from "@/pages/Gallery";
import Companies from "@/pages/Companies";
import Shops from "@/pages/Shops";
import MaintenanceCompliance from "@/pages/MaintenanceCompliance";
import Reports from "@/pages/Reports";
import SettingsPage from "@/pages/SettingsPage";
import ControlPanel from "@/pages/ControlPanel";
import NotFound from "@/pages/NotFound";
import AuthPage from "@/pages/Auth";
import ResetPassword from "@/pages/ResetPassword";
import Inbox from "@/pages/Inbox";
import OwnerLogin from "@/pages/owner/OwnerLogin";
import OwnerDashboard from "@/pages/owner/OwnerDashboard";
import OwnerAnnouncements from "@/pages/owner/OwnerAnnouncements";
import OwnerUsers from "@/pages/owner/OwnerUsers";
import OwnerBranding from "@/pages/owner/OwnerBranding";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { OwnerAuthProvider, useOwnerAuth } from "@/hooks/useOwnerAuth";
import { NotificationProvider } from "@/hooks/useNotificationContext";
import { AuthGate } from "@/components/auth/AuthGate";
import { RouteMeta } from "@/components/seo/RouteMeta";

const queryClient = new QueryClient();

function ProtectedApp() {
  const { loading: fleetLoading } = useFleet();
  const { loading: authLoading } = useAuth();

  const [showLoader, setShowLoader] = useState(() => {
    return !sessionStorage.getItem("app_loaded_once");
  });

  useEffect(() => {
    if (!fleetLoading && !authLoading) {
      sessionStorage.setItem("app_loaded_once", "true");
      const t = setTimeout(() => setShowLoader(false), 120);
      return () => clearTimeout(t);
    }
  }, [fleetLoading, authLoading]);

  if ((fleetLoading || authLoading) && showLoader) return <AppLoader />;

  return (
    <AppLayout>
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
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppLayout>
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
              <Routes>
                {/* Owner Portal (isolated, separate from worker) */}
                <Route path="/owner" element={<OwnerAuthProvider><Outlet /></OwnerAuthProvider>}>
                  <Route index element={<Navigate to="/owner/login" replace />} />
                  <Route path="login" element={<OwnerLogin />} />
                  <Route path="dashboard" element={<OwnerDashboard />} />
                  <Route path="announcements" element={<OwnerAnnouncements />} />
                  <Route path="users" element={<OwnerUsers />} />
                  <Route path="branding" element={<OwnerBranding />} />
                </Route>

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

