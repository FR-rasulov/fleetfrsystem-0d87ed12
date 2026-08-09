import { BrandLogo } from '@/components/brand/BrandLogo';
import { AppSidebar } from '@/components/AppSidebar';
import { MobileNav } from '@/components/MobileNav';
import { ProfileMenu } from '@/components/profile/ProfileMenu';
import { OnboardingModal } from '@/components/auth/OnboardingModal';
import { NotificationBell } from '@/components/NotificationBell';
import { useBranding } from '@/store/BrandingContext';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { branding } = useBranding();
  return (
    <div className="flex min-h-screen w-full bg-background">
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border/40 bg-background px-3 md:px-6 lg:px-8 h-12 md:h-14">
          <div className="flex items-center gap-2 md:hidden">
            <MobileNav />
            <BrandLogo className="h-5 w-5 object-contain shrink-0" iconClassName="h-5 w-5 text-primary shrink-0" interactive />
            <span className="font-semibold text-sm tracking-tight">{branding.name}</span>
          </div>
          <div className="hidden md:block flex-1" />
          <div className="flex items-center gap-2">
            <NotificationBell />
            <ProfileMenu />
          </div>
        </header>
        <main className="flex-1 p-3 sm:p-4 md:p-6 lg:p-8 overflow-auto">
          {children}
        </main>
      </div>
      <OnboardingModal />
    </div>
  );
}
