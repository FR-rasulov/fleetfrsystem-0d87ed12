/**
 * Shared boot-transition tokens.
 *
 * The boot loader, the workspace shell and the auth gate must agree on timing
 * and easing, otherwise the hand-offs read as separate animations.
 */

/** Storage key marking that this browser has completed its first boot. */
export const BOOT_FLAG_KEY = "app_loaded_once";

/** Apple-style optical easing: fast departure, long settle. */
export const OPTICAL_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** Full choreography on the first boot of this browser. */
export const FIRST_BOOT_MIN_MS = 1000;
/** Short floor afterwards, so the loader never flashes in and out. */
export const RETURNING_BOOT_MIN_MS = 320;

/** The loader's optical dissolve (opacity, scale, defocus). */
export const LOADER_EXIT = { opacity: 0, scale: 1.015, filter: "blur(8px)" };
export const LOADER_EXIT_TRANSITION = { duration: 0.55, ease: OPTICAL_EASE };

/** The workspace reveal once the loader has dissolved. */
export const SHELL_ENTER_TRANSITION = { duration: 0.45, ease: OPTICAL_EASE };

/**
 * Presence mode for the auth gate. Sync on purpose: the next view mounts
 * underneath while the loader dissolves, so there is never a blank frame.
 * `wait` would hold the app tree back until the dissolve ends, only to show
 * its own loader a moment later.
 */
export const GATE_PRESENCE_MODE = "sync" as const;
