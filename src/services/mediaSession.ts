import type { MediaTrack } from '../types/media';

export interface MediaSessionCallbacks {
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPreviousTrack: () => void;
  onNextTrack: () => void;
  onSeekBackward: (offsetSeconds: number) => void;
  onSeekForward: (offsetSeconds: number) => void;
  onSeekTo: (timeSeconds: number) => void;
}

export function syncMediaSessionMetadata(track: MediaTrack | null) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

  if (!track) {
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = 'none';
    return;
  }

  const artSrc = track.artworkUrl || '/pwa-512x512.png';

  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.creator,
      album: track.collection || 'DriveCast Audio',
      artwork: [
        { src: artSrc, sizes: '512x512', type: 'image/jpeg' },
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      ],
    });
  } catch {
    // Some older webviews may reject relative artwork URLs; fallback gracefully
  }
}

export function syncMediaSessionPlaybackState(isPlaying: boolean, hasTrack: boolean) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  navigator.mediaSession.playbackState = !hasTrack ? 'none' : isPlaying ? 'playing' : 'paused';
}

export function syncMediaSessionPosition(duration: number, position: number, playbackRate: number) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  if (typeof navigator.mediaSession.setPositionState !== 'function') return;
  if (!Number.isFinite(duration) || duration <= 0) return;

  const safePos = Math.max(0, Math.min(position, duration));
  const safeRate = Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1;

  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: safeRate,
      position: safePos,
    });
  } catch {
    // Ignore transient MediaSession range errors while track metadata loads
  }
}

export function bindMediaSessionHandlers(callbacks: MediaSessionCallbacks): () => void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return () => {};
  }

  const ms = navigator.mediaSession;
  const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Action unsupported on current browser
    }
  };

  safeSet('play', () => callbacks.onPlay());
  safeSet('pause', () => callbacks.onPause());
  safeSet('stop', () => callbacks.onStop());
  safeSet('previoustrack', () => callbacks.onPreviousTrack());
  safeSet('nexttrack', () => callbacks.onNextTrack());
  safeSet('seekbackward', (details) => callbacks.onSeekBackward(details.seekOffset ?? 15));
  safeSet('seekforward', (details) => callbacks.onSeekForward(details.seekOffset ?? 15));
  safeSet('seekto', (details) => {
    if (typeof details.seekTime === 'number') {
      callbacks.onSeekTo(details.seekTime);
    }
  });

  return () => {
    safeSet('play', null);
    safeSet('pause', null);
    safeSet('stop', null);
    safeSet('previoustrack', null);
    safeSet('nexttrack', null);
    safeSet('seekbackward', null);
    safeSet('seekforward', null);
    safeSet('seekto', null);
  };
}
