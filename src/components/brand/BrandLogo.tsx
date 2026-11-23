import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Truck, X, type LucideIcon } from "lucide-react";
import { useBranding } from "@/store/BrandingContext";
import { useLongPress } from "@/hooks/useLongPress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  /** Icon shown when no custom logo is set (defaults to the FleetOps truck). */
  fallbackIcon?: LucideIcon;
  /** Classes for the rendered <img> when a custom logo exists. */
  className?: string;
  /** Classes for the fallback icon. */
  iconClassName?: string;
  alt?: string;
  /**
   * Enables the interactive nav-logo behavior used on the top-left
   * navigation logos (owner portal + worker pages): pointer cursor, subtle
   * hover/press feedback and a press-and-hold (~2s) larger preview overlay.
   */
  interactive?: boolean;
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
  interactive = false,
}: BrandLogoProps) {
  const { branding } = useBranding();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const spanRef = useRef<HTMLSpanElement>(null);
  const openPreview = useCallback(() => setPreviewOpen(true), []);
  const closePreview = useCallback(() => {
    setPreviewOpen(false);
    // Reset hover state too: the pointer may still sit over the logo after
    // the overlay unmounts, which would otherwise re-show the tooltip.
    setHovered(false);
    // Return focus to the logo when the preview closes (a11y).
    spanRef.current?.focus({ preventScroll: true });
  }, []);
  const longPress = useLongPress({ onLongPress: openPreview });

  useEffect(() => setImageFailed(false), [branding.logoUrl]);

  const visual = branding.logoUrl && !imageFailed ? (
    <img
      src={branding.logoUrl}
      alt={alt || `${branding.name} logo`}
      className={cn("object-contain", className)}
      draggable={false}
      onError={() => setImageFailed(true)}
    />
  ) : (
    <Icon className={iconClassName} />
  );

  if (!interactive) return visual;

  return (
    <>
      <Tooltip open={(hovered || longPress.pressing) && !previewOpen}>
        <TooltipTrigger asChild>
          <span
            role="button"
            tabIndex={0}
            aria-label={`${branding.name} logo — hold to preview`}
            ref={spanRef}
            className={cn(
              // p-1 / -m-1 enlarge the touch target without changing the
              // logo's visual position in the layout.
              "inline-flex cursor-pointer select-none touch-manipulation items-center rounded-md p-1 -m-1 transition-colors duration-200",
              "hover:opacity-80 active:scale-95",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              longPress.pressing && "scale-95 opacity-80"
            )}
            style={{ WebkitTouchCallout: "none" }}
            onPointerDown={longPress.onPointerDown}
            onPointerUp={longPress.onPointerUp}
            onPointerCancel={longPress.onPointerCancel}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => {
              longPress.onPointerLeave();
              setHovered(false);
            }}
            onClick={longPress.suppressClick}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              // Keyboard equivalent of the hold gesture (Enter/Space).
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openPreview();
              }
            }}
          >
            {visual}
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          <span className="text-xs">Press and hold to preview</span>
        </TooltipContent>
      </Tooltip>

      {/* Portal the overlay to <body> so it is never confined by an ancestor
          with a transform (e.g. the owner sidebar's translate-x), which would
          otherwise break the full-viewport `fixed inset-0` backdrop. */}
      {previewOpen && createPortal(<LogoPreview fallbackIcon={Icon} onClose={closePreview} />, document.body)}
    </>
  );
}

interface LogoPreviewProps {
  fallbackIcon: LucideIcon;
  onClose: () => void;
}

/** Larger preview of the company logo, opened by long-pressing the nav logo. */
function LogoPreview({ fallbackIcon: Icon, onClose }: LogoPreviewProps) {
  const { branding } = useBranding();
  const { logoUrl, name } = branding;
  const [imageFailed, setImageFailed] = useState(false);

  // Close on Escape for keyboard users.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${name} logo preview`}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/90 p-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] max-w-[90vw] flex-col items-center gap-5 rounded-xl border border-border bg-card p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          autoFocus
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="Close logo preview"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="flex min-h-[180px] min-w-[220px] items-center justify-center">
          {logoUrl && !imageFailed ? (
            <img
              src={logoUrl}
              alt={`${name} logo`}
              className="max-h-[60vh] max-w-[70vw] rounded-lg object-contain"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-xl bg-accent/60">
              <Icon className="h-14 w-14 text-primary" />
            </div>
          )}
        </div>
        <p className="text-sm font-medium text-foreground">{name}</p>
      </div>
    </div>
  );
}
