import React, { useState } from 'react';
import { Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import { db, handleFirestoreError, makeDocId, OperationType } from '../lib/firebase';
import { type MemberRecord } from '../types/flybook';

export const MembersPage: React.FC = () => {
  const { firebaseUser, can } = useAuth();
  const { members, refreshDayData } = useDay();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MemberRecord | null>(null);
  const [formState, setFormState] = useState({ name: '', phone: '', notes: '' });
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const filtered = members.filter((m) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.phone.toLowerCase().includes(q) ||
      m.notes.toLowerCase().includes(q)
    );
  });

  const openAdd = () => {
    setEditing(null);
    setFormState({ name: '', phone: '', notes: '' });
    setFormErr(null);
    setModalOpen(true);
  };

  const openEdit = (m: MemberRecord) => {
    setEditing(m);
    setFormState({ name: m.name, phone: m.phone, notes: m.notes });
    setFormErr(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !can('members', 'edit')) return;
    if (!formState.name.trim()) {
      setFormErr('Member name is required.');
      return;
    }

    setSaving(true);
    setFormErr(null);
    try {
      if (editing) {
        await updateDoc(doc(db, 'members', editing.id), {
          name: formState.name.trim().slice(0, 120),
          phone: formState.phone.trim().slice(0, 40),
          notes: formState.notes.slice(0, 500),
          updatedAt: serverTimestamp(),
        });
      } else {
        const id = makeDocId('mem');
        await setDoc(doc(db, 'members', id), {
          name: formState.name.trim().slice(0, 120),
          phone: formState.phone.trim().slice(0, 40),
          notes: formState.notes.slice(0, 500),
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setModalOpen(false);
      await refreshDayData();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'members');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m: MemberRecord) => {
    if (!can('members', 'delete')) return;
    try {
      await deleteDoc(doc(db, 'members', m.id));
      await refreshDayData();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `members/${m.id}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Member Directory</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Master list of members used across Bills, Coins, and Remainder balances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search members..."
              className="h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm w-full sm:w-56"
            />
          </div>
          {can('members', 'edit') && (
            <button
              type="button"
              onClick={openAdd}
              className="btn-primary-grad min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Add Member
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No members found. Add your first member to populate dropdowns across FlyBook.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{m.name}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{m.phone || '-'}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-sm break-words">
                      {m.notes || '-'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {can('members', 'edit') && (
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-slate-600 hover:bg-slate-100"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {can('members', 'delete') && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(m)}
                            className="min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-red-600 hover:bg-red-50"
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
        title={editing ? 'Edit Member' : 'Add Member'}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Name</label>
            <input
              type="text"
              required
              value={formState.name}
              onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
            <input
              type="tel"
              value={formState.phone}
              onChange={(e) => setFormState((s) => ({ ...s, phone: e.target.value }))}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 font-mono text-sm"
            />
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
              {saving ? 'Saving...' : 'Save Member'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
