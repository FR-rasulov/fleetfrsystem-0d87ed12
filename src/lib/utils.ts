import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, isToday, isYesterday, parseISO } from "date-fns";
import type { KeyboardEvent } from "react";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Focus treatment shared by containers made activatable with `activationProps`. */
export const activationFocus =
  "focus-visible:border-primary focus-visible:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/**
 * Makes a non-interactive container (table row, card, tile) behave like a link
 * for keyboard and screen-reader users. Enter and Space activate it; keys pressed
 * inside nested controls are ignored so those controls keep working normally.
 */
export function activationProps<T extends HTMLElement>(
  onActivate: () => void,
  label: string,
  role: "link" | "button" = "link",
) {
  return {
    role,
    tabIndex: 0,
    "aria-label": label,
    onKeyDown: (event: KeyboardEvent<T>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onActivate();
      }
    },
  };
}

/**
 * Smart timestamp formatting:
 * - Today → time (e.g., "3:45 PM")
 * - Yesterday → "Yesterday"
 * - Older → date (e.g., "Jan 15" or "Jan 15, 2024" if different year)
 */
export function formatActivityTimestamp(isoDate: string): string {
  try {
    const date = parseISO(isoDate);
    const now = new Date();
    if (isToday(date)) {
      return format(date, "h:mm a");
    }
    if (isYesterday(date)) {
      return "Yesterday";
    }
    if (date.getFullYear() === now.getFullYear()) {
      return format(date, "MMM d");
    }
    return format(date, "MMM d, yyyy");
  } catch {
    return isoDate;
  }
}
