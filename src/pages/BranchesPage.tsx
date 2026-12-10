import React, { useState } from 'react';
import { CheckCircle2, Edit3, Plus, Power, Trash2 } from 'lucide-react';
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
  writeBatch,
} from 'firebase/firestore';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import { db, handleFirestoreError, makeDocId, OperationType } from '../lib/firebase';
import { type BranchRecord } from '../types/flybook';

export const BranchesPage: React.FC = () => {
  const { firebaseUser, isAdmin, can } = useAuth();
  const { branches, refreshDayData } = useDay();

  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Rename Modal
  const [renaming, setRenaming] = useState<BranchRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [cascadeRename, setCascadeRename] = useState(true);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !can('users', 'edit')) return;
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (branches.some((b) => b.name.toLowerCase() === trimmed.toLowerCase())) {
      setFeedback('A branch with that name already exists.');
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const id = makeDocId('br');
      await setDoc(doc(db, 'branches', id), {
        name: trimmed.slice(0, 100),
        isActive: true,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewName('');
      await refreshDayData();
      setFeedback(`Branch "${trimmed}" created.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'branches');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (branch: BranchRecord) => {
    if (!can('users', 'edit')) return;
    try {
      await updateDoc(doc(db, 'branches', branch.id), {
        isActive: !branch.isActive,
        updatedAt: serverTimestamp(),
      });
      await refreshDayData();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `branches/${branch.id}`);
    }
  };

  const handleDeleteOrDeactivate = async (branch: BranchRecord) => {
    if (!can('users', 'delete')) return;
    setBusy(true);
    setFeedback(null);
    try {
      const [txUsed, coinUsed] = await Promise.all([
        getDocs(query(collection(db, 'transactions'), where('branch', '==', branch.name), limit(1))),
        getDocs(query(collection(db, 'memberCoins'), where('branch', '==', branch.name), limit(1))),
      ]);

      if (!txUsed.empty || !coinUsed.empty) {
        // Branch is used in bills or coins: deactivate instead of deleting to preserve history
        await updateDoc(doc(db, 'branches', branch.id), {
          isActive: false,
          updatedAt: serverTimestamp(),
        });
        setFeedback(
          `"${branch.name}" has historical bills/coins and was deactivated instead of deleted.`,
        );
      } else {
        await deleteDoc(doc(db, 'branches', branch.id));
        setFeedback(`Branch "${branch.name}" deleted.`);
      }
      await refreshDayData();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `branches/${branch.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renaming || !firebaseUser || !can('users', 'edit')) return;
    const nextName = renameValue.trim().slice(0, 100);
    if (!nextName || nextName === renaming.name) {
      setRenaming(null);
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'branches', renaming.id), {
        name: nextName,
        updatedAt: serverTimestamp(),
      });

      if (cascadeRename && isAdmin) {
        const [txSnap, coinSnap] = await Promise.all([
          getDocs(query(collection(db, 'transactions'), where('branch', '==', renaming.name), limit(400))),
          getDocs(query(collection(db, 'memberCoins'), where('branch', '==', renaming.name), limit(400))),
        ]);
        const batch = writeBatch(db);
        txSnap.docs.forEach((d) =>
          batch.update(d.ref, {
            branch: nextName,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          }),
        );
        coinSnap.docs.forEach((d) =>
          batch.update(d.ref, {
            branch: nextName,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          }),
        );
        if (!txSnap.empty || !coinSnap.empty) {
          await batch.commit();
        }
      }

      setRenaming(null);
      await refreshDayData();
      setFeedback(`Branch renamed to "${nextName}".`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `branches/${renaming.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Branches Administration
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Create, rename, activate, or deactivate branches. Deactivated branches stay in history but hide from new entry dropdowns.
            </p>
          </div>

          {can('users', 'edit') && (
            <form onSubmit={(e) => void handleCreate(e)} className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New branch name..."
                className="h-11 px-3 rounded-xl border border-slate-200 text-sm w-full sm:w-56"
              />
              <button
                type="submit"
                disabled={busy}
                className="btn-primary-grad min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Create Branch
              </button>
            </form>
          )}
        </div>
        {feedback && (
          <div className="mt-4 p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
            {feedback}
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Branch Name</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {branches.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900">{b.name}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        b.isActive ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {b.isActive ? 'Active' : 'Off'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {can('users', 'edit') && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRenaming(b);
                              setRenameValue(b.name);
                            }}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(b)}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1"
                          >
                            <Power className="w-3.5 h-3.5" /> {b.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      )}
                      {can('users', 'delete') && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteOrDeactivate(b)}
                          className="min-h-[36px] px-2.5 rounded-lg text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                          title="Delete (or deactivate if used)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {branches.length === 0 && (
                <tr>
                  <td colSpan={3} className="p-8 text-center text-sm text-slate-500">
                    No branches configured yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title={`Rename Branch: ${renaming?.name ?? ''}`}
      >
        <form onSubmit={(e) => void handleRenameSubmit(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Branch Name
            </label>
            <input
              type="text"
              required
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          {isAdmin && (
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={cascadeRename}
                onChange={(e) => setCascadeRename(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600"
              />
              <span>Update historical Bills and Coins records with the new branch name</span>
            </label>
          )}
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setRenaming(null)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="btn-primary-grad min-h-[44px] px-5 rounded-xl text-sm font-semibold"
            >
              {busy ? 'Saving...' : 'Save Name'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
