import React from 'react';
import { CheckCircle2, Laptop, Smartphone, Wifi, WifiOff } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const InstallAppPage: React.FC = () => {
  const { isInstallable, isInstalled, swActive } = usePWAInstall();
  const isOnline = useOnlineStatus();

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Install FlyBook App
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Install FlyBook directly onto your Android home screen or Windows/macOS desktop for standalone full-screen operation.
          </p>
        </div>
        <PWAInstallButton variant="prominent" />
      </div>

      {/* Live Environment Checks */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Display Mode</div>
          <div className="mt-1.5 font-semibold text-sm text-slate-900 flex items-center gap-2">
            <CheckCircle2
              className={`w-4 h-4 ${isInstalled ? 'text-emerald-600' : 'text-blue-600'}`}
            />
            <span>{isInstalled ? 'Standalone Installed PWA' : 'Browser Tab'}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Service Worker</div>
          <div className="mt-1.5 font-semibold text-sm text-slate-900 flex items-center gap-2">
            <CheckCircle2
              className={`w-4 h-4 ${swActive ? 'text-emerald-600' : 'text-amber-600'}`}
            />
            <span>{swActive ? 'Active & Caching' : isInstallable ? 'Ready to Register' : 'Browser Managed'}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Network Connectivity</div>
          <div className="mt-1.5 font-semibold text-sm text-slate-900 flex items-center gap-2">
            {isOnline ? (
              <>
                <Wifi className="w-4 h-4 text-emerald-600" />
                <span>Online</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-amber-600" />
                <span>Offline Mode</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Platform Guides */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Android &amp; iOS Mobile
            </h2>
          </div>
          <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
            <li>1. On <strong>Android Chrome</strong>, tap <strong>Install FlyBook App</strong> above or open the browser menu (⋮) and choose <strong>Add to Home screen</strong>.</li>
            <li>2. On <strong>iPhone / iPad Safari</strong>, tap the <strong>Share</strong> icon and select <strong>Add to Home Screen</strong>.</li>
            <li>3. Launch FlyBook from your home screen for full-screen standalone access.</li>
          </ol>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <Laptop className="w-5 h-5 text-purple-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Windows &amp; macOS Desktop
            </h2>
          </div>
          <ol className="space-y-2.5 text-sm text-slate-700 leading-relaxed">
            <li>1. Open FlyBook over HTTPS in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>.</li>
            <li>2. Click the <strong>Install FlyBook App</strong> button above or the install icon inside the browser address bar.</li>
            <li>3. Pin FlyBook to your taskbar or dock as an independent desktop window.</li>
          </ol>
        </section>
      </div>
    </div>
  );
};
