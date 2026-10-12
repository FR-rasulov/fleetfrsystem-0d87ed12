import { ReactNode, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  LogOut,
  Shield,
  Bell,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Megaphone,
  Users,
  Clock,
  Palette,
  UserPlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useOwnerAuth } from "@/hooks/useOwnerAuth";
import { useBranding } from "@/store/BrandingContext";
import { BrandLogo } from "@/components/brand/BrandLogo";

const navItems = [
  { to: "/owner/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/owner/requests", icon: UserPlus, label: "Access requests" },
  { to: "/owner/users", icon: Users, label: "Users" },
  { to: "/owner/announcements", icon: Megaphone, label: "Announcements" },
  { to: "/owner/branding", icon: Palette, label: "Branding" },
];

export function OwnerLayout({ children }: { children: ReactNode }) {
  const { username, logout } = useOwnerAuth();
  const { branding } = useBranding();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/owner/login", { replace: true });
  };

  const NavItem = ({ item }: { item: typeof navItems[number] }) => {
    const isActive = location.pathname === item.to || location.pathname.startsWith(item.to + "/");
    return (
      <button
        onClick={() => {
          navigate(item.to);
          setMobileOpen(false);
        }}
        className={cn(
          "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm transition-all duration-150",
          collapsed && !mobileOpen ? "justify-center px-2" : "",
          isActive
            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/10"
            : "text-white/40 hover:text-white/70 hover:bg-white/[0.04] border border-transparent"
        )}
        title={collapsed && !mobileOpen ? item.label : undefined}
      >
        <item.icon className="h-4 w-4 shrink-0" />
        {(!collapsed || mobileOpen) && <span className="truncate">{item.label}</span>}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/80 flex">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed md:static inset-y-0 left-0 z-50 flex flex-col bg-[#0d0d0e] border-r border-white/[0.06] transition-all duration-200",
          collapsed && !mobileOpen ? "w-[60px]" : "w-[220px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        )}
      >
        {/* Logo */}
        <div className={cn(
          "flex items-center h-14 border-b border-white/[0.06] shrink-0",
          collapsed && !mobileOpen ? "justify-center px-0" : "px-4 gap-3"
        )}>
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <BrandLogo fallbackIcon={Shield} className="h-4 w-4 object-contain" iconClassName="h-4 w-4 text-emerald-400" interactive />
          </div>
          {(!collapsed || mobileOpen) && (
            <span className="text-sm font-semibold text-white/80 tracking-tight truncate">{branding.name}</span>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
        </nav>

        {/* Bottom section */}
        <div className="p-2 border-t border-white/[0.06] space-y-1">
          {(!collapsed || mobileOpen) && username && (
            <div className="px-3 py-2 text-[11px] text-white/30 truncate">
              Signed in as <span className="text-white/50">{username}</span>
            </div>
          )}
          <button
            onClick={handleLogout}
            className={cn(
              "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-white/40 hover:text-red-400 hover:bg-red-500/5 transition-all duration-150 border border-transparent hover:border-red-500/10",
              collapsed && !mobileOpen ? "justify-center px-2" : ""
            )}
            title={collapsed && !mobileOpen ? "Sign out" : undefined}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {(!collapsed || mobileOpen) && <span>Sign out</span>}
          </button>

          {/* Collapse toggle (desktop only) */}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="hidden md:flex items-center justify-center w-full px-3 py-1.5 rounded-lg text-white/20 hover:text-white/40 hover:bg-white/[0.04] transition-all"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between h-14 px-4 border-b border-white/[0.06] bg-[#0a0a0b]/80 backdrop-blur-xl">
          <div className="flex items-center gap-3 md:hidden">
            <button
              onClick={() => setMobileOpen(true)}
              className="text-white/40 hover:text-white/70 transition-colors"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="h-6 w-6 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
              <BrandLogo fallbackIcon={Shield} className="h-3 w-3 object-contain" iconClassName="h-3 w-3 text-emerald-400" interactive />
            </div>
            <span className="text-sm font-semibold text-white/70">{branding.name}</span>
          </div>

          <div className="hidden md:flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-white/20" />
            <span className="text-xs text-white/30">
              {new Date().toLocaleDateString("en-US", {
                weekday: "short",
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/owner/announcements")}
              className="relative h-8 w-8 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center justify-center text-white/30 hover:text-white/60 hover:bg-white/[0.06] transition-all"
            >
              <Bell className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
