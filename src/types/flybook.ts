export type AppPageKey =
  | 'bills'
  | 'coins'
  | 'notes'
  | 'denomination'
  | 'flyncnd'
  | 'abou10k'
  | 'dayopen'
  | 'members'
  | 'reports'
  | 'backup'
  | 'users';

export type PermAction = 'view' | 'edit' | 'delete';

export type PagePermission = {
  view: boolean;
  edit: boolean;
  delete: boolean;
};

export type PermissionMap = Record<AppPageKey, PagePermission>;

export const APP_PAGES: { key: AppPageKey; label: string; description: string }[] = [
  { key: 'bills', label: 'Daily Bills', description: 'Debit/credit bills, ticks & amount formula' },
  { key: 'coins', label: 'Daily Coins', description: 'Member coin payments & balances' },
  { key: 'notes', label: 'Notes & Remainder', description: 'Free-form notes and running balances' },
  { key: 'denomination', label: 'Denomination', description: 'AED notes & coins tally' },
  { key: 'flyncnd', label: 'FLYNCND', description: 'NCND / AWB dispatch entries' },
  { key: 'abou10k', label: 'ABOVE 10K', description: 'High-value PV entries & JPEG export' },
  { key: 'dayopen', label: 'Day Open / Close', description: 'Working date control & locks' },
  { key: 'members', label: 'Members', description: 'Member directory & contacts' },
  { key: 'reports', label: 'Reports Hub', description: 'PDF, Excel & JPEG report center' },
  { key: 'backup', label: 'Backup & Sync', description: 'JSON/SQL import, export & mirror' },
  { key: 'users', label: 'Users & Branches', description: 'Staff RBAC & branch administration' },
];

export type RoutePath =
  | 'dashboard'
  | 'bills'
  | 'coins'
  | 'notes'
  | 'denomination'
  | 'flyncnd'
  | 'abou10k'
  | 'day-open'
  | 'members'
  | 'branches'
  | 'users'
  | 'reports'
  | 'backup'
  | 'install-app';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  isAdmin: boolean;
  isActive: boolean;
  permissions: Partial<PermissionMap>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SecuritySettings {
  dayControlSalt?: string;
  dayControlHash?: string;
  dualMirrorEnabled: boolean;
  dualMirrorLabel: string;
  lastBackupAt?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface BranchRecord {
  id: string;
  name: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberRecord {
  id: string;
  name: string;
  phone: string;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DayStatusRecord {
  id: string; // YYYY-MM-DD
  date: string;
  status: 'open' | 'closed';
  openedBy: string;
  openedByName: string;
  openedAt?: unknown;
  closedBy?: string;
  closedByName?: string;
  closedAt?: unknown;
  notes?: string;
  updatedAt?: unknown;
}

export interface DayCourierRecord {
  date: string;
  invoiceAmount: number;
  ncndCourierCharge: number;
  courierCharge: number;
  shortExcess: number;
  invCashRcvd: number;
  notes?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface TransactionRecord {
  id: string;
  billName: string;
  memberName: string;
  branch: string;
  amount: number;
  invoiceAmount?: number;
  courierCharge?: number;
  transactionType: 'debit' | 'credit';
  transactionDate: string;
  transactionTime: string;
  notes: string;
  isDeleted: boolean;
  isTicked: boolean;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberCoinRecord {
  id: string;
  memberName: string;
  branch: string;
  coins: number;
  todayPayment?: number;
  oldPayment?: number;
  totalPayment?: number;
  coinBalance?: number;
  coinDate: string;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyNoteRecord {
  id: string;
  noteDate: string;
  title: string;
  content: string;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyRemainderRecord {
  id: string;
  remainderDate: string;
  memberName: string;
  coins: number;
  notes: string;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  runningBalance?: number;
}

export interface DailyDenominationRecord {
  id: string;
  denomDate: string;
  title?: string;
  n1000?: number;
  n2000?: number;
  n500: number;
  n200: number;
  n100: number;
  n50: number;
  n20: number;
  n10: number;
  n5: number;
  n2?: number;
  n1?: number;
  c1?: number;
  c050?: number;
  c025?: number;
  c010?: number;
  c005?: number;
  coinsLoose: number;
  totalAmount: number;
  notes: string;
  updatedBy: string;
  updatedByName: string;
  updatedAt?: unknown;
}

export interface FlyncndRecord {
  id: string;
  entryDate: string;
  awbRef: string;
  partyName: string;
  branch: string;
  amount: number;
  courierCharge: number;
  status: 'pending' | 'cleared' | 'settled';
  notes: string;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Abou10kRecord {
  id: string;
  entryDate: string;
  memberName?: string;
  pvNo?: string;
  customerName?: string;
  partyName: string;
  branch: string;
  amount: number;
  paymentMode: string;
  notes: string;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DualMirrorSnapshot {
  id: string;
  label: string;
  recordCount: number;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
}

export function createFullPermissions(): PermissionMap {
  const map = {} as PermissionMap;
  for (const p of APP_PAGES) {
    map[p.key] = { view: true, edit: true, delete: true };
  }
  return map;
}

export function createDefaultStaffPermissions(): PermissionMap {
  const map = {} as PermissionMap;
  for (const p of APP_PAGES) {
    const isAdminPage = p.key === 'users' || p.key === 'backup';
    map[p.key] = {
      view: !isAdminPage,
      edit: !isAdminPage && p.key !== 'dayopen',
      delete: false,
    };
  }
  return map;
}

export function formatMoney(n: number): string {
  const val = Number.isFinite(n) ? n : 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

export function todayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nowTimeStr(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 5);
}

export function getFiscalYearLabel(dateStr?: string | null): string {
  const d = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  const yr = d.getFullYear();
  const mo = d.getMonth() + 1;
  const startYr = mo >= 4 ? yr : yr - 1;
  const endYr = String((startYr + 1) % 100).padStart(2, '0');
  return `FY ${startYr}-${endYr}`;
}
