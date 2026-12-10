import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Edit3, FileSpreadsheet, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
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
import { exportFlyncndExcel, generateFlyncndPDF } from '../lib/reports';
import { type FlyncndRecord, formatMoney } from '../types/flybook';

export const FlyncndPage: React.FC = () => {
  const { firebaseUser, profile, can } = useAuth();
  const { selectedDate, openDate, isSelectedDateOpen, activeBranches, members } = useDay();

  const [entries, setEntries] = useState<FlyncndRecord[]>([]);
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FlyncndRecord | null>(null);
  const [formState, setFormState] = useState({
    awbRef: '',
    partyName: '',
    branch: '',
    amount: '',
    courierCharge: '0',
    status: 'pending' as FlyncndRecord['status'],
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'flyncndEntries'), where('entryDate', '==', selectedDate), limit(300)),
      );
      setEntries(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FlyncndRecord, 'id'>) })),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'flyncndEntries');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const filtered = useMemo(
    () => entries.filter((e) => branchFilter === 'ALL' || (e.branch || '') === branchFilter),
    [entries, branchFilter],
  );

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, e) => ({
        amount: acc.amount + e.amount,
        courier: acc.courier + (e.courierCharge || 0),
      }),
      { amount: 0, courier: 0 },
    );
  }, [filtered]);

  const openAdd = () => {
    if (!isSelectedDateOpen) return;
    setEditing(null);
    setFormState({
      awbRef: '',
      partyName: members[0]?.name || '',
      branch: activeBranches[0]?.name || '',
      amount: '',
      courierCharge: '0',
      status: 'pending',
      notes: '',
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const openEdit = (row: FlyncndRecord) => {
    if (!isSelectedDateOpen) return;
    setEditing(row);
    setFormState({
      awbRef: row.awbRef,
      partyName: row.partyName,
      branch: row.branch || '',
      amount: String(row.amount),
      courierCharge: String(row.courierCharge || 0),
      status: row.status,
      notes: row.notes || '',
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isSelectedDateOpen || !openDate) return;
    const amt = parseFloat(formState.amount);
    const chg = parseFloat(formState.courierCharge) || 0;
    if (!formState.awbRef.trim() || !formState.partyName.trim() || !Number.isFinite(amt) || amt < 0 || chg < 0) {
      setFormErr('AWB/Ref, party name, and non-negative amounts are required.');
      return;
    }

    setSaving(true);
    setFormErr(null);
    try {
      if (editing) {
        await updateDoc(doc(db, 'flyncndEntries', editing.id), {
          awbRef: formState.awbRef.trim().slice(0, 100),
          partyName: formState.partyName.trim().slice(0, 140),
          branch: formState.branch.trim().slice(0, 100),
          amount: amt,
          courierCharge: chg,
          status: formState.status,
          notes: formState.notes.slice(0, 500),
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = makeDocId('fly');
        await setDoc(doc(db, 'flyncndEntries', id), {
          entryDate: openDate,
          awbRef: formState.awbRef.trim().slice(0, 100),
          partyName: formState.partyName.trim().slice(0, 140),
          branch: formState.branch.trim().slice(0, 100),
          amount: amt,
          courierCharge: chg,
          status: formState.status,
          notes: formState.notes.slice(0, 500),
          createdBy: firebaseUser.uid,
          createdByName: profile.displayName,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setModalOpen(false);
      await loadEntries();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'flyncndEntries');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row: FlyncndRecord) => {
    if (!isSelectedDateOpen || !can('flyncnd', 'delete')) return;
    try {
      await deleteDoc(doc(db, 'flyncndEntries', row.id));
      await loadEntries();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `flyncndEntries/${row.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              FLYNCND Operations — {selectedDate}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Track NCND / AWB dispatch references, amounts, and courier charges.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                generateFlyncndPDF(filtered, {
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
                exportFlyncndExcel(filtered, {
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
              onClick={() => void loadEntries()}
              className="btn-load min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Load
            </button>
            {can('flyncnd', 'edit') && (
              <button
                type="button"
                disabled={!isSelectedDateOpen}
                onClick={openAdd}
                className="btn-primary-grad min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Plus className="w-4 h-4" /> Add FLYNCND
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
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
            <span className="text-slate-500">Amount / Courier</span>
            <span className="font-mono font-bold text-slate-900">
              {formatMoney(totals.amount)} / {formatMoney(totals.courier)}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No FLYNCND entries recorded for {selectedDate}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">AWB / Ref</th>
                  <th className="py-3 px-4">Party</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Courier</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">{row.awbRef}</td>
                    <td className="py-3 px-4 text-slate-800">{row.partyName}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{row.branch || '-'}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      {formatMoney(row.amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700">
                      {formatMoney(row.courierCharge || 0)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold uppercase">
                      <span
                        className={
                          row.status === 'settled'
                            ? 'text-emerald-700'
                            : row.status === 'cleared'
                              ? 'text-blue-700'
                              : 'text-amber-700'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {can('flyncnd', 'edit') && (
                          <button
                            type="button"
                            disabled={!isSelectedDateOpen}
                            onClick={() => openEdit(row)}
                            className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {can('flyncnd', 'delete') && (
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit FLYNCND Entry' : 'Add FLYNCND Entry'}
        subtitle={`Working Date: ${openDate || selectedDate}`}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">AWB / Ref</label>
              <input
                type="text"
                required
                value={formState.awbRef}
                onChange={(e) => setFormState((s) => ({ ...s, awbRef: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Member / Party Name</label>
              <input
                type="text"
                list="flyncnd-members-list"
                required
                value={formState.partyName}
                onChange={(e) => setFormState((s) => ({ ...s, partyName: e.target.value }))}
                placeholder="Select or enter member"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
              <datalist id="flyncnd-members-list">
                {members.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Branch</label>
              <select
                value={formState.branch}
                onChange={(e) => setFormState((s) => ({ ...s, branch: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="">Unassigned</option>
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={formState.status}
                onChange={(e) =>
                  setFormState((s) => ({
                    ...s,
                    status: e.target.value as FlyncndRecord['status'],
                  }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="pending">Pending</option>
                <option value="cleared">Cleared</option>
                <option value="settled">Settled</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Amount</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={formState.amount}
                onChange={(e) => setFormState((s) => ({ ...s, amount: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Courier Charge
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={formState.courierCharge}
                onChange={(e) => setFormState((s) => ({ ...s, courierCharge: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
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
              {saving ? 'Saving...' : 'Save Entry'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
