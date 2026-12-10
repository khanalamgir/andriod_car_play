import React, { useState } from 'react';
import {
  Upload,
  Download,
  Plus,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type {
  PodcastEpisodeDraft,
  PodcastFeedResponse,
  SpotifyPlaylistTrack,
  YouTubeSearchResult,
} from '../types/media';
import { formatBytes, formatDuration } from '../utils/format';
import { YouTubeVoiceSearch } from './YouTubeVoiceSearch';
import { SpotifyPanel } from './SpotifyPanel';

interface SourcesViewProps {
  isOnline: boolean;
  onUploadFiles: (files: FileList | File[]) => Promise<void>;
  onAddPodcastEpisode: (ep: PodcastEpisodeDraft, downloadOffline: boolean) => Promise<void>;
  onAddYouTubeLink: (url: string) => Promise<{ ok: boolean; error?: string }>;
  onSearchYouTube: (query: string) => Promise<{ results: YouTubeSearchResult[]; error?: string }>;
  onSelectYouTubeResult: (result: YouTubeSearchResult, autoPlay: boolean) => void;
  onAddSpotifyTracks: (
    tracks: SpotifyPlaylistTrack[],
    playlistName: string,
    autoPlayFirst?: boolean
  ) => Promise<void>;
}

type SourceTab = 'youtube' | 'spotify' | 'podcasts' | 'files';

const CURATED_FEEDS = [
  { label: 'NPR News Now', url: 'https://feeds.npr.org/500005/podcast.xml' },
  { label: 'Syntax.fm', url: 'https://feed.syntax.fm/' },
  { label: 'NASA Curious Universe', url: 'https://www.nasa.gov/feeds/podcasts/curious-universe' },
];

export const SourcesView: React.FC<SourcesViewProps> = ({
  isOnline,
  onUploadFiles,
  onAddPodcastEpisode,
  onAddYouTubeLink,
  onSearchYouTube,
  onSelectYouTubeResult,
  onAddSpotifyTracks,
}) => {
  const [tab, setTab] = useState<SourceTab>('youtube');

  const [rssUrl, setRssUrl] = useState('');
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
    setRssLoading(true);
    setRssError(null);

    try {
      const res = await fetch('/api/rss/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRssError(data.error || 'Could not load podcast RSS feed.');
        setFeedData(null);
      } else {
        setFeedData(data as PodcastFeedResponse);
      }
    } catch {
      setRssError('Network error while contacting feed parser.');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">Add Audio</h1>
          <p className="mt-1 text-sm text-slate-400">
            Search YouTube, connect Spotify playlists, download podcasts, or upload files.
          </p>
        </div>

        {/* Clean 4-tab source switcher */}
        <div className="flex items-center gap-1 rounded-xl bg-[#111927] p-1 border border-slate-800/80 self-start overflow-x-auto max-w-full">
          {[
            { id: 'youtube' as SourceTab, label: 'YouTube' },
            { id: 'spotify' as SourceTab, label: 'Spotify' },
            { id: 'podcasts' as SourceTab, label: 'Podcasts' },
            { id: 'files' as SourceTab, label: 'Local Files' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] px-4 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Spotify Playlists Tab */}
      {tab === 'spotify' && (
        <SpotifyPanel
          isOnline={isOnline}
          onAddSpotifyTracks={onAddSpotifyTracks}
        />
      )}

      {/* Tab 1: YouTube Search & Paste Link */}
      {tab === 'youtube' && (
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-800/80 bg-[#111927] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Search YouTube Audio</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Speak or type an audiobook or talk to stream without video
              </p>
            </div>
            <YouTubeVoiceSearch
              isOnline={isOnline}
              onSearchYouTube={onSearchYouTube}
              onSelectResult={onSelectYouTubeResult}
            />
          </section>

          <section className="rounded-2xl border border-slate-800/80 bg-[#111927] p-6 space-y-3">
            <h2 className="text-sm font-semibold text-white">Or Paste a YouTube Link</h2>
            <form onSubmit={handleResolveYouTube} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                aria-label="YouTube video link"
                disabled={!isOnline}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-800 bg-[#0B111C] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={ytLoading || !ytUrl.trim() || !isOnline}
                className="min-h-[44px] px-5 rounded-xl bg-[#1B263B] border border-slate-700 text-xs font-semibold text-white hover:border-cyan-500/60 transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {ytLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Add Link</span>
              </button>
            </form>
            {ytError && (
              <p className="text-xs text-rose-300 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {ytError}
              </p>
            )}
            {ytSuccess && <p className="text-xs text-emerald-400">{ytSuccess}</p>}
          </section>
        </div>
      )}

      {/* Tab 2: Podcast RSS */}
      {tab === 'podcasts' && (
        <section className="rounded-2xl border border-slate-800/80 bg-[#111927] p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-white">Podcast RSS Feeds</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Download episodes straight into your Offline Vault
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {CURATED_FEEDS.map((feed) => (
              <button
                key={feed.url}
                type="button"
                disabled={!isOnline || rssLoading}
                onClick={() => void handleParseFeed(feed.url)}
                className="min-h-[36px] rounded-lg border border-slate-800 bg-[#0B111C] px-3 text-xs text-slate-200 hover:border-cyan-500/60 hover:text-cyan-300 transition-colors disabled:opacity-45 cursor-pointer"
              >
                {feed.label}
              </button>
            ))}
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
              className="flex-1 min-h-[44px] rounded-xl border border-slate-800 bg-[#0B111C] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={rssLoading || !rssUrl.trim() || !isOnline}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer flex items-center justify-center gap-2"
            >
              {rssLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {rssLoading ? 'Loading...' : 'Load Feed'}
            </button>
          </form>

          {rssError && (
            <p className="text-xs text-rose-300 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {rssError}
            </p>
          )}

          {feedData && (
            <div className="space-y-3 pt-2">
              <p className="text-sm font-medium text-white">
                {feedData.showTitle}{' '}
                <span className="text-xs font-normal text-slate-400">
                  · {feedData.episodes.length} episodes
                </span>
              </p>

              <div className="divide-y divide-slate-800/60 max-h-[380px] overflow-y-auto">
                {feedData.episodes.map((ep) => (
                  <div
                    key={ep.id}
                    className="py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-100 truncate">{ep.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {ep.publishedAt}
                        {ep.durationSeconds > 0 && ` · ${formatDuration(ep.durationSeconds)}`}
                        {ep.byteLengthEstimate > 0 && ` · ${formatBytes(ep.byteLengthEstimate)}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onAddPodcastEpisode(ep, false)}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-200 hover:border-slate-500 cursor-pointer"
                      >
                        Queue
                      </button>
                      <button
                        type="button"
                        onClick={() => void onAddPodcastEpisode(ep, true)}
                        className="min-h-[38px] flex items-center gap-1.5 px-3.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Offline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Local Audio Uploads */}
      {tab === 'files' && (
        <section className="rounded-2xl border border-slate-800/80 bg-[#111927] p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white">Local Audio Files</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              MP3, M4A, WAV, OGG, or AAC · Saved directly for offline background playback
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
            className={`flex flex-col items-center justify-center rounded-xl border border-dashed p-10 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-cyan-400 bg-cyan-500/10'
                : 'border-slate-700 bg-[#0B111C] hover:border-cyan-500/60'
            }`}
          >
            <Upload className="w-7 h-7 text-cyan-400 mb-3" />
            <span className="text-sm font-medium text-slate-100">
              Choose audio files or drop them here
            </span>
            <span className="mt-1 text-xs text-slate-400">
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
    </div>
  );
};
