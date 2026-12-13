import { Outlet } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useChurch } from '../../contexts/ChurchContext';
import { Header } from './Header';
import Navigation from './Navigation';
import { Logo } from './Logo';
import { Footer } from './Footer';
import { OfflineIndicator } from './OfflineIndicator';
import { BackToTop } from './BackToTop';
import { PWAInstallBanner } from './PWAInstallBanner';
import { PushOptInPrompt } from './PushOptInPrompt';
import { UpdateBanner } from './UpdateBanner';
import { ActionReminderRunner } from './ActionReminderRunner';
import BugReportButton from './BugReportButton';
import { MobileBottomNav } from './MobileBottomNav';
import { SMSStatusBanner } from '../sms/SMSStatusBanner';
import { ImpersonationBanner } from './ImpersonationBanner';
import { DefaultPasswordBanner } from './DefaultPasswordBanner';

export default function Layout() {
  const { user } = useAuth();
  const { church } = useChurch();

  if (!user) return null;

  return (
    <div className="min-h-screen bg-laine">
      {/* Desktop sidebar — fixed, desktop only */}
      <aside className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-64 bg-white border-r border-filet z-20">
        <div className="p-6 flex-shrink-0 flex flex-col items-center gap-2">
          <Logo className="h-16 w-auto" />
          <span className="text-sm font-semibold text-[#0E4D3F] text-center">
            {church?.shortName || church?.name || 'Bergerie'}
          </span>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-6">
          <Navigation />
        </div>
      </aside>

      {/* Main content — offset on desktop for sidebar */}
      <div className="lg:ml-64 flex flex-col min-h-screen">
        <ImpersonationBanner />
        <Header />
        <SMSStatusBanner />
        <DefaultPasswordBanner />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8">
          <Outlet />
        </main>
        <Footer className="hidden lg:block" />
      </div>

      {/* Mobile bottom navigation (renders outside sidebar, fixed to viewport) */}
      <MobileBottomNav />

      {/* Utility overlays */}
      <OfflineIndicator />
      <BackToTop />
      <PWAInstallBanner placement="app" />
      <PushOptInPrompt />
      <UpdateBanner />
      <ActionReminderRunner />
      <BugReportButton />

    </div>
  );
}
