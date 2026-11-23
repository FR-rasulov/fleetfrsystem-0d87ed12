import { Suspense, useState } from "react";
import { Navigate, Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  LogOut,
  Shield,
  Bell,
  ChevronLeft,
  ChevronRight,
  Loader2,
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
import {
  useOwnerAnnouncements,
  useOwnerOverview,
  useOwnerRequests,
} from "@/hooks/useOwnerData";
import { useBranding } from "@/store/BrandingContext";
import { BrandLogo } from "@/components/brand/BrandLogo";

const navItems = [
  { to: "/owner/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/owner/requests", icon: UserPlus, label: "Access requests" },
  { to: "/owner/users", icon: Users, label: "Users" },
  { to: "/owner/announcements", icon: Megaphone, label: "Announcements" },
  { to: "/owner/branding", icon: Palette, label: "Branding" },
];

function OwnerPageFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin text-white/20" />
    </div>
  );
}

/**
 * Persistent owner shell.
 *
 * Rendered by the layout route in App.tsx and never unmounted between owner
 * pages: the sidebar, collapse state and top bar survive every navigation.
 * Lazy pages suspend inside <main>, so only the content area shows a loader.
 */
export function OwnerLayout() {
  const { username, organizationName, logout, isAuthenticated, loading } = useOwnerAuth();
  const { branding } = useBranding();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Warm every shared owner query in the persistent shell, not in each page.
  // The first visit to any tab is instant and no page owns a loading state.
  useOwnerOverview();
  useOwnerRequests();
  useOwnerAnnouncements();

  const handleLogout = async () => {
    await logout();
    navigate("/owner/login", { replace: true });
  };

  // Central auth guard for every owner page. /owner/login is outside this
  // layout, so unauthenticated visitors never see the shell.
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-white/25" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/owner/login" replace />;
  }

  const NavItem = ({ item }: { item: typeof navItems[number] }) => {
    const isActive = location.pathname === item.to || location.pathname.startsWith(item.to + "/");
    return (
      <button
        onClick={() => {
          navigate(item.to);
          setMobileOpen(false);
        }}
        className={cn(
          "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm transition-colors duration-150",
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
          "fixed md:sticky md:top-0 md:h-screen inset-y-0 left-0 z-50 flex flex-col bg-[#0d0d0e] border-r border-white/[0.06] transition-[width,transform] duration-200",
          collapsed && !mobileOpen ? "w-[60px]" : "w-[220px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        )}
      >
        {/* Logo */}
        <div className={cn(
          "flex items-center h-14 border-b border-white/[0.06] shrink-0",
          collapsed && !mobileOpen ? "justify-center px-0" : "px-4 gap-3"
        )}>
          <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
            <BrandLogo fallbackIcon={Shield} className="h-4 w-4 object-contain" iconClassName="h-4 w-4 text-emerald-400" interactive />
          </div>
          {(!collapsed || mobileOpen) && (
            <span className="text-sm font-semibold text-white/80 tracking-tight truncate">{branding.name}</span>
          )}
          {mobileOpen && (
            <button
              onClick={() => setMobileOpen(false)}
              className="ml-auto h-9 w-9 shrink-0 rounded-lg text-white/40 hover:text-white/80 hover:bg-white/[0.06] flex items-center justify-center md:hidden"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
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
          {(!collapsed || mobileOpen) && (username || organizationName) && (
            <div className="px-3 py-2 text-[11px] text-white/30 truncate">
              {organizationName && (
                <div className="text-white/40 truncate">{organizationName}</div>
              )}
              {username && (
                <div className="truncate">
                  Signed in as <span className="text-white/50">{username}</span>
                </div>
              )}
            </div>
          )}
          <button
            onClick={handleLogout}
            className={cn(
              "flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-white/40 hover:text-red-400 hover:bg-red-500/5 transition-colors duration-150 border border-transparent hover:border-red-500/10",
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
            className="hidden md:flex items-center justify-center w-full px-3 py-1.5 rounded-lg text-white/20 hover:text-white/40 hover:bg-white/[0.04] transition-colors"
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
              className="relative h-8 w-8 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center justify-center text-white/30 hover:text-white/60 hover:bg-white/[0.06] transition-colors"
            >
              <Bell className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Page content — only this area suspends while a lazy page loads. */}
        <main className="flex-1 overflow-auto">
          <Suspense fallback={<OwnerPageFallback />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
