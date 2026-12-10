import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  onLaunchCarMode?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ onLaunchCarMode }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return onLaunchCarMode ? (
      <button
        type="button"
        onClick={onLaunchCarMode}
        className="min-h-[40px] px-5 py-2 rounded-full bg-[#33CCFF] text-[#090B0E] font-semibold text-xs hover:bg-[#5CD6FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        Drive Mode
      </button>
    ) : null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[40px] flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-semibold text-[#090B0E] hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="min-h-[40px] flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#090B0E] hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Smartphone className="w-3.5 h-3.5" />
        <span>{isIOS ? 'Get App' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#181B20] border border-white/10 p-6 text-zinc-100 shadow-2xl">
            <div className="flex items-center justify-between gap-4">
              <h3 id="install-dialog-title" className="text-lg font-semibold font-display">
                {isIOS ? 'Install on iPhone or iPad' : 'Install on Android Phone'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-zinc-300 leading-relaxed list-decimal list-inside">
                <li>Tap the Share button in Safari&apos;s toolbar.</li>
                <li>Scroll down and choose Add to Home Screen.</li>
                <li>Open DriveCast from your home screen for full-screen driving playback.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-zinc-300 leading-relaxed list-decimal list-inside">
                <li>Open this page in Chrome on your Android phone.</li>
                <li>Tap the browser menu icon and choose Install app (or Add to Home screen).</li>
                <li>Launch DriveCast from your Android launcher for background Media Session controls.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-full bg-[#1ED760] text-[#090B0E] font-semibold text-sm hover:bg-[#3BE477] transition-colors cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
