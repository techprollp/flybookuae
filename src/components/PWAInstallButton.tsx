import React, { useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './Modal';

export const PWAInstallButton: React.FC<{ variant?: 'sidebar' | 'prominent' }> = ({
  variant = 'sidebar',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'prominent'
            ? 'btn-primary-grad min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm whitespace-nowrap shrink-0'
            : 'w-full min-h-[44px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        Install FlyBook App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'prominent'
              ? 'min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-800 whitespace-nowrap shrink-0'
              : 'w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap'
          }
        >
          <Share2 className="w-4 h-4 shrink-0" />
          Install on iPhone / iPad
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install FlyBook on iOS"
          subtitle="Add to your Home Screen via Safari"
        >
          <ol className="space-y-3 text-sm text-slate-700">
            <li>1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</li>
            <li>2. Scroll down and select <strong>Add to Home Screen</strong>.</li>
            <li>3. Tap <strong>Add</strong> in the upper right corner to launch FlyBook standalone.</li>
          </ol>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold"
          >
            Got it
          </button>
        </Modal>
      </>
    );
  }

  return null;
};
