import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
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
import { generateAbou10kPDF, renderAbou10kJPEG } from '../lib/reports';
import { type Abou10kRecord, formatMoney } from '../types/flybook';

export const Abou10kPage: React.FC = () => {
  const { firebaseUser, profile, can } = useAuth();
  const { selectedDate, openDate, isSelectedDateOpen, activeBranches, members } = useDay();

  const [entries, setEntries] = useState<Abou10kRecord[]>([]);
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Abou10kRecord | null>(null);
  const [formState, setFormState] = useState({
    memberName: '',
    pvNo: '',
    customerName: '',
    branch: '',
    amount: '',
    paymentMode: 'Cash',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [jpegPreview, setJpegPreview] = useState<{
    dataUrl: string;
    blob: Blob;
    filename: string;
  } | null>(null);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'abou10kEntries'), where('entryDate', '==', selectedDate), limit(300)),
      );
      setEntries(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Abou10kRecord, 'id'>) })),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'abou10kEntries');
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

  const totalAmount = useMemo(
    () => filtered.reduce((s, e) => s + e.amount, 0),
    [filtered],
  );

  const openAdd = () => {
    if (!isSelectedDateOpen) return;
    setEditing(null);
    setFormState({
      memberName: members[0]?.name || '',
      pvNo: '',
      customerName: '',
      branch: activeBranches[0]?.name || '',
      amount: '',
      paymentMode: 'Cash',
      notes: '',
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const openEdit = (row: Abou10kRecord) => {
    if (!isSelectedDateOpen) return;
    setEditing(row);
    setFormState({
      memberName: row.memberName || '',
      pvNo: row.pvNo || '',
      customerName: row.customerName || row.partyName || '',
      branch: row.branch || '',
      amount: String(row.amount),
      paymentMode: row.paymentMode || 'Cash',
      notes: row.notes || '',
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isSelectedDateOpen || !openDate) return;
    const amt = parseFloat(formState.amount);
    const cust = formState.customerName.trim();
    if (!cust || !Number.isFinite(amt) || amt < 0) {
      setFormErr('Customer / party name and valid non-negative amount are required.');
      return;
    }

    setSaving(true);
    setFormErr(null);
    try {
      const member = formState.memberName.trim().slice(0, 190);
      const pv = formState.pvNo.trim().slice(0, 120);
      const customer = cust.slice(0, 190);

      if (editing) {
        await updateDoc(doc(db, 'abou10kEntries', editing.id), {
          memberName: member,
          pvNo: pv,
          customerName: customer,
          partyName: customer,
          branch: formState.branch.trim().slice(0, 100),
          amount: amt,
          paymentMode: formState.paymentMode.trim().slice(0, 60),
          notes: formState.notes.slice(0, 500),
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = makeDocId('a10k');
        await setDoc(doc(db, 'abou10kEntries', id), {
          entryDate: openDate,
          memberName: member,
          pvNo: pv,
          customerName: customer,
          partyName: customer,
          branch: formState.branch.trim().slice(0, 100),
          amount: amt,
          paymentMode: formState.paymentMode.trim().slice(0, 60),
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
      handleFirestoreError(error, OperationType.WRITE, 'abou10kEntries');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row: Abou10kRecord) => {
    if (!isSelectedDateOpen || !can('abou10k', 'delete')) return;
    try {
      await deleteDoc(doc(db, 'abou10kEntries', row.id));
      await loadEntries();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `abou10kEntries/${row.id}`);
    }
  };

  const handleGenerateJpeg = async () => {
    const res = await renderAbou10kJPEG(filtered, {
      from: selectedDate,
      to: selectedDate,
      branch: branchFilter,
    });
    setJpegPreview(res);
  };

  const handleDownloadJpeg = () => {
    if (!jpegPreview) return;
    const a = document.createElement('a');
    a.href = jpegPreview.dataUrl;
    a.download = jpegPreview.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleShareJpeg = async () => {
    if (!jpegPreview) return;
    const file = new File([jpegPreview.blob], jpegPreview.filename, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: `FlyBook ABOVE 10K - ${selectedDate}`,
          text: `ABOVE 10K Report (${selectedDate}) - Total ${formatMoney(totalAmount)}`,
          files: [file],
        });
        return;
      } catch {
        // user canceled or unsupported
      }
    }
    const text = encodeURIComponent(
      `FlyBook ABOVE 10K (${selectedDate}): ${filtered.length} entries, Total ${formatMoney(totalAmount)}`,
    );
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              ABOVE 10K Entries — {selectedDate}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              High-value PV &amp; customer entries with PDF and shareable JPEG export.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                generateAbou10kPDF(filtered, {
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
              onClick={() => void handleGenerateJpeg()}
              className="btn-jpeg min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <ImageIcon className="w-3.5 h-3.5" /> JPEG
            </button>
            <button
              type="button"
              onClick={() => void loadEntries()}
              className="btn-load min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Load
            </button>
            {can('abou10k', 'edit') && (
              <button
                type="button"
                disabled={!isSelectedDateOpen}
                onClick={openAdd}
                className="btn-primary-grad min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Plus className="w-4 h-4" /> Add Entry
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
            <span className="text-slate-500">Total ABOVE 10K ({filtered.length})</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {formatMoney(totalAmount)}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No ABOVE 10K entries recorded for {selectedDate}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">PV No</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {row.memberName || '-'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {row.pvNo || '-'}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {row.customerName || row.partyName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(row.amount)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs break-words">
                      {row.notes || '-'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {can('abou10k', 'edit') && (
                          <button
                            type="button"
                            disabled={!isSelectedDateOpen}
                            onClick={() => openEdit(row)}
                            className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {can('abou10k', 'delete') && (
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

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit ABOVE 10K Entry' : 'Add ABOVE 10K Entry'}
        subtitle={`Working Date: ${openDate || selectedDate}`}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Member Name</label>
              <input
                type="text"
                list="a10k-members"
                value={formState.memberName}
                onChange={(e) => setFormState((s) => ({ ...s, memberName: e.target.value }))}
                placeholder="Select or type member"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
              <datalist id="a10k-members">
                {members.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">PV No</label>
              <input
                type="text"
                value={formState.pvNo}
                onChange={(e) => setFormState((s) => ({ ...s, pvNo: e.target.value }))}
                placeholder="e.g. 1663-156"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                required
                value={formState.customerName}
                onChange={(e) => setFormState((s) => ({ ...s, customerName: e.target.value }))}
                placeholder="e.g. AL AIN STAR"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Branch (Optional)
              </label>
              <select
                value={formState.branch}
                onChange={(e) => setFormState((s) => ({ ...s, branch: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="">All / General</option>
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
              <select
                value={formState.paymentMode}
                onChange={(e) => setFormState((s) => ({ ...s, paymentMode: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
              </select>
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

      {/* JPEG Preview & Share Modal */}
      <Modal
        open={Boolean(jpegPreview)}
        onClose={() => setJpegPreview(null)}
        title="ABOVE 10K JPEG Export"
        subtitle={jpegPreview?.filename}
        maxWidthClass="max-w-3xl"
      >
        {jpegPreview && (
          <div className="space-y-4">
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
              <img
                src={jpegPreview.dataUrl}
                alt="ABOVE 10K Report JPEG Preview"
                className="w-full h-auto block"
              />
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void handleShareJpeg()}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                Share
              </button>
              <button
                type="button"
                onClick={handleDownloadJpeg}
                className="btn-jpeg min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                Download JPEG
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
