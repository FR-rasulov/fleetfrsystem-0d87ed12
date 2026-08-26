import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CompanyAvatar } from "@/components/profile/CompanyAvatar";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { useBranding } from "@/store/BrandingContext";

export function OnboardingModal() {
  const { profile, user, refreshProfile } = useAuth();
  const { branding } = useBranding();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile && !profile.onboarded) {
      setName(profile.display_name || "");
      setOpen(true);
    }
  }, [profile]);

  if (!profile || !user) return null;

  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim() || profile.display_name, onboarded: true })
      .eq("id", user.id);
    setBusy(false);
    if (error) {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
      return;
    }
    await refreshProfile();
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={() => { /* required completion */ }}>
      <DialogContent className="max-w-md" onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Welcome to {branding.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <p className="text-sm text-muted-foreground">Pick how your name should appear across the workspace.</p>
          <div className="flex items-center gap-4">
            <CompanyAvatar name={name || profile.display_name || branding.name} size="lg" />
            <div>
              <p className="text-xs text-muted-foreground">Your avatar uses the company logo</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dn" className="text-xs">Display name</Label>
            <Input id="dn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jonathan" />
          </div>
          <Button onClick={save} disabled={busy || !name.trim()} className="w-full">Continue</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
