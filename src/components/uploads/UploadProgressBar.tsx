import { useEffect, useState } from "react";
import { Progress } from "@/components/ui/progress";

/** Simulated animated progress: climbs 8% → 90% while active, snaps to 100% then hides. */
export function useSimulatedProgress(active: boolean) {
  const [value, setValue] = useState(0);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (active) {
      setVisible(true);
      setValue(8);
      const t = setInterval(() => setValue((v) => (v < 90 ? Math.min(90, v + Math.random() * 12) : v)), 220);
      return () => clearInterval(t);
    }
    if (visible) {
      setValue(100);
      const t = setTimeout(() => setVisible(false), 350);
      return () => clearTimeout(t);
    }
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  return { value, visible };
}

export function UploadProgressBar({ active, label = "Uploading…", className = "" }: { active: boolean; label?: string; className?: string }) {
  const { value, visible } = useSimulatedProgress(active);
  if (!visible) return null;
  return (
    <div className={`animate-in fade-in ${className}`}>
      <div className="flex justify-between text-[11px] text-muted-foreground mb-1">
        <span>{label}</span><span>{Math.round(value)}%</span>
      </div>
      <Progress value={value} className="h-1 bg-muted/40" />
    </div>
  );
}

export function UploadProgressOverlay({ active }: { active: boolean }) {
  const { value, visible } = useSimulatedProgress(active);
  if (!visible) return null;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-background/60 backdrop-blur-[1px] px-3">
      <span className="text-[11px] font-medium text-foreground">{Math.round(value)}%</span>
      <Progress value={value} className="h-1 w-full max-w-[120px] bg-muted/50" />
    </div>
  );
}
