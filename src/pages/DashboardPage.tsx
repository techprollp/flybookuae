import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  BookOpen,
  CalendarCheck,
  ChevronRight,
  Coins,
  DatabaseBackup,
  FileBarChart2,
  GitBranch,
  ShieldCheck,
  Smartphone,
  StickyNote,
  Users,
  Wallet,
} from 'lucide-react';
import { collection, getCountFromServer, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import { db } from '../lib/firebase';
import { type AppPageKey, getFiscalYearLabel, type RoutePath } from '../types/flybook';

interface DashTile {
  path: RoutePath;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  perm?: AppPageKey;
}

const OPERATIONS_TILES: DashTile[] = [
  { path: 'bills', title: 'Daily Bills', subtitle: 'Debit/credit bills & ticks', icon: BookOpen, perm: 'bills' },
  { path: 'coins', title: 'Daily Coins', subtitle: 'Member coin movements', icon: Coins, perm: 'coins' },
  { path: 'notes', title: 'Notes & Remainder', subtitle: 'Notes & member balances', icon: StickyNote, perm: 'notes' },
  { path: 'denomination', title: 'Denomination', subtitle: 'Cash notes & coins tally', icon: Wallet, perm: 'denomination' },
  { path: 'flyncnd', title: 'FLYNCND', subtitle: 'NCND / AWB entries', icon: ArrowLeftRight, perm: 'flyncnd' },
  { path: 'abou10k', title: 'ABOVE 10K', subtitle: 'High-value & JPEG export', icon: Award, perm: 'abou10k' },
];

const ACCOUNTS_TILES: DashTile[] = [
  { path: 'day-open', title: 'Day Open', subtitle: 'Open / close working date', icon: CalendarCheck, perm: 'dayopen' },
  { path: 'reports', title: 'Reports Hub', subtitle: 'PDF, Excel & JPEG downloads', icon: FileBarChart2, perm: 'reports' },
  { path: 'members', title: 'Members', subtitle: 'Directory & contacts', icon: Users, perm: 'members' },
  { path: 'branches', title: 'Branches', subtitle: 'Active branch directory', icon: GitBranch, perm: 'users' },
  { path: 'users', title: 'Users & Perms', subtitle: 'RBAC permission matrix', icon: ShieldCheck, perm: 'users' },
  { path: 'backup', title: 'Backup & Sync', subtitle: 'Export, restore & mirror', icon: DatabaseBackup, perm: 'backup' },
  { path: 'install-app', title: 'Install App', subtitle: 'PWA desktop & mobile', icon: Smartphone },
];

export const DashboardPage: React.FC<{ onNavigate: (r: RoutePath) => void }> = ({
  onNavigate,
}) => {
  const { profile, isAdmin, can } = useAuth();
  const { openDate, selectedDate, dayStatuses, loadingDayData } = useDay();
  const [clock, setClock] = useState(() => new Date());
  const [pressedTile, setPressedTile] = useState<string | null>(null);
  const [counts, setCounts] = useState({
    bills: 0,
    coins: 0,
    notes: 0,
    remainder: 0,
  });

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const targetDate = openDate || selectedDate;
    if (!targetDate) return;
    let active = true;

    async function fetchCounts() {
      try {
        const promises = [
          can('bills', 'view')
            ? getCountFromServer(
                query(
                  collection(db, 'transactions'),
                  where('transactionDate', '==', targetDate),
                  where('isDeleted', '==', false),
                ),
              ).then((r) => r.data().count)
            : Promise.resolve(0),
          can('coins', 'view')
            ? getCountFromServer(
                query(
                  collection(db, 'memberCoins'),
                  where('coinDate', '==', targetDate),
                  where('isDeleted', '==', false),
                ),
              ).then((r) => r.data().count)
            : Promise.resolve(0),
          can('notes', 'view')
            ? getCountFromServer(
                query(collection(db, 'dailyNotes'), where('noteDate', '==', targetDate)),
              ).then((r) => r.data().count)
            : Promise.resolve(0),
          can('notes', 'view')
            ? getCountFromServer(
                query(collection(db, 'dailyRemainders'), where('remainderDate', '==', targetDate)),
              ).then((r) => r.data().count)
            : Promise.resolve(0),
        ];

        const [bills, coins, notes, remainder] = await Promise.all(promises);
        if (active) {
          setCounts({ bills, coins, notes, remainder });
        }
      } catch {
        // Non-blocking stats strip
      }
    }

    void fetchCounts();
    return () => {
      active = false;
    };
  }, [openDate, selectedDate, can]);

  const hour = clock.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const targetDate = openDate || selectedDate;

  const renderTileGrid = (title: string, tiles: DashTile[]) => {
    const visible = tiles.filter((t) => !t.perm || can(t.perm, 'view'));
    if (visible.length === 0) return null;

    return (
      <section className="space-y-3">
        <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
          {title}
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
          {visible.map((tile) => {
            const Icon = tile.icon;
            const isPress = pressedTile === tile.path;
            return (
              <button
                key={tile.path}
                type="button"
                onPointerDown={() => setPressedTile(tile.path)}
                onPointerUp={() => setPressedTile(null)}
                onPointerLeave={() => setPressedTile(null)}
                onPointerCancel={() => setPressedTile(null)}
                onClick={() => onNavigate(tile.path)}
                className={`dash-tile rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[116px] sm:min-h-[128px] cursor-pointer ${
                  isPress ? 'is-press' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="tile-icon-box w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center transition-colors shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <ChevronRight className="tile-chevron w-5 h-5 shrink-0 mt-1" />
                </div>
                <div className="mt-3">
                  <div className="font-display font-bold text-sm sm:text-base leading-snug">
                    {tile.title}
                  </div>
                  <div className="tile-muted text-xs text-slate-500 mt-0.5 line-clamp-1">
                    {tile.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Gradient Hero Banner */}
      <section className="hero-gradient rounded-2xl sm:rounded-3xl p-5 sm:p-7 text-white shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs sm:text-sm text-white/80 font-medium">
              {getFiscalYearLabel(targetDate)}
              <span aria-hidden="true" className="mx-2">·</span>
              <span>{openDate ? `Working Date Open: ${openDate}` : 'No Working Date Open'}</span>
            </div>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight" style={{ textWrap: 'balance' }}>
              {greeting}, {profile?.displayName || 'Operator'}
            </h1>
          </div>

          <div className="flex items-center sm:flex-col sm:items-end justify-between gap-2 bg-white/12 rounded-2xl px-4 py-3 backdrop-blur-sm shrink-0">
            <div className="font-mono text-lg sm:text-2xl font-bold tabular-nums">
              {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
            <div className="text-xs text-white/85 font-mono">
              {clock.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
          </div>
        </div>
      </section>

      {isAdmin && !loadingDayData && dayStatuses.length === 0 && (
        <section className="bg-blue-50 border border-blue-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-blue-950">
              SQL Backup Ready to Import (2,128 records)
            </h2>
            <p className="text-xs text-blue-800 mt-0.5">
              Import your attached MySQL backup (`flybook_backup_2026-12-11_025024.sql`) with branches, members, bills, coins, notes, and AED denominations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('backup')}
            className="min-h-[44px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            Open SQL Importer
          </button>
        </section>
      )}

      {/* Open Day Stats Strip (4-column KPI strip) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Daily Bills ({targetDate})</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {counts.bills}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Coins Movements</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {counts.coins}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Day Notes</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {counts.notes}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs font-medium text-slate-500">Remainder Entries</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {counts.remainder}
          </div>
        </div>
      </section>

      {/* Operations & Accounts Tile Grids */}
      {renderTileGrid('Operations', OPERATIONS_TILES)}
      {renderTileGrid('Accounts & Control', ACCOUNTS_TILES)}
    </div>
  );
};
