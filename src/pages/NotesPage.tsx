import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Edit3, FileSpreadsheet, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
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
import {
  exportNotesExcel,
  generateNotesPDF,
  generateRemainderPDF,
} from '../lib/reports';
import { type DailyNoteRecord, type DailyRemainderRecord } from '../types/flybook';

export const NotesPage: React.FC = () => {
  const { firebaseUser, profile, can } = useAuth();
  const { selectedDate, openDate, isSelectedDateOpen, members } = useDay();

  const [notes, setNotes] = useState<DailyNoteRecord[]>([]);
  const [allRemainders, setAllRemainders] = useState<DailyRemainderRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Note modal
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<DailyNoteRecord | null>(null);
  const [noteForm, setNoteForm] = useState({ title: '', content: '' });

  // Remainder modal
  const [remModalOpen, setRemModalOpen] = useState(false);
  const [editingRem, setEditingRem] = useState<DailyRemainderRecord | null>(null);
  const [remForm, setRemForm] = useState({ memberName: '', coins: '', notes: '' });

  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [notesSnap, remSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'dailyNotes'), where('noteDate', '==', selectedDate), limit(200)),
        ),
        getDocs(
          query(
            collection(db, 'dailyRemainders'),
            where('remainderDate', '<=', selectedDate),
            orderBy('remainderDate', 'asc'),
            limit(500),
          ),
        ),
      ]);

      setNotes(
        notesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyNoteRecord, 'id'>) })),
      );
      setAllRemainders(
        remSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DailyRemainderRecord, 'id'>),
        })),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'dailyNotes|dailyRemainders');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Running balance per member across all remainder rows up to selectedDate (ordered by date/id)
  const { dayRemaindersWithBalance, memberBalances } = useMemo(() => {
    const sorted = [...allRemainders].sort((a, b) => {
      const dc = a.remainderDate.localeCompare(b.remainderDate);
      return dc !== 0 ? dc : a.id.localeCompare(b.id);
    });

    const runningMap = new Map<string, number>();
    const withBal: DailyRemainderRecord[] = [];

    for (const row of sorted) {
      const prev = runningMap.get(row.memberName) ?? 0;
      const next = prev + (row.coins || 0);
      runningMap.set(row.memberName, next);
      if (row.remainderDate === selectedDate) {
        withBal.push({ ...row, runningBalance: next });
      }
    }

    const summary = Array.from(runningMap.entries())
      .map(([memberName, balance]) => ({ memberName, balance }))
      .sort((a, b) => a.memberName.localeCompare(b.memberName));

    return { dayRemaindersWithBalance: withBal, memberBalances: summary };
  }, [allRemainders, selectedDate]);

  // Note Handlers
  const openAddNote = () => {
    if (!isSelectedDateOpen) return;
    setEditingNote(null);
    setNoteForm({ title: '', content: '' });
    setFormErr(null);
    setNoteModalOpen(true);
  };

  const openEditNote = (n: DailyNoteRecord) => {
    if (!isSelectedDateOpen) return;
    setEditingNote(n);
    setNoteForm({ title: n.title, content: n.content });
    setFormErr(null);
    setNoteModalOpen(true);
  };

  const saveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isSelectedDateOpen || !openDate) return;
    if (!noteForm.title.trim()) {
      setFormErr('Note title is required.');
      return;
    }
    setSaving(true);
    setFormErr(null);
    try {
      if (editingNote) {
        await updateDoc(doc(db, 'dailyNotes', editingNote.id), {
          title: noteForm.title.trim().slice(0, 160),
          content: noteForm.content.slice(0, 4000),
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = makeDocId('note');
        await setDoc(doc(db, 'dailyNotes', id), {
          noteDate: openDate,
          title: noteForm.title.trim().slice(0, 160),
          content: noteForm.content.slice(0, 4000),
          createdBy: firebaseUser.uid,
          createdByName: profile.displayName,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setNoteModalOpen(false);
      await loadData();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'dailyNotes');
    } finally {
      setSaving(false);
    }
  };

  const deleteNote = async (n: DailyNoteRecord) => {
    if (!isSelectedDateOpen || !can('notes', 'delete')) return;
    try {
      await deleteDoc(doc(db, 'dailyNotes', n.id));
      await loadData();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `dailyNotes/${n.id}`);
    }
  };

  // Remainder Handlers
  const openAddRem = () => {
    if (!isSelectedDateOpen) return;
    setEditingRem(null);
    setRemForm({ memberName: members[0]?.name || '', coins: '', notes: '' });
    setFormErr(null);
    setRemModalOpen(true);
  };

  const openEditRem = (r: DailyRemainderRecord) => {
    if (!isSelectedDateOpen) return;
    setEditingRem(r);
    setRemForm({ memberName: r.memberName, coins: String(r.coins), notes: r.notes });
    setFormErr(null);
    setRemModalOpen(true);
  };

  const saveRem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isSelectedDateOpen || !openDate) return;
    const coins = parseFloat(remForm.coins);
    if (!remForm.memberName.trim() || !Number.isFinite(coins)) {
      setFormErr('Select a member and enter signed coins (+ or -).');
      return;
    }
    setSaving(true);
    setFormErr(null);
    try {
      if (editingRem) {
        await updateDoc(doc(db, 'dailyRemainders', editingRem.id), {
          memberName: remForm.memberName.trim().slice(0, 120),
          coins,
          notes: remForm.notes.slice(0, 500),
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = makeDocId('rem');
        await setDoc(doc(db, 'dailyRemainders', id), {
          remainderDate: openDate,
          memberName: remForm.memberName.trim().slice(0, 120),
          coins,
          notes: remForm.notes.slice(0, 500),
          createdBy: firebaseUser.uid,
          createdByName: profile.displayName,
          updatedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setRemModalOpen(false);
      await loadData();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'dailyRemainders');
    } finally {
      setSaving(false);
    }
  };

  const deleteRem = async (r: DailyRemainderRecord) => {
    if (!isSelectedDateOpen || !can('notes', 'delete')) return;
    try {
      await deleteDoc(doc(db, 'dailyRemainders', r.id));
      await loadData();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `dailyRemainders/${r.id}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Exports */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Notes &amp; Remainder — {selectedDate}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Multi-line operational notes and per-member coin remainder with cumulative running balances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => generateNotesPDF(notes, { from: selectedDate, to: selectedDate })}
            className="btn-pdf min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Notes PDF
          </button>
          <button
            type="button"
            onClick={() =>
              generateRemainderPDF(dayRemaindersWithBalance, {
                from: selectedDate,
                to: selectedDate,
              })
            }
            className="btn-pdf min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Remainder PDF
          </button>
          <button
            type="button"
            onClick={() =>
              exportNotesExcel(notes, dayRemaindersWithBalance, {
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
            onClick={() => void loadData()}
            className="btn-load min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Load
          </button>
        </div>
      </div>

      {/* Two-Column Split on Desktop: Daily Notes + Remainder List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Daily Notes Section */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Daily Notes</h2>
              <p className="text-xs text-slate-500">Preserves line breaks in PDF export</p>
            </div>
            {can('notes', 'edit') && (
              <button
                type="button"
                disabled={!isSelectedDateOpen}
                onClick={openAddNote}
                className="btn-primary-grad min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Add Note
              </button>
            )}
          </div>

          {notes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No daily notes recorded for {selectedDate}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {notes.map((n) => (
                <div key={n.id} className="p-4 sm:p-5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold text-slate-900">{n.title}</h3>
                    <div className="flex items-center gap-1 shrink-0">
                      {can('notes', 'edit') && (
                        <button
                          type="button"
                          disabled={!isSelectedDateOpen}
                          onClick={() => openEditNote(n)}
                          className="min-w-[34px] min-h-[34px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                      )}
                      {can('notes', 'delete') && (
                        <button
                          type="button"
                          disabled={!isSelectedDateOpen}
                          onClick={() => void deleteNote(n)}
                          className="min-w-[34px] min-h-[34px] rounded-lg inline-flex items-center justify-center text-red-600 hover:bg-red-50 disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                    {n.content}
                  </p>
                  <div className="text-[11px] text-slate-400">
                    {n.noteDate} · {n.createdByName}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Remainder Section */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Remainder Movements
              </h2>
              <p className="text-xs text-slate-500">Signed coins (±) with cumulative member balance</p>
            </div>
            {can('notes', 'edit') && (
              <button
                type="button"
                disabled={!isSelectedDateOpen}
                onClick={openAddRem}
                className="btn-primary-grad min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Add Remainder
              </button>
            )}
          </div>

          {dayRemaindersWithBalance.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No remainder entries on {selectedDate}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Member</th>
                    <th className="py-2.5 px-3 text-right">Coins (±)</th>
                    <th className="py-2.5 px-3 text-right">Running Bal</th>
                    <th className="py-2.5 px-3">Notes</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {dayRemaindersWithBalance.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{r.memberName}</td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-semibold ${
                          r.coins >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {r.coins >= 0 ? `+${r.coins.toFixed(2)}` : r.coins.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                        {(r.runningBalance ?? 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 max-w-[160px] break-words">
                        {r.notes || '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {can('notes', 'edit') && (
                            <button
                              type="button"
                              disabled={!isSelectedDateOpen}
                              onClick={() => openEditRem(r)}
                              className="min-w-[34px] min-h-[34px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {can('notes', 'delete') && (
                            <button
                              type="button"
                              disabled={!isSelectedDateOpen}
                              onClick={() => void deleteRem(r)}
                              className="min-w-[34px] min-h-[34px] rounded-lg inline-flex items-center justify-center text-red-600 hover:bg-red-50 disabled:opacity-40"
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

          {/* Cumulative Member Balances as of selectedDate */}
          {memberBalances.length > 0 && (
            <div className="border-t border-slate-200 p-4 bg-slate-50/70">
              <div className="text-xs font-semibold text-slate-600 mb-2">
                Cumulative Member Balances (up to {selectedDate})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {memberBalances.map((m) => (
                  <div
                    key={m.memberName}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs"
                  >
                    <span className="font-medium text-slate-800 truncate">{m.memberName}</span>
                    <span className="font-mono font-bold text-slate-900 ml-2">
                      {m.balance >= 0 ? `+${m.balance.toFixed(2)}` : m.balance.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Centered Add/Edit Note Modal */}
      <Modal
        open={noteModalOpen}
        onClose={() => setNoteModalOpen(false)}
        title={editingNote ? 'Edit Daily Note' : 'Add Daily Note'}
        subtitle={`Working Date: ${openDate || selectedDate}`}
      >
        <form onSubmit={(e) => void saveNote(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Title</label>
            <input
              type="text"
              required
              value={noteForm.title}
              onChange={(e) => setNoteForm((s) => ({ ...s, title: e.target.value }))}
              placeholder="e.g. Evening Dispatch Summary"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Content (multi-line)
            </label>
            <textarea
              rows={5}
              value={noteForm.content}
              onChange={(e) => setNoteForm((s) => ({ ...s, content: e.target.value }))}
              placeholder="Enter detailed notes. Line breaks are preserved in PDF reports."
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
              onClick={() => setNoteModalOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-grad min-h-[44px] px-5 rounded-xl text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Note'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Centered Add/Edit Remainder Modal */}
      <Modal
        open={remModalOpen}
        onClose={() => setRemModalOpen(false)}
        title={editingRem ? 'Edit Remainder' : 'Add Remainder'}
        subtitle={`Working Date: ${openDate || selectedDate}`}
      >
        <form onSubmit={(e) => void saveRem(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Member</label>
            {members.length > 0 ? (
              <select
                required
                value={remForm.memberName}
                onChange={(e) => setRemForm((s) => ({ ...s, memberName: e.target.value }))}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-white text-sm"
              >
                <option value="">Select member...</option>
                {members.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                required
                value={remForm.memberName}
                onChange={(e) => setRemForm((s) => ({ ...s, memberName: e.target.value }))}
                placeholder="Enter member name"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Signed Coins (+ / −)
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={remForm.coins}
              onChange={(e) => setRemForm((s) => ({ ...s, coins: e.target.value }))}
              placeholder="e.g. 150 or -50"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={remForm.notes}
              onChange={(e) => setRemForm((s) => ({ ...s, notes: e.target.value }))}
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
              onClick={() => setRemModalOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-grad min-h-[44px] px-5 rounded-xl text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Remainder'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
