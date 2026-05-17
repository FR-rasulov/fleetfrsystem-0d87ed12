import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, FolderOpen, Building2, Settings, Menu, X, Truck, BarChart3, Gauge, Container, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/cases', icon: FolderOpen, label: 'Cases' },
  { to: '/fleet', icon: Container, label: 'Fleet' },
  { to: '/companies', icon: Building2, label: 'Companies' },
  { to: '/maintenance-compliance', icon: ShieldCheck, label: 'Maintenance & Compliance' },
  { to: '/gallery', icon: ImageIcon, label: 'Gallery' },
  { to: '/reports', icon: BarChart3, label: 'Reports' },
  { to: '/control-panel', icon: Gauge, label: 'Control Panel' },
  { to: '/settings', icon: Settings, label: 'Settings' },
];

export function MobileNav() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="md:hidden">
      <div className="flex items-center justify-between h-14 px-4 border-b border-border bg-sidebar">
        <div className="flex items-center gap-2">
          <Truck className="h-5 w-5 text-primary" />
          <span className="font-semibold text-sm tracking-tight">FleetOps</span>
        </div>
        <button onClick={() => setOpen(!open)} className="text-muted-foreground">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <nav className="border-b border-border bg-sidebar p-3 flex flex-col gap-0.5">
          {navItems.map(item => {
            const isActive = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium transition-colors',
                  isActive ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>
      )}
    </div>
  );
}
