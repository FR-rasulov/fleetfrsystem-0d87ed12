import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Hourglass, LogOut, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useBranding } from "@/store/BrandingContext";
import { BrandLogo } from "@/components/brand/BrandLogo";

export type AccessStatus = "pending" | "approved" | "denied";

const COPY: Record<AccessStatus, { title: string; body: string }> = {
  pending: {
    title: "Your request is with the owner",
    body: "Your account was created. Before you can use the workspace, the owner needs to approve you as a team member. This page updates by itself the moment they decide.",
  },
  approved: {
    title: "You're in. Welcome aboard",
    body: "The owner approved your request. Your workspace is ready.",
  },
  denied: {
    title: "Access wasn't granted",
    body: "The owner declined this request to join the workspace. If you think this is a mistake, contact the owner directly. This page will update if they change their decision.",
  },
};

export function AccessStatusScreen({
  status,
  email,
  onContinue,
}: {
  status: AccessStatus;
  email: string;
  onContinue: () => void;
}) {
  const { signOut } = useAuth();
  const { branding } = useBranding();
  const copy = COPY[status];

  const tone =
    status === "approved"
      ? "text-success bg-success/10 border-success/30"
      : status === "denied"
        ? "text-destructive bg-destructive/10 border-destructive/30"
        : "text-primary bg-primary/10 border-primary/30";

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background px-4 overflow-hidden">
      <motion.div
        key={status + "-glow"}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8 }}
        className={
          "pointer-events-none absolute inset-0 " +
          (status === "approved"
            ? "bg-[radial-gradient(circle_at_50%_40%,hsl(var(--success)/0.14),transparent_60%)]"
            : status === "denied"
              ? "bg-[radial-gradient(circle_at_50%_40%,hsl(var(--destructive)/0.12),transparent_60%)]"
              : "bg-[radial-gradient(circle_at_50%_40%,hsl(var(--primary)/0.14),transparent_60%)]")
        }
      />

      <div className="relative w-full max-w-md">
        <div className="flex items-center gap-2 mb-8 justify-center">
          <div className="h-9 w-9 rounded-md bg-primary/10 flex items-center justify-center">
            <BrandLogo className="h-5 w-5 object-contain" iconClassName="h-5 w-5 text-primary" />
          </div>
          <span className="text-lg font-semibold tracking-tight">{branding.name}</span>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={status}
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-2xl border border-border/60 bg-card/50 backdrop-blur p-8 shadow-2xl text-center"
          >
            <div className="relative mx-auto mb-6 h-20 w-20">
              {status === "pending" && (
                <>
                  <motion.span
                    className="absolute inset-0 rounded-full border border-primary/30"
                    animate={{ scale: [1, 1.5], opacity: [0.6, 0] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }}
                  />
                  <motion.span
                    className="absolute inset-0 rounded-full border border-primary/30"
                    animate={{ scale: [1, 1.5], opacity: [0.6, 0] }}
                    transition={{ duration: 2, repeat: Infinity, ease: "easeOut", delay: 1 }}
                  />
                </>
              )}
              <motion.div
                initial={{ scale: 0.4, rotate: status === "denied" ? -20 : 0 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.05 }}
                className={"relative h-20 w-20 rounded-full border flex items-center justify-center " + tone}
              >
                {status === "pending" && (
                  <motion.div animate={{ rotate: [0, 180, 180, 360] }} transition={{ duration: 3, repeat: Infinity, times: [0, 0.4, 0.5, 0.9] }}>
                    <Hourglass className="h-8 w-8" />
                  </motion.div>
                )}
                {status === "approved" && <CheckCircle2 className="h-9 w-9" />}
                {status === "denied" && (
                  <motion.div animate={{ x: [0, -6, 6, -4, 4, 0] }} transition={{ duration: 0.5, delay: 0.3 }}>
                    <ShieldX className="h-8 w-8" />
                  </motion.div>
                )}
              </motion.div>
            </div>

            <h1 className="text-xl font-semibold tracking-tight mb-2">{copy.title}</h1>
            <p className="text-sm text-muted-foreground leading-relaxed">{copy.body}</p>

            {email && (
              <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/30 px-3 py-1 text-xs text-muted-foreground">
                {status === "pending" && <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />}
                {email}
              </div>
            )}

            {status === "pending" && (
              <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-muted/40">
                <motion.div
                  className="h-full w-1/3 rounded-full bg-primary/70"
                  animate={{ x: ["-100%", "300%"] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>
            )}

            <div className="mt-7 flex flex-col gap-2">
              {status === "approved" ? (
                <Button onClick={onContinue} className="w-full">
                  Enter workspace <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              ) : (
                <Button variant="outline" onClick={() => signOut()} className="w-full">
                  <LogOut className="h-4 w-4 mr-2" /> Sign out
                </Button>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
