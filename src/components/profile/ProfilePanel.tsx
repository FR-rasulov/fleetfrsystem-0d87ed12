import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CompanyAvatar } from "@/components/profile/CompanyAvatar";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

export function ProfilePanel({ open, onOpenChange }: { open: boolean; onOpenChange: (b: boolean) => void }) {
  const { profile, user, refreshProfile } = useAuth();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile) {
      setName(profile.display_name);
    }
  }, [profile, open]);

  if (!profile || !user) return null;
  const dirty = name !== profile.display_name;

  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim() || profile.display_name })
      .eq("id", user.id);
    setBusy(false);
    if (error) {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
      return;
    }
    await refreshProfile();
    toast({ title: "Profile updated" });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Profile</SheetTitle>
        </SheetHeader>
        <div className="space-y-5 mt-6">
          <div className="flex items-center gap-4">
            <CompanyAvatar name={name} size="lg" />
            <div>
              <p className="text-xs text-muted-foreground">Avatar uses the company logo</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Display name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Email</Label>
            <Input value={profile.email} readOnly className="bg-muted/40" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Sign-in method</Label>
              <Input value={profile.auth_provider} readOnly className="bg-muted/40 capitalize" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Member since</Label>
              <Input value={new Date(profile.created_at).toLocaleDateString()} readOnly className="bg-muted/40" />
            </div>
          </div>

          <Button onClick={save} disabled={!dirty || busy} className="w-full">Save changes</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
