import { AppSidebar } from '@/components/AppSidebar';
import { MobileNav } from '@/components/MobileNav';
import { ProfileMenu } from '@/components/profile/ProfileMenu';
import { OnboardingModal } from '@/components/auth/OnboardingModal';

export function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen w-full bg-background">
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between gap-2 border-b border-border/40 px-4 md:px-6 lg:px-8 h-12">
          <div className="flex-1"><MobileNav /></div>
          <ProfileMenu />
        </div>
        <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-auto">
          {children}
        </main>
      </div>
      <OnboardingModal />
    </div>
  );
}
