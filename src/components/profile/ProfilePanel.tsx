import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { uploadFile } from "@/lib/storage";
import { toast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

export function ProfilePanel({ open, onOpenChange }: { open: boolean; onOpenChange: (b: boolean) => void }) {
  const { profile, user, refreshProfile } = useAuth();
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile) {
      setName(profile.display_name);
      setAvatarUrl(profile.avatar_url);
    }
  }, [profile, open]);

  if (!profile || !user) return null;
  const initials = (name || "?").split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  const dirty = name !== profile.display_name || avatarUrl !== profile.avatar_url;

  const handleAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const up = await uploadFile("profiles", user.id, file);
      setAvatarUrl(up.url);
    } catch {
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim() || profile.display_name, avatar_url: avatarUrl })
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
            <Avatar className="h-16 w-16">
              {avatarUrl && <AvatarImage src={avatarUrl} />}
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div>
              <Label htmlFor="ava-pan" className="text-xs cursor-pointer text-primary hover:underline">
                {busy ? <span className="inline-flex items-center"><Loader2 className="h-3 w-3 mr-1 animate-spin" />Uploading</span> : "Change avatar"}
              </Label>
              <input id="ava-pan" type="file" accept="image/*" className="hidden" onChange={handleAvatar} />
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
