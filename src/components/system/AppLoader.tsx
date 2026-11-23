import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

// Intro animation plays once per page load; later mounts continue silently.
let introPlayed = false;
import { Truck } from "lucide-react";
import { useBranding } from "@/store/BrandingContext";
import { BrandLogo } from "@/components/brand/BrandLogo";

export default function AppLoader() {
  const { branding } = useBranding();
  const [skipIntro] = useState(() => {
    const skip = introPlayed || !!localStorage.getItem("app_loaded_once");
    introPlayed = true;
    return skip;
  });

  return (
    <AnimatePresence initial={!skipIntro}>
      <motion.div
        initial={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="fixed inset-0 z-[99999] flex items-center justify-center bg-background"
      >
        <div className="flex flex-col items-center gap-5">
          <div className="flex items-center gap-3">
            <BrandLogo
              fallbackIcon={Truck}
              className="h-9 w-9 object-contain"
              iconClassName="h-9 w-9 text-primary"
            />
            <span className="text-xl font-semibold tracking-tight text-foreground">
              {branding.name}
            </span>
          </div>

          <div className="h-px w-40 overflow-hidden bg-border">
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: "100%" }}
              transition={{ repeat: Infinity, duration: 1.1, ease: "linear" }}
              className="h-full w-1/2 bg-primary"
            />
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
