import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import { db, handleFirestoreError, makeDocId, OperationType } from '../lib/firebase';
import { exportDenomExcel, generateDenomPDF } from '../lib/reports';
import { type DailyDenominationRecord, formatMoney } from '../types/flybook';

const NOTE_DENOMS: { key: keyof AedCounts; value: number; label: string }[] = [
  { key: 'n1000', value: 1000, label: '1,000' },
  { key: 'n500', value: 500, label: '500' },
  { key: 'n200', value: 200, label: '200' },
  { key: 'n100', value: 100, label: '100' },
  { key: 'n50', value: 50, label: '50' },
  { key: 'n20', value: 20, label: '20' },
  { key: 'n10', value: 10, label: '10' },
  { key: 'n5', value: 5, label: '5' },
];

const COIN_DENOMS: { key: keyof AedCounts; value: number; label: string }[] = [
  { key: 'c1', value: 1, label: '1.00 Coin' },
  { key: 'c050', value: 0.5, label: '0.50 Coin' },
  { key: 'c025', value: 0.25, label: '0.25 Coin' },
  { key: 'c010', value: 0.1, label: '0.10 Coin' },
  { key: 'c005', value: 0.05, label: '0.05 Coin' },
];

type AedCounts = {
  n1000: number;
  n500: number;
  n200: number;
  n100: number;
  n50: number;
  n20: number;
  n10: number;
  n5: number;
  c1: number;
  c050: number;
  c025: number;
  c010: number;
  c005: number;
};

const EMPTY_COUNTS: AedCounts = {
  n1000: 0,
  n500: 0,
  n200: 0,
  n100: 0,
  n50: 0,
  n20: 0,
  n10: 0,
  n5: 0,
  c1: 0,
  c050: 0,
  c025: 0,
  c010: 0,
  c005: 0,
};

function countsFromRecord(d: DailyDenominationRecord): AedCounts {
  return {
    n1000: d.n1000 || 0,
    n500: d.n500 || 0,
    n200: d.n200 || 0,
    n100: d.n100 || 0,
    n50: d.n50 || 0,
    n20: d.n20 || 0,
    n10: d.n10 || 0,
    n5: d.n5 || 0,
    c1: d.c1 || 0,
    c050: d.c050 || 0,
    c025: d.c025 || 0,
    c010: d.c010 || 0,
    c005: d.c005 || 0,
  };
}

function sheetDisplayTitle(d: DailyDenominationRecord, index: number): string {
  if (d.title && d.title.trim()) return d.title.trim();
  const hasNotes =
    (d.n1000 || 0) + d.n500 + d.n200 + d.n100 + d.n50 + d.n20 + d.n10 + d.n5 > 0;
  const hasCoins =
    (d.c1 || 0) + (d.c050 || 0) + (d.c025 || 0) + (d.c010 || 0) + (d.c005 || 0) > 0;
  if (hasNotes && !hasCoins) return 'Notes Sheet';
  if (hasCoins && !hasNotes) return 'Coins Sheet';
  return `Sheet #${index + 1}`;
}

export const DenominationPage: React.FC = () => {
  const { firebaseUser, profile, can } = useAuth();
  const { selectedDate, isSelectedDateOpen } = useDay();

  const [sheets, setSheets] = useState<DailyDenominationRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [counts, setCounts] = useState<AedCounts>(EMPTY_COUNTS);
  const [coinsLoose, setCoinsLoose] = useState('0');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selectSheetForEdit = useCallback((record: DailyDenominationRecord | null) => {
    if (!record) {
      setActiveId(null);
      setTitle('');
      setCounts(EMPTY_COUNTS);
      setCoinsLoose('0');
      setNotes('');
      return;
    }
    setActiveId(record.id);
    setTitle(record.title || '');
    setCounts(countsFromRecord(record));
    setCoinsLoose(String(record.coinsLoose || 0));
    setNotes(record.notes || '');
  }, []);

  const loadDenoms = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'dailyDenominations'), where('denomDate', '==', selectedDate), limit(50)),
      );
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyDenominationRecord, 'id'>) }))
        .sort((a, b) => (b.totalAmount || 0) - (a.totalAmount || 0));

      setSheets(rows);
      if (rows.length > 0) {
        const keep = rows.find((r) => r.id === activeId) || rows[0];
        selectSheetForEdit(keep);
      } else {
        selectSheetForEdit(null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `dailyDenominations/${selectedDate}`);
    } finally {
      setLoading(false);
    }
  }, [activeId, selectSheetForEdit, selectedDate]);

  useEffect(() => {
    void loadDenoms();
  }, [selectedDate]); // reload cleanly when selectedDate changes

  const notesSubtotal = useMemo(
    () => NOTE_DENOMS.reduce((s, d) => s + (counts[d.key] || 0) * d.value, 0),
    [counts],
  );

  const coinsSubtotal = useMemo(
    () => COIN_DENOMS.reduce((s, d) => s + (counts[d.key] || 0) * d.value, 0),
    [counts],
  );

  const totalAmount = useMemo(() => {
    const loose = parseFloat(coinsLoose) || 0;
    return notesSubtotal + coinsSubtotal + loose;
  }, [notesSubtotal, coinsSubtotal, coinsLoose]);

  const combinedDayTotal = useMemo(() => {
    const savedOthers = sheets
      .filter((s) => s.id !== activeId)
      .reduce((sum, s) => sum + (s.totalAmount || 0), 0);
    return savedOthers + totalAmount;
  }, [sheets, activeId, totalAmount]);

  const buildCurrentRecord = (docId: string): DailyDenominationRecord => ({
    id: docId,
    denomDate: selectedDate,
    title: title.trim().slice(0, 120),
    ...counts,
    coinsLoose: Math.max(0, parseFloat(coinsLoose) || 0),
    totalAmount,
    notes: notes.slice(0, 500),
    updatedBy: firebaseUser?.uid || '',
    updatedByName: profile?.displayName || '',
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isSelectedDateOpen || !can('denomination', 'edit')) return;
    setSaving(true);
    setFeedback(null);
    try {
      const targetId = activeId || makeDocId('denom');
      const record = buildCurrentRecord(targetId);
      const { id: _id, ...docData } = record;
      await setDoc(doc(db, 'dailyDenominations', targetId), {
        ...docData,
        updatedBy: firebaseUser.uid,
        updatedByName: profile.displayName,
        updatedAt: serverTimestamp(),
      });
      setActiveId(targetId);
      await loadDenoms();
      setFeedback('Denomination sheet saved.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'dailyDenominations');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isSelectedDateOpen || !can('denomination', 'delete') || !activeId) return;
    try {
      await deleteDoc(doc(db, 'dailyDenominations', activeId));
      setFeedback('Denomination sheet removed.');
      setActiveId(null);
      await loadDenoms();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `dailyDenominations/${activeId}`);
    }
  };

  const exportList = sheets.length > 0 ? sheets : [buildCurrentRecord(selectedDate)];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Cash Denomination — {selectedDate}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              AED currency notes (1,000 to 5) &amp; coins (1.00 to 0.05) across one or more sheets per day.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                generateDenomPDF(exportList, {
                  from: selectedDate,
                  to: selectedDate,
                })
              }
              className="btn-pdf min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() =>
                exportDenomExcel(exportList, {
                  from: selectedDate,
                  to: selectedDate,
                })
              }
              className="btn-excel min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={() => void loadDenoms()}
              className="btn-load min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Load
            </button>
            {can('denomination', 'edit') && isSelectedDateOpen && (
              <button
                type="button"
                onClick={() => {
                  selectSheetForEdit(null);
                  setFeedback(null);
                }}
                className="btn-primary-grad min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> New Sheet
              </button>
            )}
          </div>
        </div>

        {/* Sheet Selector + Combined Day Total */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            {sheets.map((s, idx) => {
              const isSelected = s.id === activeId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    selectSheetForEdit(s);
                    setFeedback(null);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {sheetDisplayTitle(s, idx)} · {formatMoney(s.totalAmount)}
                </button>
              );
            })}
            {!activeId && (
              <span className="min-h-[38px] px-3.5 rounded-xl text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center">
                New Unsaved Sheet
              </span>
            )}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-3 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-xs text-slate-500">Day Combined Cash Total</span>
            <span className="font-mono font-bold text-base text-slate-900 tabular-nums">
              {formatMoney(combinedDayTotal)}
            </span>
          </div>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Sheet Title / Category
            </label>
            <input
              type="text"
              disabled={!isSelectedDateOpen || !can('denomination', 'edit')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. No Coins, coins, or Drawer #1"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              disabled={!isSelectedDateOpen || !can('denomination', 'edit')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Foreign currency notes, AWB refs, remarks..."
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm disabled:bg-slate-50"
            />
          </div>
        </div>

        {/* Currency Notes Grid */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-slate-800 uppercase tracking-wide">
              Currency Notes
            </h2>
            <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
              Notes Subtotal: {formatMoney(notesSubtotal)}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {NOTE_DENOMS.map((d) => {
              const qty = counts[d.key] || 0;
              const sub = qty * d.value;
              return (
                <div
                  key={d.key}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div className="font-mono font-bold text-slate-900 w-20">{d.label}</div>
                  <span className="text-xs text-slate-400">×</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={!isSelectedDateOpen || !can('denomination', 'edit')}
                    value={qty}
                    onChange={(e) =>
                      setCounts((prev) => ({
                        ...prev,
                        [d.key]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                      }))
                    }
                    className="w-24 h-10 px-2.5 rounded-lg border border-slate-200 bg-white font-mono text-sm text-right disabled:bg-slate-100"
                  />
                  <div className="font-mono font-semibold text-sm text-slate-800 w-28 text-right tabular-nums">
                    {formatMoney(sub)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Coins Breakdown Grid */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-slate-800 uppercase tracking-wide">
              Coins Breakdown
            </h2>
            <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
              Coins Subtotal: {formatMoney(coinsSubtotal)}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {COIN_DENOMS.map((d) => {
              const qty = counts[d.key] || 0;
              const sub = qty * d.value;
              return (
                <div
                  key={d.key}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <div className="font-mono font-bold text-slate-900 w-24 text-xs sm:text-sm">
                    {d.label}
                  </div>
                  <span className="text-xs text-slate-400">×</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={!isSelectedDateOpen || !can('denomination', 'edit')}
                    value={qty}
                    onChange={(e) =>
                      setCounts((prev) => ({
                        ...prev,
                        [d.key]: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                      }))
                    }
                    className="w-24 h-10 px-2.5 rounded-lg border border-slate-200 bg-white font-mono text-sm text-right disabled:bg-slate-100"
                  />
                  <div className="font-mono font-semibold text-sm text-slate-800 w-24 text-right tabular-nums">
                    {formatMoney(sub)}
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-semibold text-slate-700 text-xs sm:text-sm">Extra Loose</div>
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={!isSelectedDateOpen || !can('denomination', 'edit')}
                value={coinsLoose}
                onChange={(e) => setCoinsLoose(e.target.value)}
                className="w-32 h-10 px-2.5 rounded-lg border border-slate-200 bg-white font-mono text-sm text-right disabled:bg-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-4 border-t border-slate-200">
          <div>
            <div className="text-xs text-slate-500">Current Sheet Total</div>
            <div className="font-mono text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
              {formatMoney(totalAmount)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeId && can('denomination', 'delete') && isSelectedDateOpen && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="min-h-[44px] px-4 rounded-xl border border-red-200 text-red-600 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" /> Delete Sheet
              </button>
            )}
            {can('denomination', 'edit') && (
              <button
                type="submit"
                disabled={!isSelectedDateOpen || saving}
                className="btn-primary-grad min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-45"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : activeId ? 'Update Sheet' : 'Save New Sheet'}
              </button>
            )}
          </div>
        </div>

        {feedback && <div className="text-xs font-medium text-emerald-700">{feedback}</div>}
      </form>
    </div>
  );
};
