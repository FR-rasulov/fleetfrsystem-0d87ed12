import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Truck } from "lucide-react";
import { useBranding } from "@/store/BrandingContext";
import { BrandLogo } from "@/components/brand/BrandLogo";
import {
  BOOT_FLAG_KEY,
  LOADER_EXIT,
  LOADER_EXIT_TRANSITION,
  OPTICAL_EASE,
} from "@/lib/bootMotion";

/** Quiet operational cues — no shouting, no exclamation marks. */
const STATUS_CUES = [
  "Initializing telemetry...",
  "Synchronizing carrier assets...",
  "Preparing workspace...",
] as const;

const CUE_INTERVAL_MS = 1600;

// The choreography plays on the first mount of a page load; later mounts (e.g.
// a workspace switch) reuse the same surfaces without replaying the entrance.
let introPlayed = false;

export default function AppLoader() {
  const { branding } = useBranding();
  const reduceMotion = useReducedMotion();
  const [cue, setCue] = useState(0);
  const [skipIntro] = useState(() => {
    const skip = introPlayed || !!localStorage.getItem(BOOT_FLAG_KEY);
    introPlayed = true;
    return skip;
  });

  // Local state only: the tick cycle never re-renders an ancestor tree.
  useEffect(() => {
    if (reduceMotion) return;
    const id = window.setInterval(
      () => setCue((i) => (i + 1) % STATUS_CUES.length),
      CUE_INTERVAL_MS,
    );
    return () => window.clearInterval(id);
  }, [reduceMotion]);

  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label="Loading workspace"
      initial={false}
      exit={LOADER_EXIT}
      transition={LOADER_EXIT_TRANSITION}
      className="fixed inset-0 z-[99999] flex select-none items-center justify-center overflow-hidden bg-background"
    >
      {/* ---------------------------------------------------------------- */}
      {/* Atmosphere: a whisper of primary light and a structural grid.     */}
      {/* ---------------------------------------------------------------- */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary opacity-[0.055] blur-[130px]" />
        <div className="absolute inset-0 opacity-[0.28] [background-image:linear-gradient(to_right,hsl(var(--border))_1px,transparent_1px),linear-gradient(to_bottom,hsl(var(--border))_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(circle_at_center,black,transparent_68%)]" />
      </div>

      <div className="relative z-10 flex w-full max-w-[380px] flex-col items-center px-6">
        {/* Brand badge */}
        <motion.div
          initial={skipIntro || reduceMotion ? false : { scale: 0.92, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 24 }}
          className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border/80 bg-secondary/40 shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.05)] backdrop-blur-md"
        >
          <BrandLogo
            fallbackIcon={Truck}
            alt=""
            className="h-7 w-7 object-contain"
            iconClassName="h-7 w-7 text-primary"
          />
        </motion.div>

        <motion.h1
          initial={skipIntro || reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: OPTICAL_EASE, delay: skipIntro ? 0 : 0.08 }}
          className="mt-6 max-w-full truncate text-[15px] font-semibold tracking-[-0.02em] text-foreground"
        >
          {branding.name}
        </motion.h1>

        <motion.p
          initial={skipIntro || reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: OPTICAL_EASE, delay: skipIntro ? 0 : 0.14 }}
          className="mt-1.5 text-[11px] tracking-[0.02em] text-muted-foreground"
        >
          Fleet Operations Management
        </motion.p>

        {/* -------------------------------------------------------------- */}
        {/* Kinetic horizon: hairline runway, light sweep, truck in cruise. */}
        {/* -------------------------------------------------------------- */}
        <div className="relative mt-10 w-[320px] sm:w-[360px]">
          <div className="relative h-[1.5px] w-full overflow-hidden rounded-full bg-border/60">
            {!reduceMotion && (
              <motion.div
                aria-hidden
                initial={{ x: "-130%" }}
                animate={{ x: "330%" }}
                transition={{
                  duration: 2.4,
                  repeat: Infinity,
                  repeatDelay: 0.4,
                  delay: 0.5,
                  ease: [0.25, 1, 0.5, 1],
                }}
                className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-primary/70 to-transparent will-change-transform"
              />
            )}
          </div>

          {reduceMotion ? (
            <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 text-foreground">
              <TruckSilhouette />
            </div>
          ) : (
            <motion.div
              aria-hidden
              initial={{ x: -170 }}
              animate={{ x: [-170, 40, 80, 380] }}
              transition={{
                duration: 2.6,
                times: [0, 0.32, 0.6, 1],
                ease: OPTICAL_EASE,
                repeat: Infinity,
                repeatDelay: 0.9,
              }}
              className="pointer-events-none absolute bottom-0 left-0 text-foreground will-change-transform"
            >
              {/* Micro-suspension: a half-pixel float, never a bounce. */}
              <motion.div
                animate={{ y: [0, -0.5, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              >
                {/* Headlight cast, ~36px ahead of the bumper. */}
                <div className="absolute right-0 top-1/2 h-2 w-9 translate-x-full -translate-y-1/2 bg-gradient-to-r from-primary/12 via-primary/[0.06] to-transparent blur-[3px]" />
                <TruckSilhouette />
              </motion.div>
            </motion.div>
          )}
        </div>

        {/* Status cue: fixed height, zero layout shift on crossfade. */}
        <div className="relative mt-6 h-4 w-full overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={reduceMotion ? "static" : cue}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.3, ease: OPTICAL_EASE }}
              className="absolute inset-x-0 text-center text-[11px] tracking-[0.02em] text-muted-foreground"
            >
              {reduceMotion ? STATUS_CUES[0] : STATUS_CUES[cue]}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}

/**
 * Aerodynamic semi + dry-van silhouette. Pure vector, `currentColor` only, so
 * it inherits the semantic foreground token in both themes.
 */
function TruckSilhouette() {
  return (
    <svg
      viewBox="0 0 168 35"
      className="h-8 w-auto"
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      {/* Dry-van trailer */}
      <rect
        x="1.5"
        y="5"
        width="102"
        height="23"
        rx="2"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="0.75"
      />
      <path d="M6 9h93" stroke="currentColor" strokeOpacity="0.1" strokeWidth="0.75" />
      {/* Trailer tandem */}
      <circle cx="84" cy="31.5" r="3.4" fill="currentColor" fillOpacity="0.38" />
      <circle cx="93.5" cy="31.5" r="3.4" fill="currentColor" fillOpacity="0.38" />
      {/* Tractor: long hood, raked windshield, squared tail */}
      <path
        d="M108.5 31.5V12.4L111.6 8.6H127.4L139.6 16.4L156 18.4L158.5 22.2V31.5Z"
        fill="currentColor"
        fillOpacity="0.76"
      />
      {/* Roof fairing, blending into the trailer height */}
      <path
        d="M109.6 8.9C109.6 5.8 111 4.2 113.8 4.2H125.6C129.4 4.2 132 6 132.6 8.9Z"
        fill="currentColor"
        fillOpacity="0.38"
      />
      {/* Windshield glazing cut back to the surface underneath */}
      <path
        d="M113.4 9.4H126.6L137.6 15.9H115.8Z"
        fill="hsl(var(--background))"
        fillOpacity="0.8"
      />
      {/* Drive tandem + steer axle */}
      <circle cx="119" cy="31.5" r="3.4" fill="currentColor" fillOpacity="0.38" />
      <circle cx="127.5" cy="31.5" r="3.4" fill="currentColor" fillOpacity="0.38" />
      <circle cx="150.5" cy="31.5" r="3.4" fill="currentColor" fillOpacity="0.38" />
    </svg>
  );
}
