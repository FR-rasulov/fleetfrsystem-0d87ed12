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
      exit={{
        opacity: 0,
        scale: 1.02,
        filter: "blur(12px)",
      }}
      transition={{
        duration: 0.8,
        ease: "easeInOut",
      }}
      className="
        fixed inset-0 z-[99999]
        flex items-center justify-center
        overflow-hidden
        bg-[#050816]
      "
    >
      {/* BACKGROUND GLOW */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.18),transparent_65%)]" />

      {/* GRID */}
      <div
        className="
          absolute inset-0 opacity-[0.03]
          [background-image:linear-gradient(rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.08)_1px,transparent_1px)]
          [background-size:50px_50px]
        "
      />

      <div className="relative z-10 flex flex-col items-center">
        {/* LOGO */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            duration: 0.7,
          }}
          className="mb-10 flex items-center gap-5"
        >
          {/* ICON */}
          <motion.div
            animate={{
              boxShadow: [
                "0 0 0px rgba(37,99,235,0.0)",
                "0 0 40px rgba(37,99,235,0.45)",
                "0 0 0px rgba(37,99,235,0.0)",
              ],
            }}
            transition={{
              repeat: Infinity,
              duration: 2.5,
            }}
            className="
              flex h-20 w-20 items-center justify-center
              rounded-3xl
              border border-blue-500/20
              bg-blue-500/10
              backdrop-blur-xl
            "
          >
            <BrandLogo
              fallbackIcon={Truck}
              className="h-10 w-10 object-contain"
              iconClassName="h-10 w-10 text-blue-400"
            />
          </motion.div>

          {/* TEXT */}
          <div>
            <h1 className="text-4xl font-semibold tracking-tight text-white">
              {branding.name}
            </h1>

            <p className="mt-2 text-sm tracking-[0.25em] text-slate-500 uppercase">
              Fleet Intelligence System
            </p>
          </div>
        </motion.div>

        {/* ROAD */}
        <div className="relative h-[3px] w-[360px] overflow-hidden rounded-full bg-white/10">
          <motion.div
            animate={{
              x: ["-120%", "420%"],
            }}
            transition={{
              repeat: Infinity,
              duration: 2.2,
              ease: "linear",
            }}
            className="
              absolute top-0
              h-full w-24
              bg-gradient-to-r
              from-transparent
              via-blue-500
              to-transparent
            "
          />
        </div>

        {/* TRUCK ANIMATION */}
        <div className="relative mt-6 h-10 w-[360px] overflow-hidden">
          <motion.div
            animate={{
              x: [-80, 360],
            }}
            transition={{
              repeat: Infinity,
              duration: 3,
              ease: "linear",
            }}
            className="absolute left-0 top-0"
          >
            <Truck className="h-6 w-6 text-blue-400" />
          </motion.div>
        </div>

        {/* TEXT */}
        <motion.p
          animate={{
            opacity: [0.4, 1, 0.4],
          }}
          transition={{
            repeat: Infinity,
            duration: 2,
          }}
          className="
            mt-6
            text-sm
            tracking-[0.3em]
            text-slate-500
            uppercase
          "
        >
          Synchronizing Fleet Operations
        </motion.p>
      </div>
    </motion.div>
    </AnimatePresence>
  );
}