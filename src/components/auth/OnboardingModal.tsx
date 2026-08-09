import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { uploadFile } from "@/lib/storage";
import { toast } from "@/hooks/use-toast";
import { useBranding } from "@/store/BrandingContext";

export function OnboardingModal() {
  const { profile, user, refreshProfile } = useAuth();
  const { branding } = useBranding();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile && !profile.onboarded) {
      setName(profile.display_name || "");
      setAvatarUrl(profile.avatar_url);
      setOpen(true);
    }
  }, [profile]);

  if (!profile || !user) return null;

  const handleAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const up = await uploadFile("profiles", user.id, file);
      setAvatarUrl(up.url);
    } catch (err) {
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim() || profile.display_name, avatar_url: avatarUrl, onboarded: true })
      .eq("id", user.id);
    setBusy(false);
    if (error) {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
      return;
    }
    await refreshProfile();
    setOpen(false);
  };

  const initials = (name || profile.display_name || "?").split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");

  return (
    <Dialog open={open} onOpenChange={() => { /* required completion */ }}>
      <DialogContent className="max-w-md" onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Welcome to {branding.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <p className="text-sm text-muted-foreground">Pick how your name and avatar should appear across the workspace.</p>
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              {avatarUrl && <AvatarImage src={avatarUrl} />}
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div>
              <Label htmlFor="avatar" className="text-xs cursor-pointer text-primary hover:underline">Change avatar</Label>
              <input id="avatar" type="file" accept="image/*" className="hidden" onChange={handleAvatar} />
              <p className="text-[11px] text-muted-foreground mt-1">PNG, JPG up to 5MB</p>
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
