import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
import { exportBillsExcel, generateBillsPDF } from '../lib/reports';
import {
  type DayCourierRecord,
  formatMoney,
  nowTimeStr,
  type TransactionRecord,
} from '../types/flybook';

export const BillsPage: React.FC = () => {
  const { firebaseUser, profile, can } = useAuth();
  const { selectedDate, openDate, isSelectedDateOpen, activeBranches, members } = useDay();

  const [bills, setBills] = useState<TransactionRecord[]>([]);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Day Amount Calculations block
  const [courierForm, setCourierForm] = useState({
    invoiceAmount: '0',
    ncndCourierCharge: '0',
    courierCharge: '0',
    shortExcess: '0',
    invCashRcvd: '0',
    notes: '',
  });
  const [courierSaved, setCourierSaved] = useState<DayCourierRecord | null>(null);
  const [courierMsg, setCourierMsg] = useState<string | null>(null);

  // Modal Form state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TransactionRecord | null>(null);
  const [formState, setFormState] = useState({
    billName: '',
    memberName: '',
    branch: '',
    amount: '',
    transactionType: 'debit' as 'debit' | 'credit',
    transactionTime: nowTimeStr(),
    notes: '',
    isTicked: false,
  });
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const [txSnap, courierSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'transactions'),
            where('transactionDate', '==', selectedDate),
            limit(300),
          ),
        ),
        getDoc(doc(db, 'dayCouriers', selectedDate)),
      ]);

      const rows = txSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))
        .filter((r) => !r.isDeleted)
        .sort((a, b) => a.transactionTime.localeCompare(b.transactionTime));

      setBills(rows);

      if (courierSnap.exists()) {
        const c = courierSnap.data() as DayCourierRecord;
        setCourierSaved(c);
        setCourierForm({
          invoiceAmount: String(c.invoiceAmount),
          ncndCourierCharge: String(c.ncndCourierCharge),
          courierCharge: String(c.courierCharge),
          shortExcess: String(c.shortExcess),
          invCashRcvd: String(c.invCashRcvd),
          notes: c.notes || '',
        });
      } else {
        setCourierSaved(null);
        setCourierForm({
          invoiceAmount: '0',
          ncndCourierCharge: '0',
          courierCharge: '0',
          shortExcess: '0',
          invCashRcvd: '0',
          notes: '',
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'transactions');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadBills();
  }, [loadBills]);

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (branchFilter !== 'ALL' && b.branch !== branchFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          b.billName.toLowerCase().includes(q) ||
          b.memberName.toLowerCase().includes(q) ||
          b.notes.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bills, branchFilter, search]);

  const totals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    let ticked = 0;
    for (const b of filteredBills) {
      if (b.transactionType === 'debit') debit += b.amount;
      else credit += b.amount;
      if (b.isTicked) ticked += 1;
    }
    return { debit, credit, net: credit - debit, ticked };
  }, [filteredBills]);

  const formulaDerived = useMemo(() => {
    const inv = parseFloat(courierForm.invoiceAmount) || 0;
    const ncnd = parseFloat(courierForm.ncndCourierCharge) || 0;
    const courier = parseFloat(courierForm.courierCharge) || 0;
    const shortEx = parseFloat(courierForm.shortExcess) || 0;
    const cashRcvd = parseFloat(courierForm.invCashRcvd) || 0;
    const grossCourier = inv + ncnd - courier + shortEx;
    const netBalance = grossCourier - cashRcvd;
    return { inv, ncnd, courier, shortEx, cashRcvd, grossCourier, netBalance };
  }, [courierForm]);

  const openAddModal = () => {
    if (!isSelectedDateOpen) return;
    setEditing(null);
    setFormState({
      billName: '',
      memberName: members[0]?.name || '',
      branch: activeBranches[0]?.name || 'Dubai',
      amount: '',
      transactionType: 'debit',
      transactionTime: nowTimeStr(),
      notes: '',
      isTicked: false,
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const openEditModal = (row: TransactionRecord) => {
    if (!isSelectedDateOpen) return;
    setEditing(row);
    setFormState({
      billName: row.billName,
      memberName: row.memberName,
      branch: row.branch,
      amount: String(row.amount),
      transactionType: row.transactionType,
      transactionTime: row.transactionTime,
      notes: row.notes,
      isTicked: row.isTicked,
    });
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isSelectedDateOpen || !openDate) return;
    const amt = parseFloat(formState.amount);
    if (!formState.billName.trim() || !formState.memberName.trim() || !formState.branch.trim()) {
      setFormErr('Bill name, member, and branch are required.');
      return;
    }
    if (!Number.isFinite(amt) || amt < 0) {
      setFormErr('Amount must be a non-negative number.');
      return;
    }

    setSaving(true);
    setFormErr(null);
    try {
      if (editing) {
        await updateDoc(doc(db, 'transactions', editing.id), {
          billName: formState.billName.trim().slice(0, 160),
          memberName: formState.memberName.trim().slice(0, 120),
          branch: formState.branch.trim().slice(0, 100),
          amount: amt,
          transactionType: formState.transactionType,
          transactionTime: formState.transactionTime || nowTimeStr(),
          notes: formState.notes.slice(0, 1000),
          isTicked: formState.isTicked,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = makeDocId('tx');
        await setDoc(doc(db, 'transactions', id), {
          billName: formState.billName.trim().slice(0, 160),
          memberName: formState.memberName.trim().slice(0, 120),
          branch: formState.branch.trim().slice(0, 100),
          amount: amt,
          transactionType: formState.transactionType,
          transactionDate: openDate,
          transactionTime: formState.transactionTime || nowTimeStr(),
          notes: formState.notes.slice(0, 1000),
          isDeleted: false,
          isTicked: formState.isTicked,
          createdBy: firebaseUser.uid,
          createdByName: profile.displayName,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setModalOpen(false);
      await loadBills();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'transactions');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTick = async (row: TransactionRecord) => {
    if (!firebaseUser || !isSelectedDateOpen || !can('bills', 'edit')) return;
    try {
      await updateDoc(doc(db, 'transactions', row.id), {
        isTicked: !row.isTicked,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      setBills((prev) =>
        prev.map((b) => (b.id === row.id ? { ...b, isTicked: !b.isTicked } : b)),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${row.id}`);
    }
  };

  const handleSoftDelete = async (row: TransactionRecord) => {
    if (!firebaseUser || !isSelectedDateOpen || !can('bills', 'delete')) return;
    try {
      await updateDoc(doc(db, 'transactions', row.id), {
        isDeleted: true,
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      setBills((prev) => prev.filter((b) => b.id !== row.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `transactions/${row.id}`);
    }
  };

  const handleSaveCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isSelectedDateOpen || !can('bills', 'edit')) return;
    setCourierMsg(null);
    try {
      const payload: DayCourierRecord = {
        date: selectedDate,
        invoiceAmount: formulaDerived.inv,
        ncndCourierCharge: formulaDerived.ncnd,
        courierCharge: formulaDerived.courier,
        shortExcess: formulaDerived.shortEx,
        invCashRcvd: formulaDerived.cashRcvd,
        notes: courierForm.notes.trim().slice(0, 500),
        updatedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'dayCouriers', selectedDate), payload);
      setCourierSaved(payload);
      setCourierMsg('Amount calculations saved for working date.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `dayCouriers/${selectedDate}`);
    }
  };

  const handleDeleteCourier = async () => {
    if (!isSelectedDateOpen || !can('bills', 'delete') || !courierSaved) return;
    try {
      await deleteDoc(doc(db, 'dayCouriers', selectedDate));
      setCourierSaved(null);
      setCourierForm({
        invoiceAmount: '0',
        ncndCourierCharge: '0',
        courierCharge: '0',
        shortExcess: '0',
        invCashRcvd: '0',
        notes: '',
      });
      setCourierMsg('Amount calculations cleared.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `dayCouriers/${selectedDate}`);
    }
  };

  const handleExportPDF = () => {
    const map: Record<string, DayCourierRecord> = {};
    if (courierSaved) map[selectedDate] = courierSaved;
    generateBillsPDF(filteredBills, map, {
      from: selectedDate,
      to: selectedDate,
      branch: branchFilter,
    });
  };

  const handleExportExcel = () => {
    exportBillsExcel(filteredBills, {
      from: selectedDate,
      to: selectedDate,
      branch: branchFilter,
    });
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Daily Bills — {selectedDate}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isSelectedDateOpen
                ? 'Day is open · Click tick column to mark verified bills'
                : 'Read-only view · Open this date in Day Open to post or edit'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPDF}
              className="btn-pdf min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="btn-excel min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => void loadBills()}
              className="btn-load min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Load
            </button>
            {can('bills', 'edit') && (
              <button
                type="button"
                disabled={!isSelectedDateOpen}
                onClick={openAddModal}
                className="btn-primary-grad min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-45"
              >
                <Plus className="w-4 h-4" />
                Add Bill
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bill, member, or notes..."
            className="h-10 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Branches</option>
            {activeBranches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 text-xs">
            <span className="text-slate-500">Debit / Credit</span>
            <span className="font-mono font-semibold text-slate-900">
              {formatMoney(totals.debit)} / {formatMoney(totals.credit)}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 text-xs">
            <span className="text-slate-500">Ticked Bills</span>
            <span className="font-mono font-semibold text-emerald-700">
              {totals.ticked} / {filteredBills.length}
            </span>
          </div>
        </div>
      </div>

      {/* Bills Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredBills.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600">
              No bills recorded for {selectedDate} matching the current filter.
            </p>
            {can('bills', 'edit') && isSelectedDateOpen && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-4 btn-primary-grad min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add First Bill
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-3 w-12 text-center">Tick</th>
                  <th className="py-3 px-3">Time</th>
                  <th className="py-3 px-3">Bill &amp; Member</th>
                  <th className="py-3 px-3">Branch</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3 text-right">Amount</th>
                  <th className="py-3 px-3">Notes</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredBills.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        disabled={!isSelectedDateOpen || !can('bills', 'edit')}
                        onClick={() => void handleToggleTick(row)}
                        aria-label={row.isTicked ? 'Untick bill' : 'Tick bill'}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-50"
                      >
                        {row.isTicked ? (
                          <CheckSquare className="w-5 h-5 text-emerald-600" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400" />
                        )}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {row.transactionTime}
                    </td>
                    <td className="py-2.5 px-3 min-w-[160px]">
                      <div className="font-semibold text-slate-900">{row.billName}</div>
                      <div className="text-xs text-slate-500">{row.memberName}</div>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {row.branch}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-bold uppercase ${
                          row.transactionType === 'debit' ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {row.transactionType}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {formatMoney(row.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 max-w-[240px] whitespace-pre-wrap break-words">
                      {row.notes || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {can('bills', 'edit') && (
                          <button
                            type="button"
                            disabled={!isSelectedDateOpen}
                            onClick={() => openEditModal(row)}
                            aria-label="Edit bill"
                            className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {can('bills', 'delete') && (
                          <button
                            type="button"
                            disabled={!isSelectedDateOpen}
                            onClick={() => void handleSoftDelete(row)}
                            aria-label="Delete bill"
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

      {/* Day-Level Amount Calculations Block */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              Amount Calculations ({selectedDate})
            </h2>
            <p className="text-xs text-slate-500">
              Invoice PV, NCND courier, courier charge, short/excess (±), and invoice cash received.
            </p>
          </div>
          {courierSaved && can('bills', 'delete') && isSelectedDateOpen && (
            <button
              type="button"
              onClick={() => void handleDeleteCourier()}
              className="text-xs font-semibold text-red-600 hover:underline self-start sm:self-auto"
            >
              Clear Formula Row
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleSaveCourier(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Invoice Amount
              </label>
              <input
                type="number"
                step="0.01"
                disabled={!isSelectedDateOpen || !can('bills', 'edit')}
                value={courierForm.invoiceAmount}
                onChange={(e) =>
                  setCourierForm((s) => ({ ...s, invoiceAmount: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                NCND Courier Charge
              </label>
              <input
                type="number"
                step="0.01"
                disabled={!isSelectedDateOpen || !can('bills', 'edit')}
                value={courierForm.ncndCourierCharge}
                onChange={(e) =>
                  setCourierForm((s) => ({ ...s, ncndCourierCharge: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Courier Charge
              </label>
              <input
                type="number"
                step="0.01"
                disabled={!isSelectedDateOpen || !can('bills', 'edit')}
                value={courierForm.courierCharge}
                onChange={(e) =>
                  setCourierForm((s) => ({ ...s, courierCharge: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Short / Excess (±)
              </label>
              <input
                type="number"
                step="0.01"
                disabled={!isSelectedDateOpen || !can('bills', 'edit')}
                value={courierForm.shortExcess}
                onChange={(e) =>
                  setCourierForm((s) => ({ ...s, shortExcess: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Inv Cash Received
              </label>
              <input
                type="number"
                step="0.01"
                disabled={!isSelectedDateOpen || !can('bills', 'edit')}
                value={courierForm.invCashRcvd}
                onChange={(e) =>
                  setCourierForm((s) => ({ ...s, invCashRcvd: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Calculation Notes
            </label>
            <input
              type="text"
              disabled={!isSelectedDateOpen || !can('bills', 'edit')}
              value={courierForm.notes}
              onChange={(e) => setCourierForm((s) => ({ ...s, notes: e.target.value }))}
              placeholder="e.g. 676.5+3816 or settlement remarks..."
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm disabled:bg-slate-50"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
              <div>
                <span className="text-slate-500">Gross Courier Total: </span>
                <span className="font-mono font-bold text-slate-900">
                  {formatMoney(formulaDerived.grossCourier)}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Net Derived Balance: </span>
                <span className="font-mono font-bold text-blue-700">
                  {formatMoney(formulaDerived.netBalance)}
                </span>
              </div>
            </div>

            {can('bills', 'edit') && (
              <button
                type="submit"
                disabled={!isSelectedDateOpen}
                className="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap"
              >
                Save Calculations
              </button>
            )}
          </div>

          {courierMsg && (
            <div className="text-xs font-medium text-emerald-700">{courierMsg}</div>
          )}
        </form>
      </div>

      {/* Add / Edit Bill Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Daily Bill' : 'Add Daily Bill'}
        subtitle={`Working Date: ${openDate || selectedDate}`}
      >
        <form onSubmit={(e) => void handleSaveBill(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bill Name
              </label>
              <input
                type="text"
                required
                value={formState.billName}
                onChange={(e) => setFormState((s) => ({ ...s, billName: e.target.value }))}
                placeholder="e.g. Freight Invoice #402"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Member Name
              </label>
              <input
                type="text"
                list="flybook-members-list"
                required
                value={formState.memberName}
                onChange={(e) => setFormState((s) => ({ ...s, memberName: e.target.value }))}
                placeholder="Select or enter member"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
              <datalist id="flybook-members-list">
                {members.map((m) => (
                  <option key={m.id} value={m.name} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Branch
              </label>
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Type
              </label>
              <select
                value={formState.transactionType}
                onChange={(e) =>
                  setFormState((s) => ({
                    ...s,
                    transactionType: e.target.value as 'debit' | 'credit',
                  }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="debit">Debit</option>
                <option value="credit">Credit</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount
              </label>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Time
              </label>
              <input
                type="time"
                value={formState.transactionTime}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, transactionTime: e.target.value }))
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
              />
            </div>
            <label className="flex items-center gap-2.5 pt-4 cursor-pointer text-sm text-slate-700">
              <input
                type="checkbox"
                checked={formState.isTicked}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, isTicked: e.target.checked }))
                }
                className="w-5 h-5 rounded accent-emerald-600"
              />
              <span>Mark verified tick (shows ✓ in reports)</span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notes
            </label>
            <textarea
              rows={3}
              value={formState.notes}
              onChange={(e) => setFormState((s) => ({ ...s, notes: e.target.value }))}
              placeholder="Optional multi-line notes..."
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          {formErr && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {formErr}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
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
              {saving ? 'Saving...' : editing ? 'Update Bill' : 'Save Bill'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
