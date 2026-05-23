import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, isToday, isYesterday, parseISO } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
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
