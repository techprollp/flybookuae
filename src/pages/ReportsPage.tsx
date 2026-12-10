import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Image as ImageIcon, RefreshCw } from 'lucide-react';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { Modal } from '../components/Modal';
import { useDay } from '../context/DayContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  exportBillsExcel,
  exportCoinsExcel,
  exportDenomExcel,
  exportFlyncndExcel,
  exportFullExcel,
  exportNotesExcel,
  generateAbou10kPDF,
  generateBillsPDF,
  generateCoinsPDF,
  generateDenomPDF,
  generateFlyncndPDF,
  generateFullPDF,
  generateNotesPDF,
  generateRemainderPDF,
  renderAbou10kJPEG,
} from '../lib/reports';
import {
  type Abou10kRecord,
  type DailyDenominationRecord,
  type DailyNoteRecord,
  type DailyRemainderRecord,
  type DayCourierRecord,
  type FlyncndRecord,
  type MemberCoinRecord,
  type TransactionRecord,
} from '../types/flybook';

export const ReportsPage: React.FC = () => {
  const { selectedDate, activeBranches } = useDay();
  const [fromDate, setFromDate] = useState(selectedDate);
  const [toDate, setToDate] = useState(selectedDate);
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);

  const [bundle, setBundle] = useState<{
    bills: TransactionRecord[];
    couriersByDate: Record<string, DayCourierRecord>;
    coins: MemberCoinRecord[];
    notes: DailyNoteRecord[];
    remainders: DailyRemainderRecord[];
    denoms: DailyDenominationRecord[];
    flyncnd: FlyncndRecord[];
    abou10k: Abou10kRecord[];
  }>({
    bills: [],
    couriersByDate: {},
    coins: [],
    notes: [],
    remainders: [],
    denoms: [],
    flyncnd: [],
    abou10k: [],
  });

  const [jpegPreview, setJpegPreview] = useState<{
    dataUrl: string;
    filename: string;
  } | null>(null);

  useEffect(() => {
    setFromDate(selectedDate);
    setToDate(selectedDate);
  }, [selectedDate]);

  const loadRange = useCallback(async () => {
    setLoading(true);
    try {
      const [txSnap, courierSnap, coinSnap, noteSnap, remSnap, denomSnap, flySnap, abouSnap] =
        await Promise.all([
          getDocs(
            query(
              collection(db, 'transactions'),
              where('transactionDate', '>=', fromDate),
              where('transactionDate', '<=', toDate),
              limit(2000),
            ),
          ),
          getDocs(
            query(
              collection(db, 'dayCouriers'),
              where('date', '>=', fromDate),
              where('date', '<=', toDate),
              limit(250),
            ),
          ),
          getDocs(
            query(
              collection(db, 'memberCoins'),
              where('coinDate', '>=', fromDate),
              where('coinDate', '<=', toDate),
              limit(800),
            ),
          ),
          getDocs(
            query(
              collection(db, 'dailyNotes'),
              where('noteDate', '>=', fromDate),
              where('noteDate', '<=', toDate),
              limit(500),
            ),
          ),
          getDocs(
            query(
              collection(db, 'dailyRemainders'),
              where('remainderDate', '<=', toDate),
              orderBy('remainderDate', 'asc'),
              limit(800),
            ),
          ),
          getDocs(
            query(
              collection(db, 'dailyDenominations'),
              where('denomDate', '>=', fromDate),
              where('denomDate', '<=', toDate),
              limit(350),
            ),
          ),
          getDocs(
            query(
              collection(db, 'flyncndEntries'),
              where('entryDate', '>=', fromDate),
              where('entryDate', '<=', toDate),
              limit(800),
            ),
          ),
          getDocs(
            query(
              collection(db, 'abou10kEntries'),
              where('entryDate', '>=', fromDate),
              where('entryDate', '<=', toDate),
              limit(800),
            ),
          ),
        ]);

      const matchesBranch = (b?: string) => branchFilter === 'ALL' || (b || '') === branchFilter;

      const bills = txSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))
        .filter((r) => !r.isDeleted && matchesBranch(r.branch));

      const couriersByDate: Record<string, DayCourierRecord> = {};
      courierSnap.docs.forEach((d) => {
        couriersByDate[d.id] = d.data() as DayCourierRecord;
      });

      const coins = coinSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MemberCoinRecord, 'id'>) }))
        .filter((r) => !r.isDeleted && matchesBranch(r.branch));

      const notes = noteSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DailyNoteRecord, 'id'>),
      }));

      // Compute running balances across remainder history up to toDate
      const allRem = remSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyRemainderRecord, 'id'>) }))
        .sort((a, b) => {
          const dc = a.remainderDate.localeCompare(b.remainderDate);
          return dc !== 0 ? dc : a.id.localeCompare(b.id);
        });
      const runningMap = new Map<string, number>();
      const remainders: DailyRemainderRecord[] = [];
      for (const r of allRem) {
        const next = (runningMap.get(r.memberName) ?? 0) + (r.coins || 0);
        runningMap.set(r.memberName, next);
        if (r.remainderDate >= fromDate && r.remainderDate <= toDate) {
          remainders.push({ ...r, runningBalance: next });
        }
      }

      const denoms = denomSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<DailyDenominationRecord, 'id'>),
      }));

      const flyncnd = flySnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FlyncndRecord, 'id'>) }))
        .filter((r) => matchesBranch(r.branch));

      const abou10k = abouSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Abou10kRecord, 'id'>) }))
        .filter((r) => matchesBranch(r.branch));

      setBundle({
        bills,
        couriersByDate,
        coins,
        notes,
        remainders,
        denoms,
        flyncnd,
        abou10k,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'reports_bundle');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, branchFilter]);

  useEffect(() => {
    void loadRange();
  }, [loadRange]);

  const opts = { from: fromDate, to: toDate, branch: branchFilter };

  const cards = [
    {
      title: 'Combined Full Report',
      desc: 'Executive summary across Bills, Coins, Notes, Denomination, FLYNCND, and ABOVE 10K.',
      count: `${bundle.bills.length + bundle.coins.length + bundle.notes.length} total rows`,
      pdf: () => generateFullPDF(bundle, opts),
      excel: () => exportFullExcel(bundle, opts),
    },
    {
      title: 'Daily Bills',
      desc: 'Branch-grouped debit/credit bills with green tick marks in Notes & Amount Calculations.',
      count: `${bundle.bills.length} entries`,
      pdf: () => generateBillsPDF(bundle.bills, bundle.couriersByDate, opts),
      excel: () => exportBillsExcel(bundle.bills, opts),
    },
    {
      title: 'Daily Coins',
      desc: 'Member coin inflows and deductions per branch.',
      count: `${bundle.coins.length} entries`,
      pdf: () => generateCoinsPDF(bundle.coins, opts),
      excel: () => exportCoinsExcel(bundle.coins, opts),
    },
    {
      title: 'Daily Notes',
      desc: 'Multi-line notes preserving line breaks cleanly across pages.',
      count: `${bundle.notes.length} notes`,
      pdf: () => generateNotesPDF(bundle.notes, opts),
      excel: () => exportNotesExcel(bundle.notes, bundle.remainders, opts),
    },
    {
      title: 'Remainder & Balances',
      desc: 'Signed coin movements (±) with cumulative running balance per member.',
      count: `${bundle.remainders.length} entries`,
      pdf: () => generateRemainderPDF(bundle.remainders, opts),
    },
    {
      title: 'Cash Denomination',
      desc: 'Currency note counts and loose coins breakdown.',
      count: `${bundle.denoms.length} days`,
      pdf: () => generateDenomPDF(bundle.denoms, opts),
      excel: () => exportDenomExcel(bundle.denoms, opts),
    },
    {
      title: 'FLYNCND Operations',
      desc: 'AWB / dispatch references, amounts, courier charges, and settlement status.',
      count: `${bundle.flyncnd.length} entries`,
      pdf: () => generateFlyncndPDF(bundle.flyncnd, opts),
      excel: () => exportFlyncndExcel(bundle.flyncnd, opts),
    },
    {
      title: 'ABOVE 10K High-Value',
      desc: 'High-value entries exportable as PDF or shareable JPEG image.',
      count: `${bundle.abou10k.length} entries`,
      pdf: () => generateAbou10kPDF(bundle.abou10k, opts),
      jpeg: async () => {
        const res = await renderAbou10kJPEG(bundle.abou10k, opts);
        setJpegPreview({ dataUrl: res.dataUrl, filename: res.filename });
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Filter Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Reports Hub</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Filter by date range and branch, then generate PDF, Excel, or ABOVE 10K JPEG reports.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Branch</label>
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
            >
              <option value="ALL">All Branches</option>
              {activeBranches.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => void loadRange()}
            className="btn-load h-11 px-5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Load Period Data
          </button>
        </div>
      </div>

      {/* Report Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {cards.map((c) => (
          <div
            key={c.title}
            className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="text-xs font-mono text-slate-500">{c.count}</div>
              <h2 className="mt-1 font-display text-base font-bold text-slate-900">{c.title}</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">{c.desc}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              {c.pdf && (
                <button
                  type="button"
                  onClick={c.pdf}
                  className="btn-pdf min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> PDF
                </button>
              )}
              {c.excel && (
                <button
                  type="button"
                  onClick={c.excel}
                  className="btn-excel min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </button>
              )}
              {c.jpeg && (
                <button
                  type="button"
                  onClick={() => void c.jpeg!()}
                  className="btn-jpeg min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> JPEG
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={Boolean(jpegPreview)}
        onClose={() => setJpegPreview(null)}
        title="ABOVE 10K JPEG Export"
        subtitle={jpegPreview?.filename}
        maxWidthClass="max-w-3xl"
      >
        {jpegPreview && (
          <div className="space-y-4">
            <img
              src={jpegPreview.dataUrl}
              alt="ABOVE 10K Report Preview"
              className="w-full h-auto rounded-xl border border-slate-200"
            />
            <div className="flex justify-end">
              <a
                href={jpegPreview.dataUrl}
                download={jpegPreview.filename}
                className="btn-jpeg min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" /> Download JPEG
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
