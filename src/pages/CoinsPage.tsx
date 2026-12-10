import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Edit3, FileSpreadsheet, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import { db, handleFirestoreError, makeDocId, OperationType } from '../lib/firebase';
import { exportCoinsExcel, generateCoinsPDF } from '../lib/reports';
import { formatMoney, type MemberCoinRecord } from '../types/flybook';

export const CoinsPage: React.FC = () => {
  const { firebaseUser, profile, can } = useAuth();
  const { selectedDate, openDate, isSelectedDateOpen, activeBranches, members } = useDay();

  const [coinsList, setCoinsList] = useState<MemberCoinRecord[]>([]);
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MemberCoinRecord | null>(null);
  const [formState, setFormState] = useState({
    memberName: '',
    branch: '',
    todayPayment: '0',
    oldPayment: '0',
    coinBalance: '0',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const loadCoins = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'memberCoins'), where('coinDate', '==', selectedDate), limit(300)),
      );
      const rows = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MemberCoinRecord, 'id'>) }))
        .filter((r) => !r.isDeleted)
        .sort((a, b) => a.memberName.localeCompare(b.memberName));
      setCoinsList(rows);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'memberCoins');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadCoins();
  }, [loadCoins]);

  const filtered = useMemo(
    () => coinsList.filter((c) => branchFilter === 'ALL' || c.branch === branchFilter),
    [coinsList, branchFilter],
  );

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, c) => {
        const pay = c.totalPayment ?? c.coins ?? 0;
        const bal = c.coinBalance ?? 0;
        return {
          payment: acc.payment + pay,
          balance: acc.balance + bal,
        };
      },
      { payment: 0, balance: 0 },
    );
  }, [filtered]);

  const computedTotalPayment = useMemo(() => {
    const today = parseFloat(formState.todayPayment) || 0;
    const old = parseFloat(formState.oldPayment) || 0;
    return today + old;
  }, [formState.todayPayment, formState.oldPayment]);

  const openAdd = () => {
    if (!isSelectedDateOpen) return;
    setEditing(null);
    setFormState({
      memberName: members[0]?.name || '',
      branch: activeBranches[0]?.name || 'Dubai',
      todayPayment: '0',
      oldPayment: '0',
      coinBalance: '0',
      notes: '',
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const openEdit = (row: MemberCoinRecord) => {
    if (!isSelectedDateOpen) return;
    setEditing(row);
    setFormState({
      memberName: row.memberName,
      branch: row.branch,
      todayPayment: String(row.todayPayment ?? row.coins ?? 0),
      oldPayment: String(row.oldPayment ?? 0),
      coinBalance: String(row.coinBalance ?? 0),
      notes: row.notes || '',
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isSelectedDateOpen || !openDate) return;
    const todayVal = parseFloat(formState.todayPayment) || 0;
    const oldVal = parseFloat(formState.oldPayment) || 0;
    const totalVal = todayVal + oldVal;
    const balVal = parseFloat(formState.coinBalance) || 0;

    if (!formState.memberName.trim() || !formState.branch.trim()) {
      setFormErr('Member name and branch are required.');
      return;
    }

    setSaving(true);
    setFormErr(null);
    try {
      if (editing) {
        await updateDoc(doc(db, 'memberCoins', editing.id), {
          memberName: formState.memberName.trim().slice(0, 190),
          branch: formState.branch.trim().slice(0, 100),
          coins: totalVal,
          todayPayment: todayVal,
          oldPayment: oldVal,
          totalPayment: totalVal,
          coinBalance: balVal,
          notes: formState.notes.slice(0, 500),
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = makeDocId('coin');
        await setDoc(doc(db, 'memberCoins', id), {
          memberName: formState.memberName.trim().slice(0, 190),
          branch: formState.branch.trim().slice(0, 100),
          coins: totalVal,
          todayPayment: todayVal,
          oldPayment: oldVal,
          totalPayment: totalVal,
          coinBalance: balVal,
          coinDate: openDate,
          notes: formState.notes.slice(0, 500),
          isDeleted: false,
          createdBy: firebaseUser.uid,
          createdByName: profile.displayName,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setModalOpen(false);
      await loadCoins();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'memberCoins');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row: MemberCoinRecord) => {
    if (!firebaseUser || !isSelectedDateOpen || !can('coins', 'delete')) return;
    try {
      await updateDoc(doc(db, 'memberCoins', row.id), {
        isDeleted: true,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      setCoinsList((prev) => prev.filter((c) => c.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `memberCoins/${row.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Daily Coins — {selectedDate}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Track daily member coin payments (today, old, total) and remaining coin balances.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                generateCoinsPDF(filtered, {
                  from: selectedDate,
                  to: selectedDate,
                  branch: branchFilter,
                })
              }
              className="btn-pdf min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() =>
                exportCoinsExcel(filtered, {
                  from: selectedDate,
                  to: selectedDate,
                  branch: branchFilter,
                })
              }
              className="btn-excel min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={() => void loadCoins()}
              className="btn-load min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Load
            </button>
            {can('coins', 'edit') && (
              <button
                type="button"
                disabled={!isSelectedDateOpen}
                onClick={openAdd}
                className="btn-primary-grad min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Plus className="w-4 h-4" /> Add Coins
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm"
          >
            <option value="ALL">All Branches</option>
            {activeBranches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 text-xs">
            <span className="text-slate-500">Total Payment ({filtered.length})</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {formatMoney(totals.payment)}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 text-xs">
            <span className="text-slate-500">Total Coin Balance</span>
            <span className="font-mono font-bold text-blue-700 tabular-nums">
              {formatMoney(totals.balance)}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No coin entries recorded for {selectedDate}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4 text-right">Today Pay</th>
                  <th className="py-3 px-4 text-right">Old Pay</th>
                  <th className="py-3 px-4 text-right">Total Pay</th>
                  <th className="py-3 px-4 text-right">Coin Bal</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((row) => {
                  const todayVal = row.todayPayment ?? row.coins ?? 0;
                  const oldVal = row.oldPayment ?? 0;
                  const totalVal = row.totalPayment ?? row.coins ?? 0;
                  const balVal = row.coinBalance ?? 0;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {row.memberName}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {row.branch || '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                        {formatMoney(todayVal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-600 tabular-nums">
                        {formatMoney(oldVal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        {formatMoney(totalVal)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-blue-700 tabular-nums">
                        {formatMoney(balVal)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs break-words">
                        {row.notes || '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {can('coins', 'edit') && (
                            <button
                              type="button"
                              disabled={!isSelectedDateOpen}
                              onClick={() => openEdit(row)}
                              className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {can('coins', 'delete') && (
                            <button
                              type="button"
                              disabled={!isSelectedDateOpen}
                              onClick={() => void handleDelete(row)}
                              className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-red-600 hover:bg-red-50 disabled:opacity-40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Coin Movement' : 'Add Coin Movement'}
        subtitle={`Working Date: ${openDate || selectedDate}`}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Member</label>
              <input
                type="text"
                list="coins-members"
                required
                value={formState.memberName}
                onChange={(e) => setFormState((s) => ({ ...s, memberName: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
              <datalist id="coins-members">
                {members.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Branch</label>
              <select
                value={formState.branch}
                onChange={(e) => setFormState((s) => ({ ...s, branch: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
              >
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
                {activeBranches.length === 0 && <option value="Dubai">Dubai</option>}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Today Payment
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={formState.todayPayment}
                onChange={(e) => setFormState((s) => ({ ...s, todayPayment: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Old Payment
              </label>
              <input
                type="number"
                step="0.01"
                value={formState.oldPayment}
                onChange={(e) => setFormState((s) => ({ ...s, oldPayment: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Coin Balance
              </label>
              <input
                type="number"
                step="0.01"
                value={formState.coinBalance}
                onChange={(e) => setFormState((s) => ({ ...s, coinBalance: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-600">Total Payment (Today + Old)</span>
            <span className="font-mono font-bold text-slate-900">{formatMoney(computedTotalPayment)}</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={formState.notes}
              onChange={(e) => setFormState((s) => ({ ...s, notes: e.target.value }))}
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          {formErr && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {formErr}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-grad min-h-[44px] px-5 rounded-xl text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Coins'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
