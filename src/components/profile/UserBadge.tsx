import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { ActorSnapshot } from "@/lib/activity";

interface Props {
  actor?: ActorSnapshot | null;
  size?: "xs" | "sm" | "md";
  showName?: boolean;
  className?: string;
}

const sizes = {
  xs: "h-5 w-5 text-[10px]",
  sm: "h-6 w-6 text-xs",
  md: "h-8 w-8 text-sm",
};

export function UserBadge({ actor, size = "sm", showName = true, className }: Props) {
  const name = actor?.displayName || "Unknown";
  const initials = name.split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return (
    <span className={`inline-flex items-center gap-1.5 ${className ?? ""}`}>
      <Avatar className={sizes[size]}>
        {actor?.avatarUrl && <AvatarImage src={actor.avatarUrl} alt={name} />}
        <AvatarFallback className="bg-muted text-foreground/70">{initials || "?"}</AvatarFallback>
      </Avatar>
      {showName && <span className="text-xs font-medium text-foreground/90 truncate">{name}</span>}
    </span>
  );
}
