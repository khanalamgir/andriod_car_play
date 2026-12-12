import React from 'react';
import { Pin, Trash2 } from 'lucide-react';
import type { MediaTrack, QuotaSettings, StorageSummary } from '../types/media';
import { formatBytes, formatDuration, formatSourceLabel } from '../utils/format';

interface VaultViewProps {
  tracks: MediaTrack[];
  quotaSettings: QuotaSettings;
  storageSummary: StorageSummary;
  embedded?: boolean;
  onUpdateQuotaSettings: (next: QuotaSettings) => void;
  onTogglePin: (trackId: string) => void;
  onDeleteCachedAudio: (trackId: string) => void;
  onClearUnpinned: () => void;
}

const CAP_OPTIONS = [
  { label: '250 MB', bytes: 250 * 1024 * 1024 },
  { label: '500 MB', bytes: 500 * 1024 * 1024 },
  { label: '1 GB', bytes: 1024 * 1024 * 1024 },
  { label: '2 GB', bytes: 2 * 1024 * 1024 * 1024 },
];

export const VaultView: React.FC<VaultViewProps> = ({
  tracks,
  quotaSettings,
  storageSummary,
  embedded = false,
  onUpdateQuotaSettings,
  onTogglePin,
  onDeleteCachedAudio,
  onClearUnpinned,
}) => {
  const cachedTracks = tracks.filter((t) => t.hasLocalAudioBlob);
  const usedRatio =
    quotaSettings.maxBytes > 0
      ? Math.min(100, Math.round((storageSummary.vaultUsedBytes / quotaSettings.maxBytes) * 100))
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {embedded ? (
            <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Saved on Device (Vault)
            </h2>
          ) : (
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              Offline Vault
            </h1>
          )}
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {formatBytes(storageSummary.vaultUsedBytes)} of {formatBytes(quotaSettings.maxBytes)} used ·{' '}
            {storageSummary.cachedTrackCount} tracks cached
          </p>
        </div>

        <button
          type="button"
          onClick={onClearUnpinned}
          disabled={!cachedTracks.some((t) => !t.pinned)}
          className="min-h-[40px] px-4 rounded-full border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181B20] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:text-rose-600 dark:hover:text-rose-300 hover:border-rose-500/50 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          Clear Unpinned
        </button>
      </div>

      {/* Quota Summary */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#14171B] p-6 space-y-5">
        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-[#242830] overflow-hidden">
            <div
              className={`h-full transition-all duration-300 rounded-full ${
                usedRatio > 90 ? 'bg-amber-400' : 'bg-[#1ED760]'
              }`}
              style={{ width: `${usedRatio}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-zinc-400">
            <span>{usedRatio}% used</span>
            <span>Cap: {formatBytes(quotaSettings.maxBytes)}</span>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-3 border-t border-slate-200 dark:border-white/[0.06]">
          <span className="text-sm text-slate-800 dark:text-zinc-200">Storage Limit</span>
          <div className="flex items-center gap-1 rounded-full bg-slate-100 dark:bg-[#1C2026] p-1 overflow-x-auto">
            {CAP_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() =>
                  onUpdateQuotaSettings({ ...quotaSettings, maxBytes: opt.bytes })
                }
                className={`min-h-[34px] px-3.5 rounded-full text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                  quotaSettings.maxBytes === opt.bytes
                    ? 'bg-[#1ED760] text-[#090B0E] font-semibold'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() =>
              onUpdateQuotaSettings({
                ...quotaSettings,
                autoEvictUnpinned: !quotaSettings.autoEvictUnpinned,
              })
            }
            className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 dark:bg-[#181B20] px-4 py-3.5 text-left hover:bg-slate-200 dark:hover:bg-[#20242B] transition-colors cursor-pointer"
          >
            <span className="text-sm text-slate-800 dark:text-zinc-200">Auto-evict unpinned</span>
            <span
              className={`text-xs font-mono font-semibold ${
                quotaSettings.autoEvictUnpinned
                  ? 'text-emerald-600 dark:text-[#1ED760]'
                  : 'text-slate-400 dark:text-zinc-500'
              }`}
            >
              {quotaSettings.autoEvictUnpinned ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateQuotaSettings({
                ...quotaSettings,
                offlineOnlyMode: !quotaSettings.offlineOnlyMode,
              })
            }
            className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 dark:bg-[#181B20] px-4 py-3.5 text-left hover:bg-slate-200 dark:hover:bg-[#20242B] transition-colors cursor-pointer"
          >
            <span className="text-sm text-slate-800 dark:text-zinc-200">Offline-only filter</span>
            <span
              className={`text-xs font-mono font-semibold ${
                quotaSettings.offlineOnlyMode
                  ? 'text-emerald-600 dark:text-[#1ED760]'
                  : 'text-slate-400 dark:text-zinc-500'
              }`}
            >
              {quotaSettings.offlineOnlyMode ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </section>

      {/* Cached Tracks List */}
      {cachedTracks.length > 0 && (
        <div className="divide-y divide-slate-200 dark:divide-white/[0.06] rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#14171B] px-3">
          {cachedTracks.map((track) => (
            <div key={track.id} className="py-3.5 px-2 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{track.title}</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {formatSourceLabel(track.sourceType)} · {formatDuration(track.durationSeconds)} ·{' '}
                  <span className="font-mono text-slate-700 dark:text-zinc-200">{formatBytes(track.byteSize)}</span>
                  {track.pinned && ' · Pinned'}
                </p>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onTogglePin(track.id)}
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                    track.pinned
                      ? 'text-emerald-600 dark:text-[#1ED760]'
                      : 'text-slate-400 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title={track.pinned ? 'Unpin' : 'Pin'}
                  aria-label={track.pinned ? `Unpin ${track.title}` : `Pin ${track.title}`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCachedAudio(track.id)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-400 dark:text-zinc-500 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer"
                  title="Delete offline copy"
                  aria-label={`Delete offline copy of ${track.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
