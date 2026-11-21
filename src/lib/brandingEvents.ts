/** Raised after sign-in / sign-out so branding re-resolves immediately. */
export const BRANDING_CHANGED_EVENT = "fleetops:branding-changed";

export function notifyBrandingChanged() {
  try {
    window.dispatchEvent(new Event(BRANDING_CHANGED_EVENT));
  } catch {
    // Non-browser environments (tests) simply skip the notification.
  }
}
