import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  CalendarCheck,
  Coins,
  DatabaseBackup,
  FileBarChart2,
  GitBranch,
  Home,
  LogOut,
  Menu,
  ShieldCheck,
  Smartphone,
  StickyNote,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { type AppPageKey, type RoutePath } from '../types/flybook';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  path: RoutePath;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  perm?: AppPageKey;
  adminArea?: boolean;
  group: 'main' | 'ops' | 'admin';
}

export const NAV_ITEMS: NavItem[] = [
  { path: 'dashboard', label: 'Dashboard', icon: Home, group: 'main' },
  { path: 'day-open', label: 'Day Open', icon: CalendarCheck, perm: 'dayopen', group: 'main' },
  { path: 'bills', label: 'Daily Bills', icon: BookOpen, perm: 'bills', group: 'ops' },
  { path: 'coins', label: 'Daily Coins', icon: Coins, perm: 'coins', group: 'ops' },
  { path: 'notes', label: 'Notes & Remainder', icon: StickyNote, perm: 'notes', group: 'ops' },
  { path: 'denomination', label: 'Denomination', icon: Wallet, perm: 'denomination', group: 'ops' },
  { path: 'flyncnd', label: 'FLYNCND', icon: ArrowLeftRight, perm: 'flyncnd', group: 'ops' },
  { path: 'abou10k', label: 'ABOVE 10K', icon: Award, perm: 'abou10k', group: 'ops' },
  { path: 'reports', label: 'Reports Hub', icon: FileBarChart2, perm: 'reports', group: 'ops' },
  { path: 'members', label: 'Members', icon: Users, perm: 'members', group: 'admin' },
  { path: 'branches', label: 'Branches', icon: GitBranch, perm: 'users', adminArea: true, group: 'admin' },
  { path: 'users', label: 'Users & Perms', icon: ShieldCheck, perm: 'users', adminArea: true, group: 'admin' },
  { path: 'backup', label: 'Backup & Sync', icon: DatabaseBackup, perm: 'backup', group: 'admin' },
  { path: 'install-app', label: 'Install App', icon: Smartphone, group: 'admin' },
];

interface LayoutProps {
  currentRoute: RoutePath;
  onNavigate: (route: RoutePath) => void;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  currentRoute,
  onNavigate,
  children,
}) => {
  const { profile, isAdmin, can, logout } = useAuth();
  const { openDate, selectedDate, setSelectedDate, dayStatuses } = useDay();
  const isOnline = useOnlineStatus();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (menuOpen) {
      document.body.classList.add('menu-open');
    } else {
      document.body.classList.remove('menu-open');
    }
    return () => document.body.classList.remove('menu-open');
  }, [menuOpen]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [menuOpen]);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (!item.perm) return true;
    return can(item.perm, 'view');
  });

  const currentTitle =
    NAV_ITEMS.find((i) => i.path === currentRoute)?.label ?? 'FlyBook';

  const handleSelectRoute = (path: RoutePath) => {
    onNavigate(path);
    setMenuOpen(false);
  };

  const renderNavGroup = (group: NavItem['group'], heading: string) => {
    const items = visibleNav.filter((i) => i.group === group);
    if (items.length === 0) return null;
    return (
      <div className="mb-4">
        <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400">
          {heading}
        </div>
        <div className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const active = currentRoute === item.path;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => handleSelectRoute(item.path)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white/95 backdrop-blur-md border-r border-slate-200">
      <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between">
        <button
          type="button"
          onClick={() => handleSelectRoute('dashboard')}
          className="flex items-center gap-2.5 text-left"
        >
          <img
            src="/icon.svg"
            alt="FlyBook"
            className="w-8 h-8 rounded-lg shrink-0"
          />
          <div className="min-w-0">
            <div className="font-display font-bold text-base text-slate-900 leading-tight">
              FlyBook
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {openDate ? `Open: ${openDate}` : 'No open day'}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMenuOpen(false)}
          className="md:hidden min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Working Date Selector */}
      <div className="px-3 py-3 border-b border-slate-100 bg-slate-50/70">
        <label
          htmlFor="sidebar-working-date"
          className="block text-[11px] font-medium text-slate-500 mb-1"
        >
          Active View Date
        </label>
        <select
          id="sidebar-working-date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {!dayStatuses.some((d) => d.date === selectedDate) && (
            <option value={selectedDate}>{selectedDate} (Unopened)</option>
          )}
          {dayStatuses.map((d) => (
            <option key={d.date} value={d.date}>
              {d.date} · {d.status === 'open' ? 'OPEN' : 'Closed'}
            </option>
          ))}
        </select>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3">
        {renderNavGroup('main', 'Overview')}
        {renderNavGroup('ops', 'Daily Operations')}
        {renderNavGroup('admin', 'Administration')}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2 pb-safe">
        <PWAInstallButton variant="sidebar" />
        <div className="px-2 py-1.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">
              {profile?.displayName || 'User'}
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              {isAdmin ? 'Administrator' : 'Staff Operator'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign out"
            aria-label="Sign out"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f4f6fb] flex flex-col md:flex-row">
      {/* Desktop Fixed Sidebar (>= 768px) */}
      <aside className="hidden md:block md:w-[256px] md:shrink-0 md:sticky md:top-0 md:h-screen z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer (< 768px) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative w-[276px] max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Sticky Mobile Header (52px height, under 15% mobile cap) */}
        <header className="md:hidden sticky top-0 z-20 h-[52px] pt-safe bg-white/90 backdrop-blur-md border-b border-slate-200 px-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
            className="min-w-[44px] min-h-[44px] -ml-1 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-sm text-slate-900 truncate">
            {currentTitle}
          </span>
          <button
            type="button"
            onClick={() => handleSelectRoute('day-open')}
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-mono font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            {openDate ? openDate.slice(5) : 'Closed'}
          </button>
        </header>

        {/* Desktop Context Strip */}
        <div className="hidden md:flex items-center justify-between gap-6 px-6 lg:px-8 h-14 bg-white/80 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-20">
          <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
            <span className="font-display font-semibold text-slate-900 whitespace-nowrap">
              {currentTitle}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs whitespace-nowrap">
              Viewing {selectedDate}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                openDate === selectedDate ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {openDate === selectedDate
                ? 'Open for posting'
                : openDate
                  ? `Read-only (Open day: ${openDate})`
                  : 'Read-only (No open day)'}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectRoute('day-open')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap"
            >
              Manage Day Open
            </button>
          </div>
        </div>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-10">
          {children}
        </main>
      </div>

      {/* Real Offline Indicator */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Offline Mode — Cached app shell active</span>
        </div>
      )}
    </div>
  );
};
