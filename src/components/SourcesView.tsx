import React, { useEffect, useState } from 'react';
import {
  Upload,
  Download,
  Plus,
  Loader2,
  AlertCircle,
  Radio,
  Music,
  Headphones,
  ChevronRight,
} from 'lucide-react';
import type {
  MediaTrack,
  PodcastEpisodeDraft,
  PodcastFeedResponse,
  QuotaSettings,
  SourceTab,
  SpotifyPlaylistTrack,
  StorageSummary,
  YouTubeSearchResult,
} from '../types/media';
import { loadPodcastFeed } from '../services/onlineSources';
import { formatBytes, formatDuration } from '../utils/format';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';
import { SpotifyPanel, type SpotifyAuthState } from './SpotifyPanel';
import { VaultView } from './VaultView';

interface SourcesViewProps {
  isOnline: boolean;
  initialTab?: SourceTab;
  tracks: MediaTrack[];
  quotaSettings: QuotaSettings;
  storageSummary: StorageSummary;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onAddPodcastEpisode: (ep: PodcastEpisodeDraft, downloadOffline: boolean) => Promise<void>;
  onAddYouTubeLink: (url: string) => Promise<{ ok: boolean; error?: string }>;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
  onSpotifyAuthChange?: (auth: SpotifyAuthState) => void;
  onAddSpotifyTracks: (
    tracks: SpotifyPlaylistTrack[],
    playlistName: string,
    autoPlayFirst?: boolean
  ) => Promise<void>;
  onUpdateQuotaSettings: (next: QuotaSettings) => void;
  onTogglePin: (trackId: string) => void;
  onDeleteCachedAudio: (trackId: string) => void;
  onClearUnpinned: () => void;
}

interface SuggestedPodcast {
  title: string;
  meta: string;
  url: string;
  accent: string;
}

const TOP_SUGGESTED_PODCASTS: SuggestedPodcast[] = [
  {
    title: 'NPR News Now',
    meta: 'News · Hourly',
    url: 'https://feeds.npr.org/500005/podcast.xml',
    accent: 'bg-gradient-to-br from-[#3d8bff] to-[#1f4fd8]',
  },
  {
    title: "NASA's Curious Universe",
    meta: 'Science · Space',
    url: 'https://www.nasa.gov/feeds/podcasts/curious-universe',
    accent: 'bg-gradient-to-br from-[#7b5cff] to-[#2bb3ff]',
  },
  {
    title: 'BBC Global News',
    meta: 'World · Daily',
    url: 'https://podcasts.files.bbci.co.uk/p02nq0gn.rss',
    accent: 'bg-gradient-to-br from-[#ffb443] to-[#f0561a]',
  },
  {
    title: 'NPR Planet Money',
    meta: 'Economics · Stories',
    url: 'https://feeds.npr.org/510289/podcast.xml',
    accent: 'bg-gradient-to-br from-[#2fe08a] to-[#0f9e74]',
  },
  {
    title: 'Darknet Diaries',
    meta: 'Tech · Cybersecurity',
    url: 'https://podcast.darknetdiaries.com',
    accent: 'bg-gradient-to-br from-[#ff4b6e] to-[#8a1fd8]',
  },
];

export const SourcesView: React.FC<SourcesViewProps> = ({
  isOnline,
  initialTab = 'podcasts',
  tracks,
  quotaSettings,
  storageSummary,
  onUploadFiles,
  onAddPodcastEpisode,
  onAddYouTubeLink,
  onSearchYouTube,
  onSelectYouTubeResult,
  onSpotifyAuthChange,
  onAddSpotifyTracks,
  onUpdateQuotaSettings,
  onTogglePin,
  onDeleteCachedAudio,
  onClearUnpinned,
}) => {
  const [tab, setTab] = useState<SourceTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const [rssUrl, setRssUrl] = useState('');
  const [activeFeedUrl, setActiveFeedUrl] = useState<string | null>(null);
  const [rssLoading, setRssLoading] = useState(false);
  const [rssError, setRssError] = useState<string | null>(null);
  const [feedData, setFeedData] = useState<PodcastFeedResponse | null>(null);

  const [ytUrl, setYtUrl] = useState('');
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytSuccess, setYtSuccess] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState(false);

  const handleParseFeed = async (targetUrl?: string) => {
    const cleanUrl = (targetUrl ?? rssUrl).trim();
    if (!cleanUrl) return;
    setRssUrl(cleanUrl);
    setActiveFeedUrl(cleanUrl);
    setRssLoading(true);
    setRssError(null);

    try {
      const data = await loadPodcastFeed(cleanUrl);
      setFeedData(data as PodcastFeedResponse);
    } catch (err) {
      setRssError(err instanceof Error ? err.message : 'Could not load this podcast feed.');
      setFeedData(null);
    } finally {
      setRssLoading(false);
    }
  };

  const handleResolveYouTube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytUrl.trim()) return;
    setYtLoading(true);
    setYtError(null);
    setYtSuccess(null);

    const result = await onAddYouTubeLink(ytUrl.trim());
    if (result.ok) {
      setYtUrl('');
      setYtSuccess('Added to your queue.');
    } else {
      setYtError(result.error || 'Could not resolve YouTube URL.');
    }
    setYtLoading(false);
  };

  const sourceTiles: {
    id: SourceTab;
    label: string;
    subtitle: string;
    Icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }[] = [
    {
      id: 'podcasts',
      label: 'Podcasts',
      subtitle: 'Top shows & RSS feeds',
      Icon: Radio,
      accent: 'bg-gradient-to-br from-src-podcast to-[#7328cc]',
    },
    {
      id: 'spotify',
      label: 'Spotify',
      subtitle: 'Connect your playlists',
      Icon: Music,
      accent: 'bg-gradient-to-br from-src-spotify to-[#0c9e47]',
    },
    {
      id: 'youtube',
      label: 'YouTube',
      subtitle: 'Voice search & links',
      Icon: Headphones,
      accent: 'bg-gradient-to-br from-src-youtube to-[#b91c1c]',
    },
    {
      id: 'files',
      label: 'Local Files',
      subtitle: 'Save audio to device',
      Icon: Upload,
      accent: 'bg-gradient-to-br from-src-upload to-[#d97706]',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight text-balance">
          Library &amp; Vault
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          Add podcasts, Spotify playlists, YouTube audio, or local files and manage device storage
        </p>
      </div>

      {/* Source Tabs Grid (optimized gradient left blocks + Light/Dark surfaces) */}
      <section aria-label="Audio sources" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {sourceTiles.map(({ id, label, subtitle, Icon, accent }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-3 rounded-xl border border-slate-200 dark:border-white/[0.06] overflow-hidden pr-3 text-left transition-colors cursor-pointer min-h-[60px] ${
                active
                  ? 'bg-white dark:bg-[#191F38] ring-1 ring-slate-900/30 dark:ring-white/30'
                  : 'bg-white dark:bg-[#121628] hover:bg-slate-50 dark:hover:bg-[#181E35]'
              }`}
            >
              <div className={`w-[56px] sm:w-[60px] h-[60px] ${accent} shrink-0 flex items-center justify-center`}>
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0 flex-1 py-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{label}</p>
                <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">{subtitle}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Option 1: Podcasts + Top 5 Suggested Shows */}
      {tab === 'podcasts' && (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Top Suggested Podcasts
              </h2>
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                Tap a show to browse or save offline
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TOP_SUGGESTED_PODCASTS.map((podcast) => {
                const isSelected = activeFeedUrl === podcast.url;
                const isLoadingThis = rssLoading && isSelected;
                return (
                  <button
                    key={podcast.url}
                    type="button"
                    disabled={!isOnline || rssLoading}
                    onClick={() => void handleParseFeed(podcast.url)}
                    className={`group flex items-center gap-3 rounded-xl border border-slate-200 dark:border-white/[0.06] overflow-hidden pr-3 text-left transition-colors cursor-pointer min-h-[60px] disabled:opacity-50 ${
                      isSelected
                        ? 'bg-white dark:bg-[#1B213C] ring-1 ring-accent'
                        : 'bg-white dark:bg-[#121628] hover:bg-slate-50 dark:hover:bg-[#181E35]'
                    }`}
                  >
                    <div className={`w-[56px] h-[60px] ${podcast.accent} shrink-0 flex items-center justify-center`}>
                      {isLoadingThis ? (
                        <Loader2 className="w-5 h-5 animate-spin text-white" />
                      ) : (
                        <Radio className="w-5 h-5 text-white" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 py-1">
                      <p
                        className={`text-sm font-semibold truncate ${
                          isSelected ? 'text-slate-900 dark:text-accent' : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {podcast.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 truncate mt-0.5">
                        {podcast.meta}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500 group-hover:text-slate-800 dark:group-hover:text-white shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Custom RSS Feed
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Paste any podcast RSS XML link to queue episodes or save them to device
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleParseFeed();
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="url"
                value={rssUrl}
                onChange={(e) => setRssUrl(e.target.value)}
                placeholder="https://example.com/podcast/feed.xml"
                aria-label="Podcast RSS feed URL"
                disabled={!isOnline}
                className="flex-1 min-h-[44px] rounded-full border border-slate-300 dark:border-white/[0.08] bg-slate-50 dark:bg-[#151A2F] px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-accent disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={rssLoading || !rssUrl.trim() || !isOnline}
                className="min-h-[44px] px-6 rounded-full bg-accent text-[#070911] font-semibold text-xs hover:bg-accent-hi transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer flex items-center justify-center gap-2"
              >
                {rssLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {rssLoading ? 'Loading...' : 'Load Feed'}
              </button>
            </form>

            {rssError && (
              <p className="text-xs text-rose-600 dark:text-rose-300 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {rssError}
              </p>
            )}

            {feedData && (
              <div className="space-y-3 pt-2">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {feedData.showTitle}{' '}
                  <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">
                    · {feedData.episodes.length} episodes
                  </span>
                </p>

                <div className="divide-y divide-slate-200 dark:divide-white/[0.06] max-h-[380px] overflow-y-auto">
                  {feedData.episodes.map((ep) => (
                    <div
                      key={ep.id}
                      className="py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {ep.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                          {ep.publishedAt}
                          {ep.durationSeconds > 0 && ` · ${formatDuration(ep.durationSeconds)}`}
                          {ep.byteLengthEstimate > 0 && ` · ${formatBytes(ep.byteLengthEstimate)}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void onAddPodcastEpisode(ep, false)}
                          className="min-h-[36px] px-4 rounded-full border border-slate-300 dark:border-white/15 text-xs text-slate-700 dark:text-zinc-200 hover:border-slate-400 dark:hover:border-white/40 cursor-pointer"
                        >
                          Queue
                        </button>
                        <button
                          type="button"
                          onClick={() => void onAddPodcastEpisode(ep, true)}
                          className="min-h-[36px] flex items-center gap-1.5 px-4 rounded-full bg-accent text-[#070911] text-xs font-semibold hover:bg-accent-hi cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Save Offline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Option 2: Spotify Playlists */}
      {tab === 'spotify' && (
        <SpotifyPanel
          isOnline={isOnline}
          onAuthChange={onSpotifyAuthChange}
          onAddSpotifyTracks={onAddSpotifyTracks}
        />
      )}

      {/* Option 3: YouTube Search & Paste Link */}
      {tab === 'youtube' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Search YouTube Audio
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Speak or type an audiobook or talk to stream without watching video
              </p>
            </div>
            <YouTubeVoiceSearch
              isOnline={isOnline}
              onSearchYouTube={onSearchYouTube}
              onSelectResult={onSelectYouTubeResult}
            />
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Or Paste a YouTube Link
            </h2>
            <form onSubmit={handleResolveYouTube} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                aria-label="YouTube video link"
                disabled={!isOnline}
                className="flex-1 min-h-[44px] rounded-full border border-slate-300 dark:border-white/[0.08] bg-slate-50 dark:bg-[#151A2F] px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-accent-2 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={ytLoading || !ytUrl.trim() || !isOnline}
                className="min-h-[44px] px-5 rounded-full bg-slate-900 dark:bg-white text-xs font-semibold text-white dark:text-[#070911] hover:bg-slate-800 dark:hover:bg-zinc-200 transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {ytLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Add Link</span>
              </button>
            </form>
            {ytError && (
              <p className="text-xs text-rose-600 dark:text-rose-300 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {ytError}
              </p>
            )}
            {ytSuccess && <p className="text-xs text-emerald-600 dark:text-accent">{ytSuccess}</p>}
          </section>
        </div>
      )}

      {/* Option 4: Local Audio Uploads */}
      {tab === 'files' && (
        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#0F1322] p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Local Audio Files
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              MP3, M4A, WAV, OGG, or AAC · Saved directly to your device Vault for offline playback
            </p>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                void onUploadFiles(e.dataTransfer.files);
              }
            }}
            className={`flex flex-col items-center justify-center rounded-2xl border border-dashed p-10 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-accent bg-accent/10'
                : 'border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#121628] hover:border-slate-400 dark:hover:border-white/35'
            }`}
          >
            <Upload className="w-7 h-7 text-slate-700 dark:text-accent mb-3" />
            <span className="text-sm font-medium text-slate-900 dark:text-white">
              Choose audio files or drop them here
            </span>
            <span className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              Plays with lock-screen &amp; steering-wheel controls even without signal
            </span>
            <input
              type="file"
              multiple
              accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void onUploadFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </label>
        </section>
      )}

      {/* Merged Device Offline Vault Section on Same Screen */}
      <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08]">
        <VaultView
          tracks={tracks}
          quotaSettings={quotaSettings}
          storageSummary={storageSummary}
          embedded
          onUpdateQuotaSettings={onUpdateQuotaSettings}
          onTogglePin={onTogglePin}
          onDeleteCachedAudio={onDeleteCachedAudio}
          onClearUnpinned={onClearUnpinned}
        />
      </div>
    </div>
  );
};
