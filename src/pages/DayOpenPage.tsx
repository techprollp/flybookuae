import React, { useEffect, useState } from 'react';
import { CalendarCheck, Lock, Unlock } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useDay } from '../context/DayContext';
import {
  db,
  handleFirestoreError,
  hashPasscode,
  OperationType,
  verifyPasscode,
} from '../lib/firebase';
import { type DayStatusRecord, type SecuritySettings, todayDateStr } from '../types/flybook';

export const DayOpenPage: React.FC = () => {
  const { firebaseUser, profile, isAdmin, can } = useAuth();
  const { dayStatuses, openDate, selectedDate, setSelectedDate, refreshDayData } = useDay();

  const [newDate, setNewDate] = useState(todayDateStr());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admin Passcode Modal State for Close / Re-open
  const [modalAction, setModalAction] = useState<{
    mode: 'close' | 'reopen';
    date: string;
  } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [hasPasscodeSet, setHasPasscodeSet] = useState<boolean | null>(null);
  const [modalErr, setModalErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    getDoc(doc(db, 'settings', 'security'))
      .then((snap) => {
        const data = snap.data() as SecuritySettings | undefined;
        setHasPasscodeSet(Boolean(data?.dayControlHash && data?.dayControlSalt));
      })
      .catch(() => setHasPasscodeSet(false));
  }, [isAdmin]);

  const handleOpenWorkingDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!can('dayopen', 'edit')) {
      setFeedback({ type: 'err', text: 'You do not have permission to open working dates.' });
      return;
    }
    if (openDate && openDate !== newDate) {
      setFeedback({
        type: 'err',
        text: `Working date ${openDate} is currently open. Close it before opening another day.`,
      });
      return;
    }
    const existing = dayStatuses.find((d) => d.date === newDate);
    if (existing) {
      setFeedback({
        type: 'err',
        text: existing.status === 'open'
          ? `${newDate} is already open.`
          : `${newDate} is closed. Use Re-open with Admin Passcode from the history list.`,
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await setDoc(doc(db, 'dayStatuses', newDate), {
        date: newDate,
        status: 'open',
        openedBy: firebaseUser.uid,
        openedByName: profile.displayName,
        openedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedDate(newDate);
      await refreshDayData();
      setFeedback({ type: 'ok', text: `Working date ${newDate} opened for posting.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `dayStatuses/${newDate}`);
    } finally {
      setBusy(false);
    }
  };

  const openAuthModal = (mode: 'close' | 'reopen', date: string) => {
    setModalAction({ mode, date });
    setPasscode('');
    setConfirmPasscode('');
    setModalErr(null);
  };

  const handleConfirmDayAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAction || !firebaseUser || !profile) return;
    if (!isAdmin) {
      setModalErr('Administrator access is required to close or re-open a working date.');
      return;
    }
    if (modalAction.mode === 'reopen' && openDate && openDate !== modalAction.date) {
      setModalErr(`Close ${openDate} first before re-opening ${modalAction.date}.`);
      return;
    }
    if (passcode.trim().length < 4) {
      setModalErr('Enter at least 4 characters for the Admin Day-Control Passcode.');
      return;
    }

    setBusy(true);
    setModalErr(null);
    try {
      const settingsRef = doc(db, 'settings', 'security');
      const settingsSnap = await getDoc(settingsRef);
      const settings = settingsSnap.data() as SecuritySettings | undefined;

      if (!settings?.dayControlHash || !settings?.dayControlSalt) {
        // First-run inline admin passcode claim
        if (passcode !== confirmPasscode) {
          setModalErr('Passcodes do not match.');
          setBusy(false);
          return;
        }
        const { saltHex, hashHex } = await hashPasscode(passcode);
        await setDoc(
          settingsRef,
          {
            dayControlSalt: saltHex,
            dayControlHash: hashHex,
            dualMirrorEnabled: settings?.dualMirrorEnabled ?? false,
            dualMirrorLabel: settings?.dualMirrorLabel ?? 'Secondary Mirror Standby',
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
        setHasPasscodeSet(true);
      } else {
        const ok = await verifyPasscode(passcode, settings.dayControlSalt, settings.dayControlHash);
        if (!ok) {
          setModalErr('Invalid Admin Day-Control Passcode.');
          setBusy(false);
          return;
        }
      }

      const dayRef = doc(db, 'dayStatuses', modalAction.date);
      if (modalAction.mode === 'close') {
        await updateDoc(dayRef, {
          status: 'closed',
          closedBy: firebaseUser.uid,
          closedByName: profile.displayName,
          closedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFeedback({ type: 'ok', text: `Working date ${modalAction.date} is now closed and locked.` });
      } else {
        await updateDoc(dayRef, {
          status: 'open',
          updatedAt: serverTimestamp(),
        });
        setSelectedDate(modalAction.date);
        setFeedback({ type: 'ok', text: `Working date ${modalAction.date} has been re-opened.` });
      }

      await refreshDayData();
      setModalAction(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `dayStatuses/${modalAction.date}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Open Date Form */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Working Date Control
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Open a working date to post bills, coins, notes, remainder, and cash counts. Closing locks all edits for that date.
            </p>
          </div>

          {can('dayopen', 'edit') && (
            <form onSubmit={(e) => void handleOpenWorkingDate(e)} className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
                className="h-11 px-3 rounded-xl border border-slate-200 bg-white font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={busy}
                className="btn-primary-grad min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
              >
                <CalendarCheck className="w-4 h-4" />
                Open Working Date
              </button>
            </form>
          )}
        </div>

        {feedback && (
          <div
            className={`mt-4 p-3 rounded-xl border text-xs sm:text-sm ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* History Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-slate-900">
            Working Date History
          </h2>
          <span className="text-xs text-slate-500 font-mono">
            {dayStatuses.length} recorded days
          </span>
        </div>

        {dayStatuses.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No working dates opened yet. Open today&apos;s date above to begin daily operations.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Working Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Opened By</th>
                  <th className="py-3 px-4">Closed By</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {dayStatuses.map((d: DayStatusRecord) => {
                  const isOpen = d.status === 'open';
                  const isViewing = selectedDate === d.date;
                  return (
                    <tr key={d.date} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {d.date}
                        {isViewing && (
                          <span className="ml-2 text-xs font-sans font-normal text-blue-600">
                            · Viewing
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            isOpen ? 'text-emerald-700' : 'text-slate-600'
                          }`}
                        >
                          {isOpen ? (
                            <>
                              <Unlock className="w-3.5 h-3.5" /> Open
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5" /> Closed
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {d.openedByName}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {d.closedByName || '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedDate(d.date)}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            View Day
                          </button>
                          {isAdmin && isOpen && (
                            <button
                              type="button"
                              onClick={() => openAuthModal('close', d.date)}
                              className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                              Close Day
                            </button>
                          )}
                          {isAdmin && !isOpen && (
                            <button
                              type="button"
                              onClick={() => openAuthModal('reopen', d.date)}
                              className="min-h-[36px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                            >
                              Re-open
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

      {/* Centered Admin Passcode Modal */}
      <Modal
        open={Boolean(modalAction)}
        onClose={() => setModalAction(null)}
        title={
          modalAction?.mode === 'close'
            ? `Close Working Date ${modalAction.date}`
            : `Re-open Working Date ${modalAction?.date}`
        }
        subtitle={
          hasPasscodeSet === false
            ? 'First-run setup: create your Admin Day-Control Passcode'
            : 'Enter your Admin Day-Control Passcode to confirm'
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleConfirmDayAction(e)} className="space-y-4">
          <p className="text-sm text-slate-600">
            {modalAction?.mode === 'close'
              ? 'Closing locks all transactions, coins, notes, remainder, and denomination records for this date.'
              : 'Re-opening unlocks this date for edits until closed again.'}
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {hasPasscodeSet === false ? 'Create Admin Passcode' : 'Admin Passcode'}
            </label>
            <input
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Minimum 4 characters"
              required
              autoFocus
              className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {hasPasscodeSet === false && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm Admin Passcode
              </label>
              <input
                type="password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="Re-enter passcode"
                required
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {modalErr && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {modalErr}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalAction(null)}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`min-h-[44px] px-5 rounded-xl text-sm font-semibold text-white disabled:opacity-60 ${
                modalAction?.mode === 'close'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {busy
                ? 'Verifying...'
                : modalAction?.mode === 'close'
                  ? 'Confirm Close'
                  : 'Confirm Re-open'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
