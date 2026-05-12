import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import AppLoader from "./components/system/AppLoader";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";

import { FleetProvider } from "@/store/FleetContext";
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
import Reports from "@/pages/Reports";
import SettingsPage from "@/pages/SettingsPage";
import ControlPanel from "@/pages/ControlPanel";
import NotFound from "@/pages/NotFound";

const queryClient = new QueryClient();

const App = () => {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(false);
    }, 2400);

    return () => clearTimeout(timer);
  }, []);

  return (
    <AnimatePresence mode="wait">
      {loading ? (
        <AppLoader />
      ) : (
        <motion.div
          initial={{
            opacity: 0,
            y: 12,
            filter: "blur(10px)",
          }}
          animate={{
            opacity: 1,
            y: 0,
            filter: "blur(0px)",
          }}
          transition={{
            duration: 0.7,
            ease: "easeOut",
          }}
          className="min-h-screen"
        >
          <QueryClientProvider client={queryClient}>
            <ThemeProvider>
              <FleetProvider>
                <TooltipProvider>
                  <Toaster />
                  <Sonner />
                  <OfflineOverlay />

                  <BrowserRouter>
                    <AppLayout>
                      <Routes>
                        <Route path="/" element={<Dashboard />} />
                        <Route path="/cases" element={<Cases />} />
                        <Route path="/cases/:id" element={<CaseDetail />} />
                        <Route path="/fleet" element={<Fleet />} />
                        <Route path="/gallery" element={<Gallery />} />
                        <Route path="/companies" element={<Companies />} />
                        <Route path="/shops" element={<Shops />} />
                        <Route path="/reports" element={<Reports />} />
                        <Route
                          path="/control-panel"
                          element={<ControlPanel />}
                        />
                        <Route
                          path="/settings"
                          element={<SettingsPage />}
                        />
                        <Route path="*" element={<NotFound />} />
                      </Routes>
                    </AppLayout>
                  </BrowserRouter>
                </TooltipProvider>
              </FleetProvider>
            </ThemeProvider>
          </QueryClientProvider>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default App;