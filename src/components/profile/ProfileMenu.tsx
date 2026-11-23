import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut, Settings as SettingsIcon, User as UserIcon } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { CompanyAvatar } from "@/components/profile/CompanyAvatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProfilePanel } from "@/components/profile/ProfilePanel";

export function ProfileMenu() {
  const { profile, signOut } = useAuth();
  const [panelOpen, setPanelOpen] = useState(false);
  const navigate = useNavigate();

  if (!profile) return null;
  const name = profile.display_name || profile.email;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Account menu for ${name}`} className="flex items-center gap-2 rounded-md px-2 py-1.5 outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
          <CompanyAvatar name={name} size="sm" />
          <span className="hidden md:inline text-sm font-medium max-w-[140px] truncate">{name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="text-sm font-medium truncate">{name}</div>
            <div className="text-xs text-muted-foreground truncate">{profile.email}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setPanelOpen(true)}>
            <UserIcon className="h-4 w-4 mr-2" /> Profile
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => navigate("/settings")}>
            <SettingsIcon className="h-4 w-4 mr-2" /> Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={signOut}>
            <LogOut className="h-4 w-4 mr-2" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ProfilePanel open={panelOpen} onOpenChange={setPanelOpen} />
    </>
  );
}
