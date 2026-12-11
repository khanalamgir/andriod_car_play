import { Capacitor } from '@capacitor/core';
import { MediaSession as NativeMediaSession } from '@capgo/capacitor-media-session';
import type { MediaTrack } from '../types/media';

// On Android the WebView's own Media Session does not create a system media
// notification or keep the process alive in the background. The native plugin
// runs a mediaPlayback foreground service, shows lock-screen / notification
// controls and forwards steering-wheel / Bluetooth / Android Auto media buttons.
const isNative = Capacitor.isNativePlatform();

function absoluteUrl(src: string): string {
  try {
    return new URL(src, window.location.href).toString();
  } catch {
    return src;
  }
}

let lastNativePositionAt = 0;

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
  if (isNative) {
    if (!track) {
      void NativeMediaSession.setPlaybackState({ playbackState: 'none' }).catch(() => {});
      return;
    }
    const art = track.artworkUrl && track.artworkUrl.startsWith('https:') ? track.artworkUrl : '/pwa-512x512.png';
    void NativeMediaSession.setMetadata({
      title: track.title,
      artist: track.creator,
      album: track.collection || 'DriveCast Audio',
      artwork: [{ src: absoluteUrl(art), sizes: '512x512' }],
    }).catch(() => {});
    return;
  }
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
  if (isNative) {
    void NativeMediaSession.setPlaybackState({
      playbackState: !hasTrack ? 'none' : isPlaying ? 'playing' : 'paused',
    }).catch(() => {});
    return;
  }
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  navigator.mediaSession.playbackState = !hasTrack ? 'none' : isPlaying ? 'playing' : 'paused';
}

export function syncMediaSessionPosition(duration: number, position: number, playbackRate: number) {
  if (isNative) {
    // timeupdate fires ~4x/s; crossing the JS↔native bridge once a second is plenty.
    const now = Date.now();
    if (now - lastNativePositionAt < 1000 || !Number.isFinite(duration) || duration <= 0) return;
    lastNativePositionAt = now;
    void NativeMediaSession.setPositionState({
      duration,
      position: Math.max(0, Math.min(position, duration)),
      playbackRate: Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1,
    }).catch(() => {});
    return;
  }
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
  if (isNative) {
    const handlers: Array<[Parameters<typeof NativeMediaSession.setActionHandler>[0]['action'], (d: { seekTime?: number | null }) => void]> = [
      ['play', () => callbacks.onPlay()],
      ['pause', () => callbacks.onPause()],
      ['stop', () => callbacks.onStop()],
      ['previoustrack', () => callbacks.onPreviousTrack()],
      ['nexttrack', () => callbacks.onNextTrack()],
      ['seekbackward', () => callbacks.onSeekBackward(15)],
      ['seekforward', () => callbacks.onSeekForward(15)],
      ['seekto', (d) => {
        if (typeof d.seekTime === 'number') callbacks.onSeekTo(d.seekTime);
      }],
    ];
    for (const [action, handler] of handlers) {
      void NativeMediaSession.setActionHandler({ action }, handler).catch(() => {});
    }
    return () => {
      for (const [action] of handlers) {
        void NativeMediaSession.setActionHandler({ action }, null).catch(() => {});
      }
    };
  }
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
