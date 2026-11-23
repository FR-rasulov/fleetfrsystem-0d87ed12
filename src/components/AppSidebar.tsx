import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, FolderOpen, Building2, Settings, Sun, Moon, BarChart3, Gauge, Container, Image as ImageIcon, Wrench, ShieldCheck, Inbox, Trash2 } from 'lucide-react';
import { useNotificationContext } from '@/hooks/useNotificationContext';
import { useTheme } from '@/hooks/useTheme';
import { useBranding } from '@/store/BrandingContext';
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

export function AppSidebar() {
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const { unreadAnnouncements, unreadNotifications } = useNotificationContext();
  const totalUnread = unreadAnnouncements + unreadNotifications;
  const { branding } = useBranding();

  return (
    <aside className="hidden md:flex flex-col w-[220px] h-screen sticky top-0 border-r border-border bg-sidebar">
      <div className="flex items-center gap-2.5 px-5 h-14 border-b border-border">
        <BrandLogo className="h-5 w-5 object-contain" iconClassName="h-5 w-5 text-primary" interactive />
        <span className="font-semibold text-sm text-foreground tracking-tight">{branding.name}</span>
      </div>

      <nav className="flex-1 flex flex-col gap-0.5 p-3">
        {navItems.map(item => {
          const isActive = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={cn(
                'flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium transition-colors',
                isActive
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
              {item.to === '/inbox' && totalUnread > 0 && (
                <span className="ml-auto h-5 min-w-[20px] px-1.5 rounded-full bg-primary text-[11px] font-bold text-primary-foreground flex items-center justify-center tabular-nums">
                  {totalUnread > 9 ? '9+' : totalUnread}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-border space-y-0.5">
        <NavLink
          to="/bin"
          className={cn(
            'flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium transition-colors',
            location.pathname.startsWith('/bin')
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
          )}
        >
          <Trash2 className="h-4 w-4" />
          Bin
        </NavLink>
        <button
          onClick={toggle}
          className="flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors w-full"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>
      </div>
    </aside>
  );
}
