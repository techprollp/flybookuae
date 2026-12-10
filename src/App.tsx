import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DayProvider } from './context/DayContext';
import { Abou10kPage } from './pages/Abou10kPage';
import { BackupPage } from './pages/BackupPage';
import { BillsPage } from './pages/BillsPage';
import { BranchesPage } from './pages/BranchesPage';
import { CoinsPage } from './pages/CoinsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DayOpenPage } from './pages/DayOpenPage';
import { DenominationPage } from './pages/DenominationPage';
import { FlyncndPage } from './pages/FlyncndPage';
import { InstallAppPage } from './pages/InstallAppPage';
import { LoginPage } from './pages/LoginPage';
import { MembersPage } from './pages/MembersPage';
import { NotesPage } from './pages/NotesPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { type AppPageKey, type RoutePath } from './types/flybook';

const VALID_ROUTES: RoutePath[] = [
  'dashboard',
  'bills',
  'coins',
  'notes',
  'denomination',
  'flyncnd',
  'abou10k',
  'day-open',
  'members',
  'branches',
  'users',
  'reports',
  'backup',
  'install-app',
];

const ROUTE_PERM: Partial<Record<RoutePath, AppPageKey>> = {
  bills: 'bills',
  coins: 'coins',
  notes: 'notes',
  denomination: 'denomination',
  flyncnd: 'flyncnd',
  abou10k: 'abou10k',
  'day-open': 'dayopen',
  members: 'members',
  branches: 'users',
  users: 'users',
  reports: 'reports',
  backup: 'backup',
};

function parseRouteFromPathname(pathname: string): RoutePath {
  const clean = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!clean || clean === 'dashboard') return 'dashboard';
  if (VALID_ROUTES.includes(clean as RoutePath)) {
    return clean as RoutePath;
  }
  return 'dashboard';
}

const FlyBookShell: React.FC = () => {
  const { authReady, firebaseUser, isActiveStaff, can } = useAuth();
  const [route, setRoute] = useState<RoutePath>(() =>
    parseRouteFromPathname(window.location.pathname),
  );

  useEffect(() => {
    const onPop = () => setRoute(parseRouteFromPathname(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((next: RoutePath) => {
    const targetUrl = next === 'dashboard' ? '/' : `/${next}`;
    if (window.location.pathname !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <img src="/icon.svg" alt="FlyBook" className="w-12 h-12 rounded-2xl mx-auto animate-pulse" />
          <div className="text-sm font-medium text-slate-600">Loading FlyBook workspace...</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !isActiveStaff) {
    return <LoginPage />;
  }

  const requiredPerm = ROUTE_PERM[route];
  const allowed = !requiredPerm || can(requiredPerm, 'view');

  const renderPage = () => {
    if (!allowed) {
      return (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto mt-8">
          <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-slate-900">Access Restricted</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Your operator profile does not currently have view permission for this module.
          </p>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold"
          >
            Back to Dashboard
          </button>
        </div>
      );
    }

    switch (route) {
      case 'dashboard':
        return <DashboardPage onNavigate={navigate} />;
      case 'bills':
        return <BillsPage />;
      case 'coins':
        return <CoinsPage />;
      case 'notes':
        return <NotesPage />;
      case 'denomination':
        return <DenominationPage />;
      case 'flyncnd':
        return <FlyncndPage />;
      case 'abou10k':
        return <Abou10kPage />;
      case 'day-open':
        return <DayOpenPage />;
      case 'members':
        return <MembersPage />;
      case 'branches':
        return <BranchesPage />;
      case 'users':
        return <UsersPage onNavigate={navigate} />;
      case 'reports':
        return <ReportsPage />;
      case 'backup':
        return <BackupPage />;
      case 'install-app':
        return <InstallAppPage />;
      default:
        return <DashboardPage onNavigate={navigate} />;
    }
  };

  return (
    <Layout currentRoute={route} onNavigate={navigate}>
      {renderPage()}
    </Layout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <DayProvider>
          <FlyBookShell />
        </DayProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
