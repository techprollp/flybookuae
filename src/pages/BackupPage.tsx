import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  DatabaseBackup,
  Download,
  FileUp,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import { db, handleFirestoreError, makeDocId, OperationType } from '../lib/firebase';
import {
  importParsedSqlToFirestore,
  type SqlImportProgress,
} from '../lib/sqlFirestoreImporter';
import {
  ATTACHED_SQL_BACKUP_URL,
  type ParsedFlybookSql,
  parseFlybookSql,
} from '../lib/sqlImport';
import { type DualMirrorSnapshot, type SecuritySettings, todayDateStr } from '../types/flybook';

export const BackupPage: React.FC = () => {
  const { firebaseUser, profile, isAdmin, can } = useAuth();
  const { refreshDayData } = useDay();

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dualEnabled, setDualEnabled] = useState(false);
  const [dualLabel, setDualLabel] = useState('Secondary Mirror Standby');
  const [snapshots, setSnapshots] = useState<DualMirrorSnapshot[]>([]);

  const [sqlPreview, setSqlPreview] = useState<{
    sourceName: string;
    parsed: ParsedFlybookSql;
  } | null>(null);
  const [sqlProgress, setSqlProgress] = useState<SqlImportProgress | null>(null);

  const loadBackupMeta = useCallback(async () => {
    if (!can('backup', 'view')) return;
    try {
      const snapSnap = await getDocs(
        query(collection(db, 'dualMirror'), orderBy('createdAt', 'desc'), limit(20)),
      );
      setSnapshots(
        snapSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DualMirrorSnapshot, 'id'>) })),
      );
      if (isAdmin) {
        const secSnap = await getDoc(doc(db, 'settings', 'security'));
        if (secSnap.exists()) {
          const sec = secSnap.data() as SecuritySettings;
          setDualEnabled(Boolean(sec.dualMirrorEnabled));
          setDualLabel(sec.dualMirrorLabel || 'Secondary Mirror Standby');
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'dualMirror');
    }
  }, [can, isAdmin]);

  useEffect(() => {
    void loadBackupMeta();
  }, [loadBackupMeta]);

  const exportFullJSON = async () => {
    if (!firebaseUser || !profile || !can('backup', 'view')) return;
    setBusy(true);
    setFeedback(null);
    try {
      const colNames = [
        'branches',
        'members',
        'dayStatuses',
        'dayCouriers',
        'transactions',
        'memberCoins',
        'dailyNotes',
        'dailyRemainders',
        'dailyDenominations',
        'flyncndEntries',
        'abou10kEntries',
      ];
      const snaps = await Promise.all(
        colNames.map((c) => getDocs(query(collection(db, c), limit(2500)))),
      );
      const dump: Record<string, unknown[]> = {};
      let totalRecords = 0;
      colNames.forEach((c, idx) => {
        dump[c] = snaps[idx].docs.map((d) => ({ _id: d.id, ...d.data() }));
        totalRecords += snaps[idx].size;
      });

      const payload = {
        app: 'FlyBook',
        exportedAt: new Date().toISOString(),
        exportedBy: profile.email,
        totalRecords,
        collections: dump,
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `flybook-backup-${todayDateStr()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      if (can('backup', 'edit')) {
        await setDoc(doc(db, 'dualMirror', makeDocId('snap')), {
          label: `JSON Export (${todayDateStr()})`,
          recordCount: totalRecords,
          createdBy: firebaseUser.uid,
          createdByName: profile.displayName,
          createdAt: serverTimestamp(),
        });
        await loadBackupMeta();
      }
      setFeedback({ type: 'ok', text: `Exported ${totalRecords} records to JSON backup.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'backup_export');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDualMirror = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      await setDoc(
        doc(db, 'settings', 'security'),
        {
          dualMirrorEnabled: dualEnabled,
          dualMirrorLabel: dualLabel.trim().slice(0, 100) || 'Secondary Mirror',
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setFeedback({ type: 'ok', text: 'Dual-mirror configuration updated.' });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'settings/security');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser || !profile || !can('backup', 'edit')) return;
    setBusy(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { collections?: Record<string, Array<{ _id: string; [k: string]: unknown }>> };
      if (!parsed?.collections) {
        setFeedback({ type: 'err', text: 'Invalid FlyBook JSON backup format.' });
        setBusy(false);
        return;
      }

      let restored = 0;
      const batch = writeBatch(db);
      for (const colName of ['branches', 'members'] as const) {
        const list = parsed.collections[colName] || [];
        for (const item of list.slice(0, 200)) {
          const id = typeof item._id === 'string' && /^[a-zA-Z0-9_\-]+$/.test(item._id)
            ? item._id
            : makeDocId(colName.slice(0, 3));
          const { _id: _, createdAt: _c, updatedAt: _u, ...rest } = item;
          batch.set(doc(db, colName, id), {
            ...rest,
            createdBy: firebaseUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          restored += 1;
        }
      }
      if (restored > 0) {
        await batch.commit();
        await refreshDayData();
      }
      setFeedback({
        type: 'ok',
        text: `Restored ${restored} master records (branches & members) from backup.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to parse backup JSON file.',
      });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const loadAttachedSqlPreview = async (): Promise<ParsedFlybookSql | null> => {
    setBusy(true);
    setFeedback(null);
    try {
      const resp = await fetch(ATTACHED_SQL_BACKUP_URL);
      if (!resp.ok) {
        throw new Error(`Unable to load attached SQL backup (${resp.status}).`);
      }
      const sqlText = await resp.text();
      const parsed = parseFlybookSql(sqlText);
      setSqlPreview({
        sourceName: 'flybook_backup_2026-12-11_025024.sql',
        parsed,
      });
      return parsed;
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load attached SQL backup.',
      });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSqlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isAdmin) return;
    setBusy(true);
    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = parseFlybookSql(text);
      if (parsed.counts.totalOperational === 0) {
        setFeedback({ type: 'err', text: 'No FlyBook operational rows were found in that SQL file.' });
      } else {
        setSqlPreview({ sourceName: file.name, parsed });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to parse SQL file.',
      });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const executeSqlImport = async (parsedInput?: ParsedFlybookSql | null) => {
    if (!firebaseUser || !profile || !isAdmin) return;
    const targetParsed = parsedInput || sqlPreview?.parsed || (await loadAttachedSqlPreview());
    if (!targetParsed) return;

    setBusy(true);
    setFeedback(null);
    setSqlProgress({
      stage: 'Preparing SQL import...',
      committed: 0,
      total: targetParsed.counts.totalOperational,
    });
    try {
      const result = await importParsedSqlToFirestore(
        targetParsed,
        { uid: firebaseUser.uid, displayName: profile.displayName },
        (prog) => setSqlProgress(prog),
      );
      await Promise.all([refreshDayData(), loadBackupMeta()]);
      setFeedback({
        type: 'ok',
        text:
          result.imported > 0
            ? `Imported ${result.imported.toLocaleString('en-US')} records into FlyBook (${result.skipped} existing skipped).`
            : `All ${result.totalInSql.toLocaleString('en-US')} records from this SQL backup are already present.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'SQL import failed. Check permissions or try again.',
      });
    } finally {
      setBusy(false);
      setSqlProgress(null);
    }
  };

  const pct =
    sqlProgress && sqlProgress.total > 0
      ? Math.min(100, Math.round((sqlProgress.committed / sqlProgress.total) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Backup &amp; Dual-Mirror Tools
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Download complete JSON database snapshots, import MySQL backups, and manage dual-mirror preferences.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void exportFullJSON()}
              className="btn-primary-grad min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
            >
              <Download className="w-4 h-4" /> Export Full JSON Backup
            </button>
            {can('backup', 'edit') && (
              <label className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" /> Restore Master JSON
                <input
                  type="file"
                  accept="application/json"
                  onChange={(e) => void handleRestoreFile(e)}
                  className="sr-only"
                />
              </label>
            )}
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-4 p-3 rounded-xl border text-xs ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* SQL Database Import Section */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  SQL Backup Importer
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Import your attached SQL backup (`flybook_backup_2026-12-11_025024.sql`) or upload another `.sql` dump. Existing records are safely preserved.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void loadAttachedSqlPreview()}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2 disabled:opacity-60"
              >
                <DatabaseBackup className="w-4 h-4 text-blue-600" /> Preview Attached SQL
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executeSqlImport()}
                className="min-h-[44px] px-4 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 inline-flex items-center gap-2 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {sqlPreview ? `Import ${sqlPreview.parsed.counts.totalOperational.toLocaleString('en-US')} Records` : 'Import Attached SQL Backup'}
              </button>
              <label className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer">
                <FileUp className="w-4 h-4" /> Upload .sql
                <input
                  type="file"
                  accept=".sql,.txt,text/plain,application/sql"
                  onChange={(e) => void handleUploadSqlFile(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {sqlProgress && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs text-slate-700">
                <span className="font-medium">{sqlProgress.stage}</span>
                <span className="font-mono font-semibold tabular-nums">{pct}%</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          {sqlPreview && (
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  Parsed File: <span className="font-mono">{sqlPreview.sourceName}</span>
                </span>
                <span className="font-mono font-bold text-blue-700">
                  Total Operational Rows: {sqlPreview.parsed.counts.totalOperational.toLocaleString('en-US')}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
                {[
                  ['Daily Bills', sqlPreview.parsed.counts.transactions],
                  ['Daily Coins', sqlPreview.parsed.counts.member_coins],
                  ['Daily Notes', sqlPreview.parsed.counts.daily_notes],
                  ['Denom Sheets', sqlPreview.parsed.counts.daily_denomination],
                  ['Members', sqlPreview.parsed.counts.members],
                  ['Branches', sqlPreview.parsed.counts.branches],
                  ['Day Statuses', sqlPreview.parsed.counts.day_status],
                  ['Amount Calc', sqlPreview.parsed.counts.day_courier],
                  ['FLYNCND', sqlPreview.parsed.counts.flyncnd_entries],
                  ['ABOVE 10K', sqlPreview.parsed.counts.abou10k_entries],
                ].map(([label, count]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between"
                  >
                    <span className="text-slate-600">{label}</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {Number(count).toLocaleString('en-US')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dual-Database Mirror Config */}
      {isAdmin && (
        <form
          onSubmit={(e) => void handleToggleDualMirror(e)}
          className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <DatabaseBackup className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Secondary Mirror Configuration
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={dualEnabled}
                onChange={(e) => setDualEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600"
              />
              <span>Enable secondary snapshot audit tracking</span>
            </label>
            <input
              type="text"
              value={dualLabel}
              onChange={(e) => setDualLabel(e.target.value)}
              placeholder="Mirror label..."
              className="h-11 px-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            Save Mirror Settings
          </button>
        </form>
      )}

      {/* Snapshot History */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            Backup &amp; Mirror Log
          </h2>
          <button
            type="button"
            onClick={() => void loadBackupMeta()}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        {snapshots.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No backups recorded yet. Import your attached SQL backup or export a JSON snapshot above.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {snapshots.map((s) => (
              <div key={s.id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900">{s.label}</div>
                    <div className="text-xs text-slate-500">By {s.createdByName}</div>
                  </div>
                </div>
                <div className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  {s.recordCount.toLocaleString('en-US')} records
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
