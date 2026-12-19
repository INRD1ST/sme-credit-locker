import { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { BRAND_BYLINE, BRAND_URL } from './data/catalog';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ToastStack } from './components/ToastStack';
import { SettingsModal } from './components/SettingsModal';
import { ExportModal } from './components/ExportModal';
import { RoleLoginScreen } from './components/RoleLoginScreen';
import { OverviewPage } from './pages/OverviewPage';
import { LockerPage } from './pages/LockerPage';
import { CollateralPage } from './pages/CollateralPage';
import { StockDPPage } from './pages/StockDPPage';
import { ReconcilerPage } from './pages/ReconcilerPage';
import { CreditAnalyzerPage } from './pages/CreditAnalyzerPage';
import { ConsentManagerPage } from './pages/ConsentManagerPage';
import { CompliancePage } from './pages/CompliancePage';
import { InsurancePage } from './pages/InsurancePage';
import { ContactDeskPage } from './pages/ContactDeskPage';
import { CaWorkbenchPage } from './pages/CaWorkbenchPage';
import { BrePackPage } from './pages/BrePackPage';
import { LenderDataRoomPage } from './pages/LenderDataRoomPage';
import { LenderMemoPage } from './pages/LenderMemoPage';
import { VerifierQueuePage } from './pages/VerifierQueuePage';

function PageRenderer() {
  const { role, page } = useApp();

  if (role === 'ca') return <CaWorkbenchPage />;
  if (role === 'verifier') return <VerifierQueuePage />;
  if (role === 'lender') {
    if (page === 'lender-data-room') return <LenderDataRoomPage />;
    if (page === 'lender-memo') return <LenderMemoPage />;
    return <BrePackPage />;
  }

  switch (page) {
    case 'locker':
      return <LockerPage />;
    case 'collateral':
      return <CollateralPage />;
    case 'stock-dp':
      return <StockDPPage />;
    case 'reconciler':
      return <ReconcilerPage />;
    case 'credit':
      return <CreditAnalyzerPage />;
    case 'consents':
      return <ConsentManagerPage />;
    case 'compliance':
      return <CompliancePage />;
    case 'insurance':
      return <InsurancePage />;
    case 'contact-desk':
      return <ContactDeskPage />;
    case 'overview':
    default:
      return <OverviewPage />;
  }
}

function AppShell() {
  const { page, role, state, roleLoginSession } = useApp();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [page, role, state.activeProfileId]);

  if (state.roleLoginLocked && !roleLoginSession) {
    return <RoleLoginScreen />;
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA]">
      <Sidebar />
      <div className="flex min-h-screen min-w-0 flex-col lg:pl-[272px]">
        <TopBar />
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <PageRenderer />
        </main>
        <footer className="mx-auto flex w-full max-w-[1500px] flex-col gap-1.5 px-4 pb-6 pt-2 text-[10.5px] font-medium text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>SME Credit Locker · Business Credit Vault, Offline Collateral, Stock &amp; DP, AA Reconciler, Consent Data Room &amp; CA Copilot</span>
          <span>
            Sandbox demo · EntityLocker, GSTN, AA, registry stamps and payments are simulated ·{' '}
            <a href={BRAND_URL} target="_blank" rel="noreferrer" className="font-semibold text-slate-500 hover:text-navy-800 hover:underline">
              {BRAND_BYLINE}
            </a>
          </span>
        </footer>
      </div>
      <SettingsModal />
      <ExportModal />
      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
