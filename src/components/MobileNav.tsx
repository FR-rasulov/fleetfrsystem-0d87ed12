import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FolderOpen, Building2, Settings,
  Menu, X, BarChart3, Gauge, Container, Wrench,
  Image as ImageIcon, ShieldCheck, Inbox, Sun, Moon, Trash2,
} from 'lucide-react';
import { useBranding } from '@/store/BrandingContext';
import { useTheme } from '@/hooks/useTheme';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { cn } from '@/lib/utils';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/cases', icon: FolderOpen, label: 'Cases' },
  { to: '/fleet', icon: Container, label: 'Fleet' },
  { to: '/companies', icon: Building2, label: 'Companies' },
  { to: '/maintenance-compliance', icon: ShieldCheck, label: 'Maintenance & Compliance' },
  { to: '/shops', icon: Wrench, label: 'Shops' },
  { to: '/gallery', icon: ImageIcon, label: 'Gallery' },
  { to: '/reports', icon: BarChart3, label: 'Reports' },
  { to: '/control-panel', icon: Gauge, label: 'Control Panel' },
  { to: '/settings', icon: Settings, label: 'Settings' },
  { to: '/inbox', icon: Inbox, label: 'Inbox' },
];

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { branding } = useBranding();
  const { theme, toggle } = useTheme();

  return (
    <div className="md:hidden">
      <button
        onClick={() => setOpen(true)}
        className="text-muted-foreground hover:text-foreground p-1 -ml-1 transition-colors"
        aria-label="Open navigation menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/30 z-40 animate-fade-in"
            onClick={() => setOpen(false)}
          />
          {/* Slide-in drawer */}
          <div className="fixed left-0 top-0 bottom-0 w-[280px] max-w-[85vw] bg-sidebar border-r border-border z-50 animate-fade-in shadow-xl flex flex-col">
            <div className="flex items-center justify-between px-5 h-14 border-b border-border">
              <div className="flex items-center gap-2.5">
                <BrandLogo className="h-5 w-5 object-contain" iconClassName="h-5 w-5 text-primary" interactive />
                <span className="font-semibold text-sm text-foreground tracking-tight">{branding.name}</span>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="text-muted-foreground hover:text-foreground p-1 transition-colors"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 flex flex-col gap-0.5 p-3 overflow-y-auto">
              {navItems.map(item => {
                const isActive = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={cn(
                      'flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-accent text-foreground'
                        : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>

            <div className="p-3 border-t border-border space-y-0.5">
              <NavLink
                to="/bin"
                onClick={() => setOpen(false)}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium transition-colors',
                  location.pathname.startsWith('/bin')
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
                )}
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                Bin
              </NavLink>
              <button
                onClick={toggle}
                className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors w-full"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
