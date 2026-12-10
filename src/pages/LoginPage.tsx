import React, { useState } from 'react';
import { CheckCircle2, Clock, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from '../components/PWAInstallButton';

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, authError, firebaseUser, profile, isActiveStaff, logout } = useAuth();
  const [busy, setBusy] = useState(false);

  const handleSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  // Pending activation screen if signed in but not yet activated by an Admin
  if (firebaseUser && profile && !isActiveStaff) {
    return (
      <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
            <Clock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Account Pending Activation</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Your sign-in for <span className="font-semibold text-slate-900">{profile.email}</span> is registered.
            An administrator needs to activate your operator access and assign your page permissions in Users &amp; Perms.
          </p>
          <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 font-mono break-all">
            Operator ID: {profile.uid}
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-6 w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6fb] flex items-center justify-center p-4">
      <div className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-2 bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        {/* Brand Visual Panel */}
        <div className="hero-gradient p-7 sm:p-10 text-white flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <img src="/icon.svg" alt="FlyBook" className="w-10 h-10 rounded-xl bg-white/10" />
              <span className="font-display text-2xl font-extrabold tracking-tight">FlyBook</span>
            </div>
            <h1 className="mt-8 text-2xl sm:text-3xl font-extrabold leading-tight" style={{ textWrap: 'balance' }}>
              Financial &amp; Operations Day-Book
            </h1>
            <p className="mt-3 text-sm text-white/85 leading-relaxed">
              Manage daily debit-credit bills, coins, multi-line notes, member remainder balances, cash denomination, and branch reports in one installable workspace.
            </p>
          </div>

          <ul className="mt-8 space-y-2.5 text-xs sm:text-sm text-white/90">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
              <span>Day Open / Close state control with admin verification</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
              <span>Branch-grouped PDF, Excel &amp; ABOVE 10K JPEG reports</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
              <span>Responsive PWA installable on Android &amp; Desktop</span>
            </li>
          </ul>
        </div>

        {/* Sign-in Action Panel */}
        <div className="p-7 sm:p-10 flex flex-col justify-center">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 mb-2">
            <ShieldCheck className="w-4 h-4" />
            <span>Authenticated Workspace</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Sign in to FlyBook</h2>
          <p className="mt-2 text-sm text-slate-600">
            Use your Google account to access your branch ledger and role-based modules.
          </p>

          {authError && (
            <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSignIn()}
            className="mt-6 w-full min-h-[48px] px-5 py-3 rounded-xl btn-primary-grad text-sm font-semibold inline-flex items-center justify-center gap-3 shadow-sm disabled:opacity-60"
          >
            <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Install on phone or desktop</span>
            <PWAInstallButton variant="prominent" />
          </div>
        </div>
      </div>
    </div>
  );
};
