import { Truck, type LucideIcon } from "lucide-react";
import { useBranding } from "@/store/BrandingContext";

interface BrandLogoProps {
  /** Icon shown when no custom logo is set (defaults to the FleetOps truck). */
  fallbackIcon?: LucideIcon;
  /** Classes for the rendered <img> when a custom logo exists. */
  className?: string;
  /** Classes for the fallback icon. */
  iconClassName?: string;
  alt?: string;
}

/**
 * Renders the owner-configured company logo, or the default FleetOps
 * icon when no custom logo has been uploaded.
 */
export function BrandLogo({
  fallbackIcon: Icon = Truck,
  className = "h-5 w-5 object-contain",
  iconClassName = "h-5 w-5",
  alt,
}: BrandLogoProps) {
  const { branding } = useBranding();

  if (branding.logoUrl) {
    return (
      <img
        src={branding.logoUrl}
        alt={alt || `${branding.name} logo`}
        className={className}
      />
    );
  }

  return <Icon className={iconClassName} />;
}
