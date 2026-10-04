import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useBranding } from "@/store/BrandingContext";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { cn } from "@/lib/utils";

const sizes = {
  xs: "h-5 w-5 text-[10px]",
  sm: "h-6 w-6 text-xs",
  md: "h-8 w-8 text-sm",
  lg: "h-10 w-10 text-base",
};

interface Props {
  /** Used only for alt text / initials fallback when no company logo is configured. */
  name?: string | null;
  size?: keyof typeof sizes;
  className?: string;
}

/**
 * Company-identity avatar.
 * The owner-configured company logo is ALWAYS used for every user; personal
 * avatars are intentionally never shown. When no logo is configured we fall
 * back to the app's default branding behaviour (initials).
 */
export function CompanyAvatar({ name, size = "sm", className }: Props) {
  const { branding } = useBranding();
  const label = name || branding.name;
  const initials =
    (name || branding.name)
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join("") || "?";

  return (
    <Avatar className={cn(sizes[size], "shrink-0 border border-border/60", className)}>
      {branding.logoUrl ? (
        <BrandLogo alt={`${label} — ${branding.name}`} className="h-full w-full object-contain p-0.5" iconClassName="h-full w-full" />
      ) : (
        <AvatarFallback className="bg-muted text-foreground/70">{initials}</AvatarFallback>
      )}
    </Avatar>
  );
}
