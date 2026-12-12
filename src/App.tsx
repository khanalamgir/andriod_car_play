import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  ListMusic,
  Library,
  CarFront,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import type {
  AppView,
  MediaSessionEventEntry,
  MediaTrack,
  PodcastEpisodeDraft,
  QuotaSettings,
  SourceTab,
  SpotifyPlaylistTrack,
  StorageSummary,
  ThemePreference,
  YouTubeSearchResult,
} from './types/media';
import { STARTER_TRACK_SEEDS, synthesizeAmbientTrackWav } from './services/audioSynth';
import {
  deleteAudioBlob,
  deleteTrackRecord,
  enforceQuotaBeforeSave,
  getAllTracks,
  getAudioBlob,
  getQuotaSettings,
  getStorageSummary,
  isSafeMediaUrl,
  saveAudioBlob,
  saveQuotaSettings,
  saveTrack,
  validateUploadedAudioFile,
} from './services/vaultDb';
import {
  bindMediaSessionHandlers,
  syncMediaSessionMetadata,
  syncMediaSessionPlaybackState,
  syncMediaSessionPosition,
} from './services/mediaSession';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { apiFetch, apiUrl, setStoredNativeSession } from './utils/apiUrl';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { formatDuration, formatSourceLabel } from './utils/format';
import { CoverArt } from './components/CoverArt';
import { OfflineIndicator } from './components/OfflineIndicator';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { YouTubePlayerBridge } from './components/YouTubePlayerBridge';
import { SpotifyPlayerBridge, type SpotifyPlaybackMode } from './components/SpotifyPlayerBridge';
import type { SpotifyAuthState } from './components/SpotifyPanel';

// Secondary screens are split out of the start-up bundle and loaded on first use.
const SourcesView = lazy(() => import('./components/SourcesView').then((m) => ({ default: m.SourcesView })));
const CarModeView = lazy(() => import('./components/CarModeView').then((m) => ({ default: m.CarModeView })));
const AndroidAutoSim = lazy(() => import('./components/AndroidAutoSim').then((m) => ({ default: m.AndroidAutoSim })));

const THEME_STORAGE_KEY = 'drivecast_theme_mode';

const SPEED_STEPS = [1.0, 1.25, 1.5, 2.0];

interface ToastState {
  id: number;
  kind: 'info' | 'warning';
  message: string;
}

function readAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const tempAudio = document.createElement('audio');
    const url = URL.createObjectURL(blob);
    tempAudio.preload = 'metadata';
    tempAudio.onloadedmetadata = () => {
      const dur = Number.isFinite(tempAudio.duration) ? Math.round(tempAudio.duration) : 0;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    tempAudio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    tempAudio.src = url;
  });
}

function ViewLoading({ fullscreen = false }: { fullscreen?: boolean }) {
  return (
    <div
      role="status"
      className={
        fullscreen
          ? 'fixed inset-0 z-50 grid place-items-center bg-[#F4F6F9] dark:bg-[#090B0E] text-slate-500 dark:text-[#A7B0BC]'
          : 'grid min-h-[240px] place-items-center text-slate-500 dark:text-[#A7B0BC]'
      }
    >
      Loading…
    </div>
  );
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [view, setView] = useState<AppView>('home');
  const [librarySourceTab, setLibrarySourceTab] = useState<SourceTab>('podcasts');
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    if (typeof window === 'undefined') return 'auto';
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'auto' || saved === 'light' || saved === 'dark' || saved === 'dim') {
      return saved;
    }
    return 'auto';
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' | 'dim' = useMemo(() => {
    if (themePreference === 'auto') {
      return systemPrefersDark ? 'dark' : 'light';
    }
    return themePreference;
  }, [themePreference, systemPrefersDark]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme !== 'light');
    root.classList.toggle('dim', resolvedTheme === 'dim');
    root.style.colorScheme = resolvedTheme === 'light' ? 'light' : 'dark';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        resolvedTheme === 'light' ? '#F4F6F9' : resolvedTheme === 'dim' ? '#040507' : '#090B0E'
      );
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // ignore storage errors
    }
  }, [themePreference, resolvedTheme]);

  const [tracks, setTracks] = useState<MediaTrack[]>([]);
  const [quotaSettings, setQuotaSettings] = useState<QuotaSettings>({
    maxBytes: 500 * 1024 * 1024,
    autoEvictUnpinned: true,
    offlineOnlyMode: false,
  });
  const [storageSummary, setStorageSummary] = useState<StorageSummary>({
    vaultUsedBytes: 0,
    cachedTrackCount: 0,
    browserUsageBytes: null,
    browserQuotaBytes: null,
  });

  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [ytSeekTarget, setYtSeekTarget] = useState<number | null>(null);
  const [spSeekTarget, setSpSeekTarget] = useState<number | null>(null);
  const [spotifyAuth, setSpotifyAuth] = useState<SpotifyAuthState>({
    connected: false,
    hasStreamingScope: false,
    canStreamFullTracks: false,
  });
  const [spotifyMode, setSpotifyMode] = useState<SpotifyPlaybackMode>('none');
  const [showSpotifyCard, setShowSpotifyCard] = useState(false);
  const [failedSpotifyPreviewId, setFailedSpotifyPreviewId] = useState<string | null>(null);
  const [mediaEvents, setMediaEvents] = useState<MediaSessionEventEntry[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const tracksRef = useRef<MediaTrack[]>(tracks);
  tracksRef.current = tracks;

  const showToast = useCallback((message: string, kind: 'info' | 'warning' = 'info') => {
    const id = Date.now();
    setToast({ id, kind, message });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4200);
  }, []);

  const pushMediaEvent = useCallback(
    (action: string, source: 'hardware' | 'simulator' | 'player', detail: string) => {
      setMediaEvents((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          action,
          source,
          detail,
          timestamp: Date.now(),
        },
        ...prev.slice(0, 24),
      ]);
    },
    []
  );

  const refreshStorageSummary = useCallback(async (currentTracks: MediaTrack[]) => {
    const summary = await getStorageSummary(currentTracks);
    setStorageSummary(summary);
  }, []);

  // Bootstrapping IndexedDB tracks & starter offline audio
  useEffect(() => {
    let cancelled = false;

    async function initVault() {
      const [storedTracks, storedSettings] = await Promise.all([
        getAllTracks(),
        getQuotaSettings(),
      ]);

      let nextTracks = storedTracks;
      if (nextTracks.length === 0) {
        const seeded: MediaTrack[] = [];
        for (let i = 0; i < STARTER_TRACK_SEEDS.length; i++) {
          const seed = STARTER_TRACK_SEEDS[i];
          const wavBlob = synthesizeAmbientTrackWav(seed.chords, seed.durationSeconds, seed.pulseHz);
          await saveAudioBlob(seed.id, wavBlob);
          const track: MediaTrack = {
            id: seed.id,
            sourceType: 'starter',
            title: seed.title,
            creator: seed.creator,
            collection: seed.collection,
            durationSeconds: seed.durationSeconds,
            artworkUrl: seed.artworkUrl,
            offlineStatus: 'cached',
            byteSize: wavBlob.size,
            pinned: i === 0,
            addedAt: Date.now() - (STARTER_TRACK_SEEDS.length - i) * 1000,
            resumeAtSeconds: 0,
            hasLocalAudioBlob: true,
            description: seed.description,
          };
          await saveTrack(track);
          seeded.push(track);
        }
        nextTracks = seeded.sort((a, b) => b.addedAt - a.addedAt);
      }

      if (cancelled) return;
      setTracks(nextTracks);
      setQuotaSettings(storedSettings);
      if (nextTracks.length > 0) {
        setActiveTrackId(nextTracks[0].id);
        setDuration(nextTracks[0].durationSeconds);
      }
      await refreshStorageSummary(nextTracks);
    }

    void initVault();

    return () => {
      cancelled = true;
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, [refreshStorageSummary]);

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    void apiFetch('/api/auth/status')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            connected?: boolean;
            hasStreamingScope?: boolean;
            canStreamFullTracks?: boolean;
          } | null
        ) => {
          if (cancelled || !data) return;
          const connected = Boolean(data.connected);
          if (!connected) setStoredNativeSession(null);
          setSpotifyAuth({
            connected,
            hasStreamingScope: Boolean(data.hasStreamingScope),
            canStreamFullTracks: Boolean(data.canStreamFullTracks),
          });
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  useEffect(() => {
    setFailedSpotifyPreviewId(null);
    setShowSpotifyCard(false);
    setSpSeekTarget(null);
  }, [activeTrackId]);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) || null,
    [tracks, activeTrackId]
  );

  const isYouTubeOnlineMode = Boolean(
    activeTrack && activeTrack.sourceType === 'youtube' && !activeTrack.hasLocalAudioBlob
  );

  const isSpotifyBridgeMode = Boolean(
    activeTrack &&
      activeTrack.sourceType === 'spotify' &&
      !activeTrack.hasLocalAudioBlob &&
      activeTrack.spotifyTrackId &&
      (spotifyAuth.canStreamFullTracks ||
        !activeTrack.remoteAudioUrl ||
        failedSpotifyPreviewId === activeTrack.id)
  );

  // Load selected track source into <audio> when activeTrackId changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!activeTrack) {
      audio.pause();
      audio.removeAttribute('src');
      return;
    }

    syncMediaSessionMetadata(activeTrack);

    if (isYouTubeOnlineMode || isSpotifyBridgeMode) {
      audio.pause();
      audio.removeAttribute('src');
      setCurrentTime(0);
      setDuration(activeTrack.durationSeconds || 0);
      return;
    }

    let cancelled = false;

    async function loadAudioSource() {
      if (!activeTrack || !audio) return;
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }

      if (activeTrack.hasLocalAudioBlob) {
        const blob = await getAudioBlob(activeTrack.id);
        if (cancelled) return;
        if (blob) {
          const objUrl = URL.createObjectURL(blob);
          activeObjectUrlRef.current = objUrl;
          audio.src = objUrl;
          audio.playbackRate = playbackRate;
          if (activeTrack.resumeAtSeconds > 0 && activeTrack.resumeAtSeconds < activeTrack.durationSeconds - 2) {
            audio.currentTime = activeTrack.resumeAtSeconds;
          }
          if (isPlaying) {
            void audio.play().catch(() => setIsPlaying(false));
          }
          return;
        }
      }

      if (activeTrack.remoteAudioUrl && isSafeMediaUrl(activeTrack.remoteAudioUrl)) {
        audio.src =
          activeTrack.sourceType === 'spotify'
            ? activeTrack.remoteAudioUrl
            : apiUrl(`/api/audio/proxy?url=${encodeURIComponent(activeTrack.remoteAudioUrl)}`);
        audio.playbackRate = playbackRate;
        if (isPlaying) {
          void audio.play().catch(() => setIsPlaying(false));
        }
      }
    }

    void loadAudioSource();

    return () => {
      cancelled = true;
    };
  }, [activeTrackId, activeTrack?.hasLocalAudioBlob, isYouTubeOnlineMode, isSpotifyBridgeMode]);

  // Sync play/pause & speed to <audio>
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || isYouTubeOnlineMode || isSpotifyBridgeMode) return;
    audio.playbackRate = playbackRate;
    if (isPlaying && audio.src) {
      void audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, [isPlaying, playbackRate, isYouTubeOnlineMode, isSpotifyBridgeMode]);

  useEffect(() => {
    syncMediaSessionPlaybackState(isPlaying, Boolean(activeTrack));
  }, [isPlaying, activeTrack]);

  useEffect(() => {
    syncMediaSessionPosition(duration, currentTime, playbackRate);
  }, [duration, currentTime, playbackRate]);

  const selectAndPlayTrack = useCallback(
    (track: MediaTrack) => {
      if (!isOnline && !track.hasLocalAudioBlob) {
        showToast('This item requires an internet connection. Play an offline cached track instead.', 'warning');
        return;
      }
      if (track.id === activeTrackId) {
        setIsPlaying((p) => !p);
        return;
      }
      setActiveTrackId(track.id);
      setCurrentTime(track.resumeAtSeconds || 0);
      setDuration(track.durationSeconds || 0);
      setIsPlaying(true);
      pushMediaEvent('loadTrack', 'player', track.title);
    },
    [activeTrackId, isOnline, pushMediaEvent, showToast]
  );

  const playNextTrack = useCallback(
    (source: 'hardware' | 'simulator' | 'player' = 'player') => {
      const list = tracksRef.current.filter((t) =>
        (!quotaSettings.offlineOnlyMode && isOnline) || t.hasLocalAudioBlob
      );
      if (list.length === 0) return;
      const idx = list.findIndex((t) => t.id === activeTrackId);
      const next = list[(idx + 1) % list.length];
      setActiveTrackId(next.id);
      setCurrentTime(0);
      setDuration(next.durationSeconds || 0);
      setIsPlaying(true);
      pushMediaEvent('nexttrack', source, next.title);
    },
    [activeTrackId, isOnline, pushMediaEvent, quotaSettings.offlineOnlyMode]
  );

  const playPrevTrack = useCallback(
    (source: 'hardware' | 'simulator' | 'player' = 'player') => {
      const list = tracksRef.current.filter((t) =>
        (!quotaSettings.offlineOnlyMode && isOnline) || t.hasLocalAudioBlob
      );
      if (list.length === 0) return;
      const idx = list.findIndex((t) => t.id === activeTrackId);
      const prev = list[(idx - 1 + list.length) % list.length];
      setActiveTrackId(prev.id);
      setCurrentTime(0);
      setDuration(prev.durationSeconds || 0);
      setIsPlaying(true);
      pushMediaEvent('previoustrack', source, prev.title);
    },
    [activeTrackId, isOnline, pushMediaEvent, quotaSettings.offlineOnlyMode]
  );

  const seekToTime = useCallback(
    (timeSeconds: number, source: 'hardware' | 'simulator' | 'player' = 'player') => {
      const clamped = Math.max(0, Math.min(timeSeconds, duration || timeSeconds));
      setCurrentTime(clamped);
      if (isYouTubeOnlineMode) {
        setYtSeekTarget(clamped);
      } else if (isSpotifyBridgeMode) {
        setSpSeekTarget(clamped);
      } else if (audioRef.current) {
        audioRef.current.currentTime = clamped;
      }
      pushMediaEvent('seekto', source, `${formatDuration(clamped)}`);
    },
    [duration, isSpotifyBridgeMode, isYouTubeOnlineMode, pushMediaEvent]
  );

  const seekRelative = useCallback(
    (deltaSeconds: number, source: 'hardware' | 'simulator' | 'player' = 'player') => {
      const target = Math.max(0, Math.min(currentTime + deltaSeconds, duration || currentTime + deltaSeconds));
      seekToTime(target, source);
    },
    [currentTime, duration, seekToTime]
  );

  const togglePlay = useCallback(
    (source: 'hardware' | 'simulator' | 'player' = 'player') => {
      if (!activeTrack) return;
      setIsPlaying((prev) => {
        const next = !prev;
        pushMediaEvent(next ? 'play' : 'pause', source, activeTrack.title);
        return next;
      });
    },
    [activeTrack, pushMediaEvent]
  );

  const cycleSpeed = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = SPEED_STEPS.indexOf(prev);
      const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
      showToast(`Playback speed set to ${next}x`);
      return next;
    });
  }, [showToast]);

  // Android back button: leave the current screen first; on the home screen,
  // send the app to the background instead of closing it so audio keeps playing.
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = CapacitorApp.addListener('backButton', () => {
      if (viewRef.current !== 'home') setView('home');
      else void CapacitorApp.minimizeApp();
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }, []);

  // Hardware / lock-screen / car media buttons. Handlers are registered once and
  // read the latest callbacks through a ref, so track changes don't re-register
  // eight handlers across the native bridge.
  const mediaKeyHandlersRef = useRef<Parameters<typeof bindMediaSessionHandlers>[0] | null>(null);
  mediaKeyHandlersRef.current = {
    onPlay: () => {
      setIsPlaying(true);
      pushMediaEvent('play', 'hardware', activeTrack?.title || 'Media Key');
    },
    onPause: () => {
      setIsPlaying(false);
      pushMediaEvent('pause', 'hardware', activeTrack?.title || 'Media Key');
    },
    onStop: () => {
      setIsPlaying(false);
      pushMediaEvent('stop', 'hardware', 'Stopped');
    },
    onPreviousTrack: () => playPrevTrack('hardware'),
    onNextTrack: () => playNextTrack('hardware'),
    onSeekBackward: (offset) => seekRelative(-offset, 'hardware'),
    onSeekForward: (offset) => seekRelative(offset, 'hardware'),
    onSeekTo: (time) => seekToTime(time, 'hardware'),
  };
  useEffect(() => {
    const h = () => mediaKeyHandlersRef.current!;
    return bindMediaSessionHandlers({
      onPlay: () => h().onPlay(),
      onPause: () => h().onPause(),
      onStop: () => h().onStop(),
      onPreviousTrack: () => h().onPreviousTrack(),
      onNextTrack: () => h().onNextTrack(),
      onSeekBackward: (o) => h().onSeekBackward(o),
      onSeekForward: (o) => h().onSeekForward(o),
      onSeekTo: (t) => h().onSeekTo(t),
    });
  }, []);

  const handleUploadFiles = async (files: FileList | File[]) => {
    const fileList = Array.from(files);
    for (const file of fileList) {
      const validation = validateUploadedAudioFile(file);
      if (!validation.valid) {
        showToast(validation.reason || 'Unsupported audio file.', 'warning');
        continue;
      }

      const quotaCheck = await enforceQuotaBeforeSave(file.size, tracksRef.current, quotaSettings);
      if (!quotaCheck.allowed) {
        showToast(quotaCheck.reason || 'Offline storage limit reached.', 'warning');
        continue;
      }

      if (quotaCheck.evictedTitles.length > 0) {
        showToast(`Freed space by removing ${quotaCheck.evictedTitles.length} unpinned download(s).`);
      }

      const dur = await readAudioDuration(file);
      const id = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      await saveAudioBlob(id, file);

      const cleanTitle = file.name.replace(/\.[^/.]+$/, '');
      const track: MediaTrack = {
        id,
        sourceType: 'upload',
        title: cleanTitle,
        creator: 'Local Audio File',
        collection: 'Uploaded Audio',
        durationSeconds: dur,
        artworkUrl: '/src/assets/images/cover_synth_horizon_1796897489714.jpg',
        offlineStatus: 'cached',
        byteSize: file.size,
        pinned: false,
        addedAt: Date.now(),
        resumeAtSeconds: 0,
        hasLocalAudioBlob: true,
      };

      await saveTrack(track);
      const updated = await getAllTracks();
      setTracks(updated);
      await refreshStorageSummary(updated);
      showToast(`Saved "${cleanTitle}" to Offline Vault.`);
    }
  };

  const downloadTrackOffline = async (track: MediaTrack) => {
    if (!track.remoteAudioUrl || !isSafeMediaUrl(track.remoteAudioUrl)) return;

    setTracks((prev) =>
      prev.map((t) => (t.id === track.id ? { ...t, offlineStatus: 'downloading' } : t))
    );

    try {
      const response = await fetch(
        apiUrl(`/api/audio/proxy?url=${encodeURIComponent(track.remoteAudioUrl)}`)
      );
      if (!response.ok) {
        const errPayload = await response.json().catch(() => ({}));
        throw new Error(errPayload.error || 'Download failed.');
      }

      const blob = await response.blob();
      const quotaCheck = await enforceQuotaBeforeSave(
        blob.size,
        tracksRef.current,
        quotaSettings,
        track.id
      );

      if (!quotaCheck.allowed) {
        setTracks((prev) =>
          prev.map((t) => (t.id === track.id ? { ...t, offlineStatus: 'none' } : t))
        );
        showToast(quotaCheck.reason || 'Offline quota exceeded.', 'warning');
        return;
      }

      await saveAudioBlob(track.id, blob);
      const detectedDur = track.durationSeconds > 0 ? track.durationSeconds : await readAudioDuration(blob);
      const updatedTrack: MediaTrack = {
        ...track,
        offlineStatus: 'cached',
        hasLocalAudioBlob: true,
        byteSize: blob.size,
        durationSeconds: detectedDur,
      };
      await saveTrack(updatedTrack);
      const updatedList = await getAllTracks();
      setTracks(updatedList);
      await refreshStorageSummary(updatedList);
      showToast(`Downloaded "${track.title}" for offline driving.`);
    } catch (err) {
      setTracks((prev) =>
        prev.map((t) => (t.id === track.id ? { ...t, offlineStatus: 'error' } : t))
      );
      showToast(err instanceof Error ? err.message : 'Unable to download episode.', 'warning');
    }
  };

  const handleAddPodcastEpisode = async (ep: PodcastEpisodeDraft, downloadOffline: boolean) => {
    const existing = tracks.find((t) => t.id === ep.id);
    const track: MediaTrack = existing || {
      id: ep.id,
      sourceType: 'podcast',
      title: ep.title,
      creator: ep.author,
      collection: ep.showTitle,
      durationSeconds: ep.durationSeconds,
      artworkUrl: ep.artworkUrl || '/src/assets/images/cover_night_podcast_1796897489668.jpg',
      remoteAudioUrl: ep.audioUrl,
      offlineStatus: 'none',
      byteSize: 0,
      pinned: false,
      addedAt: Date.now(),
      resumeAtSeconds: 0,
      hasLocalAudioBlob: false,
      description: ep.description,
    };

    await saveTrack(track);
    const updatedList = await getAllTracks();
    setTracks(updatedList);

    if (downloadOffline) {
      await downloadTrackOffline(track);
    } else {
      showToast(`Queued "${ep.title}" for streaming.`);
    }
  };

  const handleAddYouTubeLink = async (url: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch(apiUrl('/api/youtube/resolve'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not resolve YouTube video.' };
      }

      const id = `yt-${data.videoId}`;
      const track: MediaTrack = {
        id,
        sourceType: 'youtube',
        title: data.title,
        creator: data.author,
        collection: 'YouTube Queue',
        durationSeconds: 0,
        artworkUrl: data.thumbnailUrl,
        youtubeVideoId: data.videoId,
        offlineStatus: 'online-only',
        byteSize: 0,
        pinned: false,
        addedAt: Date.now(),
        resumeAtSeconds: 0,
        hasLocalAudioBlob: false,
      };

      await saveTrack(track);
      const updated = await getAllTracks();
      setTracks(updated);
      showToast(`Added "${data.title}" to Drive Queue.`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error resolving YouTube metadata.' };
    }
  };

  const handleSearchYouTube = useCallback(
    async (query: string): Promise<{ results: YouTubeSearchResult[]; error?: string }> => {
      try {
        const res = await fetch(apiUrl('/api/youtube/search'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { results: [], error: data.error || 'Could not search YouTube.' };
        }
        return { results: Array.isArray(data.results) ? data.results : [] };
      } catch {
        return { results: [], error: 'Network error searching YouTube.' };
      }
    },
    []
  );

  const handleSelectYouTubeResult = useCallback(
    async (result: YouTubeSearchResult, autoPlay: boolean) => {
      const id = `yt-${result.videoId}`;
      const existing = tracksRef.current.find((t) => t.id === id);
      const track: MediaTrack = existing || {
        id,
        sourceType: 'youtube',
        title: result.title,
        creator: result.author,
        collection: 'YouTube Audiobooks',
        durationSeconds: result.durationSeconds,
        artworkUrl: result.thumbnailUrl,
        youtubeVideoId: result.videoId,
        offlineStatus: 'online-only',
        byteSize: 0,
        pinned: false,
        addedAt: Date.now(),
        resumeAtSeconds: 0,
        hasLocalAudioBlob: false,
      };

      await saveTrack(track);
      const updated = await getAllTracks();
      setTracks(updated);

      if (autoPlay) {
        setActiveTrackId(track.id);
        setCurrentTime(0);
        setDuration(track.durationSeconds || 0);
        setIsPlaying(true);
        pushMediaEvent('loadTrack', 'player', track.title);
        showToast(`Streaming "${track.title}" (Audio-Only Mode).`);
      } else {
        showToast(`Added "${track.title}" to Drive Queue.`);
      }
    },
    [pushMediaEvent, showToast]
  );

  const handleAddSpotifyTracks = useCallback(
    async (
      spTracks: SpotifyPlaylistTrack[],
      playlistName: string,
      autoPlayFirst = false
    ) => {
      if (spTracks.length === 0) return;

      const baseTime = Date.now();
      let firstTrack: MediaTrack | null = null;

      for (let i = 0; i < spTracks.length; i++) {
        const sp = spTracks[i];
        const id = `sp-${sp.id}`;
        const existing = tracksRef.current.find((t) => t.id === id);
        const track: MediaTrack = existing
          ? {
              ...existing,
              remoteAudioUrl: sp.previewUrl || existing.remoteAudioUrl,
              spotifyUrl: sp.spotifyUrl || existing.spotifyUrl,
            }
          : {
              id,
              sourceType: 'spotify',
              title: sp.title,
              creator: sp.artist,
              collection: playlistName || sp.album,
              durationSeconds: sp.durationSeconds,
              artworkUrl:
                sp.artworkUrl || '/src/assets/images/cover_synth_horizon_1796897489714.jpg',
              remoteAudioUrl: sp.previewUrl || undefined,
              spotifyTrackId: sp.id,
              spotifyUrl: sp.spotifyUrl || undefined,
              offlineStatus: 'online-only',
              byteSize: 0,
              pinned: false,
              addedAt: baseTime - i,
              resumeAtSeconds: 0,
              hasLocalAudioBlob: false,
            };

        await saveTrack(track);
        if (i === 0) firstTrack = track;
      }

      const updated = await getAllTracks();
      setTracks(updated);

      if (autoPlayFirst && firstTrack) {
        setActiveTrackId(firstTrack.id);
        setCurrentTime(0);
        setDuration(firstTrack.durationSeconds || 0);
        setIsPlaying(true);
        pushMediaEvent('loadTrack', 'player', firstTrack.title);
      }

      if (spTracks.length === 1) {
        showToast(
          autoPlayFirst
            ? `Loaded "${spTracks[0].title}" from Spotify.`
            : `Added "${spTracks[0].title}" to Drive Queue.`
        );
      } else {
        showToast(`Added ${spTracks.length} tracks from "${playlistName}".`);
      }
    },
    [pushMediaEvent, showToast]
  );

  const handleAttachAudioToYouTube = async (trackId: string, file: File) => {
    const validation = validateUploadedAudioFile(file);
    if (!validation.valid) {
      showToast(validation.reason || 'Invalid audio file.', 'warning');
      return;
    }
    const quotaCheck = await enforceQuotaBeforeSave(file.size, tracks, quotaSettings, trackId);
    if (!quotaCheck.allowed) {
      showToast(quotaCheck.reason || 'Offline storage limit reached.', 'warning');
      return;
    }
    const target = tracks.find((t) => t.id === trackId);
    if (!target) return;

    const dur = await readAudioDuration(file);
    await saveAudioBlob(trackId, file);
    const updatedTrack: MediaTrack = {
      ...target,
      hasLocalAudioBlob: true,
      offlineStatus: 'cached',
      byteSize: file.size,
      durationSeconds: dur || target.durationSeconds,
    };
    await saveTrack(updatedTrack);
    const updatedList = await getAllTracks();
    setTracks(updatedList);
    await refreshStorageSummary(updatedList);
    showToast(`Attached offline audio to "${target.title}".`);
  };

  const handleTogglePin = async (trackId: string) => {
    const target = tracks.find((t) => t.id === trackId);
    if (!target) return;
    await saveTrack({ ...target, pinned: !target.pinned });
    const updated = await getAllTracks();
    setTracks(updated);
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (activeTrackId === trackId) {
      setIsPlaying(false);
      setActiveTrackId(null);
    }
    await deleteTrackRecord(trackId);
    const updated = await getAllTracks();
    setTracks(updated);
    await refreshStorageSummary(updated);
    showToast('Removed track from Drive Queue.');
  };

  const handleDeleteCachedAudio = async (trackId: string) => {
    const target = tracks.find((t) => t.id === trackId);
    if (!target) return;
    await deleteAudioBlob(trackId);
    if (target.sourceType === 'upload' || target.sourceType === 'starter') {
      await deleteTrackRecord(trackId);
    } else {
      await saveTrack({
        ...target,
        hasLocalAudioBlob: false,
        offlineStatus: target.youtubeVideoId ? 'online-only' : 'none',
        byteSize: 0,
      });
    }
    const updated = await getAllTracks();
    setTracks(updated);
    await refreshStorageSummary(updated);
    showToast('Cleared offline audio file.');
  };

  const handleClearUnpinned = async () => {
    const unpinned = tracks.filter((t) => t.hasLocalAudioBlob && !t.pinned);
    for (const t of unpinned) {
      await deleteAudioBlob(t.id);
      if (t.sourceType === 'upload' || t.sourceType === 'starter') {
        await deleteTrackRecord(t.id);
      } else {
        await saveTrack({
          ...t,
          hasLocalAudioBlob: false,
          offlineStatus: t.youtubeVideoId ? 'online-only' : 'none',
          byteSize: 0,
        });
      }
    }
    const updated = await getAllTracks();
    setTracks(updated);
    await refreshStorageSummary(updated);
    showToast(`Cleared ${unpinned.length} unpinned offline track(s).`);
  };

  const handleUpdateQuotaSettings = async (next: QuotaSettings) => {
    setQuotaSettings(next);
    await saveQuotaSettings(next);
  };

  const handleSimulateMediaAction = (
    action: 'playpause' | 'prev' | 'next' | 'seekback' | 'seekfwd'
  ) => {
    if (action === 'playpause') togglePlay('simulator');
    else if (action === 'prev') playPrevTrack('simulator');
    else if (action === 'next') playNextTrack('simulator');
    else if (action === 'seekback') seekRelative(-15, 'simulator');
    else if (action === 'seekfwd') seekRelative(15, 'simulator');
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const scrubberBg = resolvedTheme === 'light' ? '#CBD5E1' : '#272B33';

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#090B0E] text-slate-900 dark:text-[#F5F7FA] flex flex-col transition-colors duration-200">
      {/* Night Dimmer Overlay (genuine screen luminance reduction when Dim mode is selected) */}
      {resolvedTheme === 'dim' && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[90] bg-black/35 pointer-events-none transition-opacity duration-200"
        />
      )}
      {/* Persistent background <audio> engine */}
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime || 0);
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
        }}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
        }}
        onEnded={() => playNextTrack('player')}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={(e) => {
          if (!e.currentTarget.currentSrc) return;
          if (activeTrack?.sourceType === 'spotify' && activeTrack.spotifyTrackId) {
            setFailedSpotifyPreviewId(activeTrack.id);
            return;
          }
          setIsPlaying(false);
          showToast('Unable to play this audio stream.', 'warning');
        }}
        className="hidden"
      />

      {/* Persistent audio-only YouTube stream bridge (uninterrupted across Car Mode & Auto Simulator) */}
      {isYouTubeOnlineMode && activeTrack?.youtubeVideoId && (
        <div
          className="fixed -left-[9999px] top-0 w-[240px] h-[135px] opacity-0 pointer-events-none"
          aria-hidden="true"
        >
          <YouTubePlayerBridge
            videoId={activeTrack.youtubeVideoId}
            isPlaying={isPlaying}
            playbackRate={playbackRate}
            seekTargetSeconds={ytSeekTarget}
            onTimeUpdate={(cur, dur) => {
              setCurrentTime(cur);
              setDuration(dur);
            }}
            onEnded={() => playNextTrack('player')}
            onStateChange={(playing) => setIsPlaying(playing)}
            onSeekHandled={() => setYtSeekTarget(null)}
          />
        </div>
      )}

      {/* Persistent Spotify bridge (Web Playback SDK for Premium + Embed IFrame API fallback across all views) */}
      <SpotifyPlayerBridge
        trackId={activeTrack?.spotifyTrackId || null}
        trackTitle={activeTrack?.title}
        active={isSpotifyBridgeMode && isOnline}
        canUseSdk={spotifyAuth.canStreamFullTracks && isOnline}
        isPlaying={isPlaying}
        seekTargetSeconds={spSeekTarget}
        forceShowCard={showSpotifyCard}
        onDismissCard={() => setShowSpotifyCard(false)}
        onTimeUpdate={(cur, dur) => {
          setCurrentTime(cur);
          if (dur > 0) setDuration(dur);
        }}
        onEnded={() => playNextTrack('player')}
        onStateChange={(playing) => setIsPlaying(playing)}
        onSeekHandled={() => setSpSeekTarget(null)}
        onModeChange={setSpotifyMode}
        onStatusMessage={(msg, kind) => showToast(msg, kind)}
      />

      {/* Desktop Top Bar (Strictly 3 zones: Wordmark — Nav Links — 1 Primary Action) */}
      <header className="hidden lg:flex items-center justify-between gap-8 px-8 h-16 border-b border-slate-200 dark:border-white/[0.06] bg-white/90 dark:bg-[#090B0E]/95 backdrop-blur-md sticky top-0 z-30">
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            setView('home');
          }}
          className="text-lg font-bold font-display tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          DriveCast Audio
        </a>

        <nav className="flex items-center gap-7 text-sm font-medium">
          {[
            { id: 'home' as AppView, label: 'Home' },
            { id: 'queue' as AppView, label: 'Queue' },
            { id: 'library' as AppView, label: 'Library' },
            { id: 'car' as AppView, label: 'Drive' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                view === item.id
                  ? 'text-emerald-600 dark:text-[#1ED760] border-emerald-600 dark:border-[#1ED760]'
                  : 'text-slate-500 dark:text-zinc-400 border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setView('car')}
            className="min-h-[40px] flex items-center gap-2 rounded-full bg-[#33CCFF] px-5 py-2 text-xs font-bold text-[#090B0E] hover:bg-[#5CD6FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CarFront className="w-4 h-4" />
            <span>Drive Mode</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Top App Bar (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between gap-3 bg-white/90 dark:bg-[#090B0E]/95 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.06]">
        <span className="text-base font-bold font-display tracking-tight text-slate-900 dark:text-white truncate">
          DriveCast Audio
        </span>
        <button
          type="button"
          onClick={() => setView('car')}
          className="min-h-[36px] flex items-center gap-1.5 rounded-full bg-[#33CCFF] px-4 text-xs font-bold text-[#090B0E] hover:bg-[#5CD6FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <CarFront className="w-3.5 h-3.5" />
          <span>Drive Mode</span>
        </button>
      </header>

      {/* Main Workspace */}
      <main
        className={`flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 ${
          (view === 'queue' || view === 'library') && activeTrack
            ? 'pb-36 lg:pb-24'
            : 'pb-24 lg:pb-10'
        }`}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary Content Column */}
          <div className={view === 'home' ? 'lg:col-span-8' : 'lg:col-span-12'}>
            {view === 'home' && (
              <HomeView
                tracks={tracks}
                activeTrackId={activeTrackId}
                isPlaying={isPlaying}
                offlineOnlyMode={quotaSettings.offlineOnlyMode}
                isOnline={isOnline}
                resolvedTheme={resolvedTheme}
                onToggleTheme={() =>
                  setThemePreference(resolvedTheme === 'light' ? 'dark' : 'light')
                }
                onSelectTrack={selectAndPlayTrack}
                onOpenSource={(sourceTab) => {
                  setLibrarySourceTab(sourceTab);
                  setView('library');
                }}
                onOpenQueue={() => setView('queue')}
              />
            )}

            {view === 'queue' && (
              <LibraryView
                tracks={tracks}
                activeTrackId={activeTrackId}
                isPlaying={isPlaying}
                offlineOnlyMode={quotaSettings.offlineOnlyMode}
                isOnline={isOnline}
                onSelectTrack={selectAndPlayTrack}
                onDownloadTrack={(t) => void downloadTrackOffline(t)}
                onTogglePin={(id) => void handleTogglePin(id)}
                onDeleteTrack={(id) => void handleDeleteTrack(id)}
                onAttachAudioToYouTube={(id, file) => void handleAttachAudioToYouTube(id, file)}
                onOpenSources={() => setView('library')}
              />
            )}

            <Suspense fallback={<ViewLoading />}>
              {view === 'library' && (
                <SourcesView
                  isOnline={isOnline}
                  initialTab={librarySourceTab}
                  tracks={tracks}
                  quotaSettings={quotaSettings}
                  storageSummary={storageSummary}
                  onUploadFiles={handleUploadFiles}
                  onAddPodcastEpisode={handleAddPodcastEpisode}
                  onAddYouTubeLink={handleAddYouTubeLink}
                  onSearchYouTube={handleSearchYouTube}
                  onSelectYouTubeResult={(res, autoPlay) => void handleSelectYouTubeResult(res, autoPlay)}
                  onSpotifyAuthChange={setSpotifyAuth}
                  onAddSpotifyTracks={handleAddSpotifyTracks}
                  onUpdateQuotaSettings={(next) => void handleUpdateQuotaSettings(next)}
                  onTogglePin={(id) => void handleTogglePin(id)}
                  onDeleteCachedAudio={(id) => void handleDeleteCachedAudio(id)}
                  onClearUnpinned={() => void handleClearUnpinned()}
                />
              )}

              {view === 'auto-sim' && (
                <AndroidAutoSim
                  activeTrack={activeTrack}
                  tracks={tracks}
                  isPlaying={isPlaying}
                  currentTime={currentTime}
                  duration={duration}
                  playbackRate={playbackRate}
                  isOnline={isOnline}
                  mediaEvents={mediaEvents}
                  onSimulateMediaAction={handleSimulateMediaAction}
                  onSelectTrack={selectAndPlayTrack}
                  onSearchYouTube={handleSearchYouTube}
                  onSelectYouTubeResult={(res, autoPlay) => void handleSelectYouTubeResult(res, autoPlay)}
                  onBackToDrive={() => setView('car')}
                />
              )}
            </Suspense>
          </div>

          {/* Clean Now Playing Sidebar (Home only on Desktop) */}
          {view === 'home' && (
            <aside className="lg:col-span-4 lg:sticky lg:top-24">
              <div className="rounded-2xl border border-slate-200 dark:border-white/[0.06] bg-white dark:bg-[#14171B] p-6 space-y-5">
                {activeTrack ? (
                  <>
                    <CoverArt
                      src={activeTrack.artworkUrl}
                      alt={activeTrack.title}
                      sourceType={activeTrack.sourceType}
                      className="w-full aspect-square rounded-xl shadow-lg"
                    />

                    <div className="space-y-1">
                      <h2 className="text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                        {activeTrack.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-zinc-400 truncate">
                        {activeTrack.creator} · {formatSourceLabel(activeTrack.sourceType)} ·{' '}
                        {activeTrack.hasLocalAudioBlob
                          ? 'Saved'
                          : isSpotifyBridgeMode
                            ? spotifyMode === 'sdk'
                              ? 'Spotify Full Track'
                              : 'Spotify Embed'
                            : 'Audio Stream'}
                      </p>
                    </div>

                    {isSpotifyBridgeMode && spotifyMode === 'embed' && isOnline && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-[#181B20] px-3 py-2 text-xs">
                        <span className="text-slate-500 dark:text-zinc-400 truncate">
                          Playing via Spotify Embed
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowSpotifyCard((prev) => !prev)}
                          className="text-emerald-600 dark:text-[#1ED760] font-semibold shrink-0 cursor-pointer"
                        >
                          {showSpotifyCard ? 'Hide Card' : 'Show Card'}
                        </button>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, duration)}
                        value={Math.min(currentTime, Math.max(1, duration))}
                        onChange={(e) => seekToTime(Number(e.target.value))}
                        aria-label="Audio progress"
                        className="w-full ev-scrubber"
                        style={{
                          background: `linear-gradient(to right, #1ED760 ${progressPct}%, ${scrubberBg} ${progressPct}%)`,
                          borderRadius: '9999px',
                        }}
                      />
                      <div className="flex items-center justify-between text-xs font-mono text-slate-500 dark:text-zinc-400">
                        <span>{formatDuration(currentTime)}</span>
                        <span>{formatDuration(duration)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-center gap-5">
                      <button
                        type="button"
                        onClick={() => playPrevTrack('player')}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        aria-label="Previous track"
                      >
                        <SkipBack className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePlay('player')}
                        className="min-h-[56px] min-w-[56px] rounded-full bg-[#1ED760] text-[#090B0E] flex items-center justify-center hover:bg-[#3BE477] hover:scale-105 transition-all cursor-pointer shadow-lg"
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? (
                          <Pause className="w-6 h-6 fill-[#090B0E]" />
                        ) : (
                          <Play className="w-6 h-6 fill-[#090B0E] ml-0.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => playNextTrack('player')}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        aria-label="Next track"
                      >
                        <SkipForward className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/[0.06] text-xs font-mono text-slate-500 dark:text-zinc-400">
                      <button
                        type="button"
                        onClick={() => seekRelative(-15)}
                        className="min-h-[38px] px-2.5 flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        aria-label="Rewind 15 seconds"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>15s</span>
                      </button>
                      <button
                        type="button"
                        onClick={cycleSpeed}
                        className="min-h-[38px] px-3 text-sky-600 dark:text-[#33CCFF] font-semibold cursor-pointer"
                      >
                        {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
                      </button>
                      <button
                        type="button"
                        onClick={() => seekRelative(15)}
                        className="min-h-[38px] px-2.5 flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        aria-label="Forward 15 seconds"
                      >
                        <span>15s</span>
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-zinc-400 py-8 text-center">
                    Choose a track from Home to play.
                  </p>
                )}
              </div>
            </aside>
          )}
        </div>
      </main>

      {/* Fullscreen Drive Mode Overlay */}
      {view === 'car' && (
        <Suspense fallback={<ViewLoading fullscreen />}>
          <CarModeView
            activeTrack={activeTrack}
            tracks={tracks}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            playbackRate={playbackRate}
            isOnline={isOnline}
            themePreference={themePreference}
            resolvedTheme={resolvedTheme}
            onChangeTheme={setThemePreference}
            onTogglePlay={() => togglePlay('player')}
            onPrev={() => playPrevTrack('player')}
            onNext={() => playNextTrack('player')}
            onSeekRelative={(d) => seekRelative(d, 'player')}
            onSeekTo={(t) => seekToTime(t, 'player')}
            onCycleSpeed={cycleSpeed}
            onSelectTrack={selectAndPlayTrack}
            onSearchYouTube={handleSearchYouTube}
            onSelectYouTubeResult={(res, autoPlay) => void handleSelectYouTubeResult(res, autoPlay)}
            onSpotifyAuthChange={setSpotifyAuth}
            onAddSpotifyTracks={handleAddSpotifyTracks}
            onOpenAutoView={() => setView('auto-sim')}
            onExit={() => setView('home')}
          />
        </Suspense>
      )}

      {/* Compact Bottom Audio Ribbon (shown on Queue & Library+Vault pages) */}
      {(view === 'queue' || view === 'library') && activeTrack && (
        <div
          role="region"
          aria-label="Audio controls"
          className="fixed bottom-[60px] lg:bottom-0 left-0 right-0 z-20 bg-white/95 dark:bg-[#14171B]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/[0.08]"
        >
          <div className="h-[2px] w-full bg-slate-200 dark:bg-[#242830]">
            <div
              className="h-full bg-[#1ED760] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[52px] lg:h-[60px] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setView('home')}
              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
              title="Open player on Home"
            >
              <CoverArt
                src={activeTrack.artworkUrl}
                alt={activeTrack.title}
                sourceType={activeTrack.sourceType}
                className="w-9 h-9 lg:w-10 lg:h-10 rounded-md shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-[#1ED760] transition-colors truncate">
                  {activeTrack.title}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                  {activeTrack.creator}
                  {duration > 0 && ` · ${formatDuration(currentTime)} / ${formatDuration(duration)}`}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => seekRelative(-15)}
                className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                aria-label="Rewind 15 seconds"
                title="Rewind 15s"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => playPrevTrack('player')}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                aria-label="Previous track"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => togglePlay('player')}
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#1ED760] text-[#090B0E] flex items-center justify-center hover:bg-[#3BE477] transition-colors cursor-pointer"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-[#090B0E]" />
                ) : (
                  <Play className="w-4 h-4 fill-[#090B0E] ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => playNextTrack('player')}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                aria-label="Next track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => seekRelative(15)}
                className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                aria-label="Forward 15 seconds"
                title="Forward 15s"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb Tab Bar (Home -> Queue -> Library -> Drive) */}
      {view !== 'car' && (
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#090B0E]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/[0.06] grid grid-cols-4 h-[60px] pb-safe"
        >
          {[
            { id: 'home' as AppView, label: 'Home', Icon: Home },
            { id: 'queue' as AppView, label: 'Queue', Icon: ListMusic },
            { id: 'library' as AppView, label: 'Library', Icon: Library },
            { id: 'car' as AppView, label: 'Drive', Icon: CarFront },
          ].map(({ id, label, Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-600 dark:text-[#1ED760]'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium tracking-tight">{label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Offline Status & Toast Feedback */}
      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-20 right-4 z-50 max-w-sm rounded-full px-4 py-2.5 text-xs font-semibold shadow-2xl flex items-center gap-2 ${
            toast.kind === 'warning'
              ? 'bg-amber-400 text-[#090B0E]'
              : 'bg-slate-900 dark:bg-[#181B20] border border-white/10 text-white'
          }`}
        >
          {toast.kind === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-[#090B0E] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#1ED760] shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
