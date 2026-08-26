import type { ActorSnapshot } from "@/lib/activity";
import { CompanyAvatar } from "@/components/profile/CompanyAvatar";

interface Props {
  actor?: ActorSnapshot | null;
  size?: "xs" | "sm" | "md";
  showName?: boolean;
  className?: string;
}

/**
 * User identity chip. The avatar always renders the owner-configured company
 * logo (never a personal avatar) — see CompanyAvatar.
 */
export function UserBadge({ actor, size = "sm", showName = true, className }: Props) {
  const name = actor?.displayName || "Unknown";
  return (
    <span className={`inline-flex items-center gap-1.5 ${className ?? ""}`}>
      <CompanyAvatar name={name} size={size} />
      {showName && <span className="text-xs font-medium text-foreground/90 truncate">{name}</span>}
    </span>
  );
}
