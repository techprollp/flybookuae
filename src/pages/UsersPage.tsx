import React, { useCallback, useEffect, useState } from 'react';
import { GitBranch, KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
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
} from 'firebase/firestore';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, hashPasscode, OperationType } from '../lib/firebase';
import {
  APP_PAGES,
  type AppPageKey,
  type AppUser,
  createDefaultStaffPermissions,
  createFullPermissions,
  type PermAction,
  type PermissionMap,
  type RoutePath,
} from '../types/flybook';

export const UsersPage: React.FC<{ onNavigate: (r: RoutePath) => void }> = ({
  onNavigate,
}) => {
  const { firebaseUser, isAdmin, refreshProfile } = useAuth();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(false);

  // Edit User Modal
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [userIsAdmin, setUserIsAdmin] = useState(false);
  const [userIsActive, setUserIsActive] = useState(true);
  const [perms, setPerms] = useState<PermissionMap>(createDefaultStaffPermissions());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Admin Passcode Setting Modal
  const [passcodeModal, setPasscodeModal] = useState(false);
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeErr, setPasscodeErr] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'appUsers'), limit(100)));
      const rows = snap.docs.map((d) => d.data() as AppUser);
      rows.sort((a, b) => a.email.localeCompare(b.email));
      setUsers(rows);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'appUsers');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openEditUser = (u: AppUser) => {
    setEditing(u);
    setDisplayName(u.displayName);
    setUserIsAdmin(u.isAdmin);
    setUserIsActive(u.isActive);
    const merged = createDefaultStaffPermissions();
    for (const p of APP_PAGES) {
      const cur = u.permissions?.[p.key];
      merged[p.key] = u.isAdmin
        ? { view: true, edit: true, delete: true }
        : {
            view: Boolean(cur?.view),
            edit: Boolean(cur?.edit),
            delete: Boolean(cur?.delete),
          };
    }
    setPerms(merged);
    setFeedback(null);
  };

  const togglePerm = (page: AppPageKey, action: PermAction) => {
    setPerms((prev) => ({
      ...prev,
      [page]: {
        ...prev[page],
        [action]: !prev[page][action],
      },
    }));
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !firebaseUser || !isAdmin) return;

    // Last admin protection
    const adminCount = users.filter((u) => u.isAdmin && u.isActive).length;
    if (editing.isAdmin && (!userIsAdmin || !userIsActive) && adminCount <= 1) {
      setFeedback('Cannot remove or deactivate the last active Administrator.');
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const nextPerms = userIsAdmin ? createFullPermissions() : perms;
      await updateDoc(doc(db, 'appUsers', editing.uid), {
        displayName: displayName.trim().slice(0, 120) || editing.displayName,
        isAdmin: userIsAdmin,
        isActive: userIsActive,
        permissions: nextPerms,
        updatedAt: serverTimestamp(),
      });

      const adminDocRef = doc(db, 'admins', editing.uid);
      if (userIsAdmin && userIsActive) {
        await setDoc(adminDocRef, {
          uid: editing.uid,
          email: editing.email,
          grantedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      } else if (editing.uid !== firebaseUser.uid) {
        await deleteDoc(adminDocRef).catch(() => {});
      }

      if (editing.uid === firebaseUser.uid) {
        await refreshProfile();
      }
      setEditing(null);
      await loadUsers();
      setFeedback(`Permissions saved for ${editing.email}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `appUsers/${editing.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isAdmin) return;
    if (newPasscode.trim().length < 4) {
      setPasscodeErr('Passcode must be at least 4 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setPasscodeErr('Passcodes do not match.');
      return;
    }

    setSaving(true);
    setPasscodeErr(null);
    try {
      const { saltHex, hashHex } = await hashPasscode(newPasscode);
      await setDoc(
        doc(db, 'settings', 'security'),
        {
          dayControlSalt: saltHex,
          dayControlHash: hashHex,
          dualMirrorEnabled: false,
          dualMirrorLabel: 'Secondary Mirror Standby',
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setPasscodeModal(false);
      setNewPasscode('');
      setConfirmPasscode('');
      setFeedback('Day-Control Admin Passcode updated securely.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/security');
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
        Administrator access is required to manage users and permissions.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Users &amp; Permissions
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Activate signed-in team operators, assign administrator roles, and configure per-page view/edit/delete permissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('branches')}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <GitBranch className="w-4 h-4" /> Manage Branches
          </button>
          <button
            type="button"
            onClick={() => setPasscodeModal(true)}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <KeyRound className="w-4 h-4" /> Set Day-Control Passcode
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            Registered Operators ({users.length})
          </h2>
          {loading && <span className="text-xs text-slate-500">Refreshing...</span>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Operator</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Permissions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900">{u.displayName}</td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">{u.email}</td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    {u.isAdmin ? (
                      <span className="text-blue-700 inline-flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5" /> Admin
                      </span>
                    ) : (
                      <span className="text-slate-600 inline-flex items-center gap-1">
                        <UserCheck className="w-3.5 h-3.5" /> Staff
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    <span className={u.isActive ? 'text-emerald-700' : 'text-amber-700'}>
                      {u.isActive ? 'Active' : 'Pending / Off'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEditUser(u)}
                      className="min-h-[36px] px-3.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Configure Matrix
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit User & Permission Matrix Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Operator Permissions — ${editing?.displayName ?? ''}`}
        subtitle={editing?.email}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveUser(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <label className="flex items-center gap-2.5 pt-4 cursor-pointer text-sm text-slate-800">
              <input
                type="checkbox"
                checked={userIsActive}
                onChange={(e) => setUserIsActive(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600"
              />
              <span>Account Active</span>
            </label>
            <label className="flex items-center gap-2.5 pt-4 cursor-pointer text-sm text-slate-800">
              <input
                type="checkbox"
                checked={userIsAdmin}
                onChange={(e) => setUserIsAdmin(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600"
              />
              <span>Administrator (All access)</span>
            </label>
          </div>

          {!userIsAdmin && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-[320px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3">Module</th>
                      <th className="py-2.5 px-3 text-center">View</th>
                      <th className="py-2.5 px-3 text-center">Edit</th>
                      <th className="py-2.5 px-3 text-center">Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {APP_PAGES.map((p) => (
                      <tr key={p.key}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{p.label}</div>
                          <div className="text-[11px] text-slate-500">{p.description}</div>
                        </td>
                        {(['view', 'edit', 'delete'] as PermAction[]).map((act) => (
                          <td key={act} className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(perms[p.key]?.[act])}
                              onChange={() => togglePerm(p.key, act)}
                              className="w-4 h-4 rounded accent-blue-600"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary-grad min-h-[44px] px-5 rounded-xl text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Permissions'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Day-Control Passcode Modal */}
      <Modal
        open={passcodeModal}
        onClose={() => setPasscodeModal(false)}
        title="Set Day-Control Admin Passcode"
        subtitle="Used when closing or re-opening a working date"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSavePasscode(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              New Admin Passcode
            </label>
            <input
              type="password"
              required
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              placeholder="Minimum 4 characters"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirm Passcode
            </label>
            <input
              type="password"
              required
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Re-enter passcode"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          {passcodeErr && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {passcodeErr}
            </div>
          )}
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setPasscodeModal(false)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              {saving ? 'Saving...' : 'Save Passcode'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
