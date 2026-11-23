import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { PendingUpload } from "@/hooks/usePremiumUploads";

interface Props {
  uploads: PendingUpload[];
  className?: string;
}

/**
 * Premium in-flight upload skeleton rows.
 * Reused across Shops, Cases, Companies, Vehicles, Inspections, Files.
 */
export function UploadingRows({ uploads, className = "" }: Props) {
  if (!uploads.length) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {uploads.map((p) => (
        <div
          key={p.id}
          className="rounded-xl border border-border bg-background/40 px-3 py-2 transition-colors animate-in fade-in slide-in-from-top-1"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px]">{p.name}</p>
              <p className="text-[11px] text-muted-foreground">
                Uploading… {Math.round(p.progress)}%
              </p>
            </div>
          </div>
          <Progress value={p.progress} className="mt-2 h-1 bg-background/60" />
        </div>
      ))}
    </div>
  );
}
