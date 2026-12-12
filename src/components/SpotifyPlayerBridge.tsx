import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../utils/apiUrl';
import { isNativeApp } from '../services/onlineSources';
import { getSpotifyAccessTokenNative } from '../services/spotifyNative';

export type SpotifyPlaybackMode = 'none' | 'sdk' | 'embed';

interface SpotifyPlayerBridgeProps {
  trackId: string | null;
  trackTitle?: string;
  active: boolean;
  canUseSdk: boolean;
  isPlaying: boolean;
  seekTargetSeconds: number | null;
  forceShowCard: boolean;
  onDismissCard: () => void;
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onEnded: () => void;
  onStateChange: (playing: boolean) => void;
  onSeekHandled: () => void;
  onModeChange?: (mode: SpotifyPlaybackMode) => void;
  onStatusMessage?: (message: string, kind?: 'info' | 'warning') => void;
}

interface SpotifySdkTrackState {
  paused: boolean;
  position: number;
  duration: number;
  track_window?: {
    current_track?: {
      id?: string;
    };
  };
}

interface SpotifySdkPlayer {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  activateElement?: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  getCurrentState: () => Promise<SpotifySdkTrackState | null>;
  addListener: (event: string, cb: (payload: unknown) => void) => boolean;
}

interface SpotifyEmbedController {
  loadUri: (uri: string) => void;
  play: () => void;
  pause: () => void;
  resume: () => void;
  seek: (seconds: number) => void;
  destroy: () => void;
  addListener: (event: string, cb: (payload: unknown) => void) => void;
}

interface SpotifyIFrameApi {
  createController: (
    element: HTMLElement,
    options: { uri: string; width?: string | number; height?: string | number; theme?: string },
    callback: (controller: SpotifyEmbedController) => void
  ) => void;
}

declare global {
  interface Window {
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifySdkPlayer;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
    onSpotifyIframeApiReady?: (api: SpotifyIFrameApi) => void;
    __drivecastSpotifyIframeApi?: SpotifyIFrameApi;
  }
}

export const SpotifyPlayerBridge: React.FC<SpotifyPlayerBridgeProps> = ({
  trackId,
  trackTitle,
  active,
  canUseSdk,
  isPlaying,
  seekTargetSeconds,
  forceShowCard,
  onDismissCard,
  onTimeUpdate,
  onEnded,
  onStateChange,
  onSeekHandled,
  onModeChange,
  onStatusMessage,
}) => {
  const [sdkDisabledForSession, setSdkDisabledForSession] = useState(false);
  const [embedBlockedNotice, setEmbedBlockedNotice] = useState(false);

  const effectiveMode: SpotifyPlaybackMode = !active || !trackId
    ? 'none'
    : canUseSdk && !sdkDisabledForSession
      ? 'sdk'
      : 'embed';

  // Keep latest callbacks & flags inside refs so SDK/Embed listeners never go stale
  const callbacksRef = useRef({
    onTimeUpdate,
    onEnded,
    onStateChange,
    onSeekHandled,
    onModeChange,
    onStatusMessage,
  });
  callbacksRef.current = {
    onTimeUpdate,
    onEnded,
    onStateChange,
    onSeekHandled,
    onModeChange,
    onStatusMessage,
  };

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const trackIdRef = useRef(trackId);
  trackIdRef.current = trackId;

  useEffect(() => {
    callbacksRef.current.onModeChange?.(effectiveMode);
  }, [effectiveMode]);

  // Reset per-track autoplay notice when track changes or stops
  useEffect(() => {
    setEmbedBlockedNotice(false);
  }, [trackId, active]);

  // Re-enable SDK check if user re-authenticates or disconnects/reconnects
  useEffect(() => {
    if (!canUseSdk) {
      setSdkDisabledForSession(false);
    }
  }, [canUseSdk]);

  // =========================================================================
  // MODE A: Spotify Web Playback SDK (Full tracks for Spotify Premium)
  // =========================================================================
  const sdkPlayerRef = useRef<SpotifySdkPlayer | null>(null);
  const sdkDeviceIdRef = useRef<string | null>(null);
  const sdkTokenRef = useRef<string | null>(null);
  const sdkLoadedTrackRef = useRef<string | null>(null);
  const sdkLastStateRef = useRef<{ paused: boolean; position: number; duration: number } | null>(null);
  const sdkStartingRef = useRef(false);
  const sdkPlayPendingRef = useRef(false);

  const fetchSdkAccessToken = async (): Promise<string | null> => {
    try {
      if (isNativeApp) {
        const nativeToken = await getSpotifyAccessTokenNative();
        if (nativeToken) {
          sdkTokenRef.current = nativeToken;
          return nativeToken;
        }
        return null;
      }
      const resp = await apiFetch('/api/auth/token');
      if (!resp.ok) return null;
      const data = (await resp.json()) as { accessToken?: string };
      if (data.accessToken) {
        sdkTokenRef.current = data.accessToken;
        return data.accessToken;
      }
      return null;
    } catch {
      return null;
    }
  };

  const startSdkPlaybackForTrack = async (targetTrackId: string, retryCount = 0): Promise<void> => {
    const deviceId = sdkDeviceIdRef.current;
    if (!deviceId || sdkPlayPendingRef.current) return;
    if (!/^[a-zA-Z0-9]{10,40}$/.test(targetTrackId)) return;

    sdkPlayPendingRef.current = true;
    sdkStartingRef.current = true;
    try {
      await sdkPlayerRef.current?.activateElement?.().catch(() => {});
      const token = await fetchSdkAccessToken();
      if (!token) {
        setSdkDisabledForSession(true);
        return;
      }

      const resp = await fetch(
        `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            uris: [`spotify:track:${targetTrackId}`],
          }),
        }
      );

      if (resp.status === 404 && retryCount < 1) {
        sdkPlayPendingRef.current = false;
        setTimeout(() => {
          if (trackIdRef.current === targetTrackId && isPlayingRef.current) {
            void startSdkPlaybackForTrack(targetTrackId, retryCount + 1);
          }
        }, 650);
        return;
      }

      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: { message?: string } };
        if (resp.status === 403) {
          setSdkDisabledForSession(true);
          callbacksRef.current.onStatusMessage?.(
            'Spotify Premium playback unavailable here — switched to Spotify Embed.',
            'info'
          );
        } else {
          callbacksRef.current.onStatusMessage?.(
            body.error?.message || 'Switched to Spotify Embed player.',
            'info'
          );
          setSdkDisabledForSession(true);
        }
        return;
      }

      sdkLoadedTrackRef.current = targetTrackId;
    } catch {
      setSdkDisabledForSession(true);
    } finally {
      sdkPlayPendingRef.current = false;
      setTimeout(() => {
        sdkStartingRef.current = false;
      }, 1200);
    }
  };

  useEffect(() => {
    if (effectiveMode !== 'sdk') {
      if (sdkPlayerRef.current) {
        sdkPlayerRef.current.disconnect();
        sdkPlayerRef.current = null;
      }
      sdkDeviceIdRef.current = null;
      sdkLoadedTrackRef.current = null;
      sdkLastStateRef.current = null;
      return;
    }

    let cancelled = false;

    const initSdkPlayer = () => {
      if (cancelled || !window.Spotify?.Player || sdkPlayerRef.current) return;

      const player = new window.Spotify.Player({
        name: 'DriveCast Audio',
        volume: 1.0,
        getOAuthToken: (cb) => {
          void fetchSdkAccessToken().then((t) => {
            if (t) cb(t);
          });
        },
      });

      player.addListener('ready', (payload) => {
        if (cancelled) return;
        const { device_id } = (payload as { device_id?: string }) || {};
        if (!device_id) return;
        sdkDeviceIdRef.current = device_id;
        if (trackIdRef.current && isPlayingRef.current) {
          void startSdkPlaybackForTrack(trackIdRef.current);
        }
      });

      player.addListener('not_ready', () => {
        sdkDeviceIdRef.current = null;
      });

      player.addListener('initialization_error', () => {
        if (cancelled) return;
        setSdkDisabledForSession(true);
        callbacksRef.current.onStatusMessage?.(
          'Browser DRM unavailable for direct SDK playback — switched to Spotify Embed.',
          'info'
        );
      });

      player.addListener('authentication_error', () => {
        if (cancelled) return;
        setSdkDisabledForSession(true);
      });

      player.addListener('account_error', () => {
        if (cancelled) return;
        setSdkDisabledForSession(true);
        callbacksRef.current.onStatusMessage?.(
          'Spotify Premium required for direct full-track playback — switched to Spotify Embed.',
          'info'
        );
      });

      player.addListener('playback_error', () => {
        if (cancelled) return;
        setSdkDisabledForSession(true);
      });

      player.addListener('player_state_changed', (payload) => {
        if (cancelled || !payload) return;
        const state = payload as SpotifySdkTrackState;
        const currentId = state.track_window?.current_track?.id;
        if (!currentId || currentId !== trackIdRef.current) return;

        const prev = sdkLastStateRef.current;
        sdkLastStateRef.current = {
          paused: state.paused,
          position: state.position,
          duration: state.duration,
        };

        if (Number.isFinite(state.duration) && state.duration > 0) {
          callbacksRef.current.onTimeUpdate(state.position / 1000, state.duration / 1000);
        }

        if (
          prev &&
          !prev.paused &&
          prev.position > 1000 &&
          state.paused &&
          state.position === 0 &&
          !sdkStartingRef.current
        ) {
          callbacksRef.current.onEnded();
          return;
        }

        if (!sdkStartingRef.current) {
          callbacksRef.current.onStateChange(!state.paused);
        }
      });

      sdkPlayerRef.current = player;
      void player.connect().then((ok) => {
        if (!ok && !cancelled) {
          setSdkDisabledForSession(true);
        }
      });
    };

    if (window.Spotify?.Player) {
      initSdkPlayer();
    } else {
      const prevReady = window.onSpotifyWebPlaybackSDKReady;
      window.onSpotifyWebPlaybackSDKReady = () => {
        prevReady?.();
        initSdkPlayer();
      };
      if (!document.querySelector('script[src="https://sdk.scdn.co/spotify-player.js"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://sdk.scdn.co/spotify-player.js';
        tag.async = true;
        document.head.appendChild(tag);
      }
    }

    return () => {
      cancelled = true;
      if (sdkPlayerRef.current) {
        sdkPlayerRef.current.disconnect();
        sdkPlayerRef.current = null;
      }
      sdkDeviceIdRef.current = null;
      sdkLoadedTrackRef.current = null;
    };
  }, [effectiveMode]);

  // Handle track switches & play/pause in SDK mode
  useEffect(() => {
    if (effectiveMode !== 'sdk' || !trackId) return;
    const player = sdkPlayerRef.current;
    if (!player || !sdkDeviceIdRef.current) return;

    if (isPlaying) {
      if (sdkLoadedTrackRef.current !== trackId) {
        void startSdkPlaybackForTrack(trackId);
      } else {
        void player.activateElement?.().catch(() => {});
        void player.resume().catch(() => startSdkPlaybackForTrack(trackId));
      }
    } else if (sdkLoadedTrackRef.current === trackId) {
      void player.pause().catch(() => {});
    }
  }, [effectiveMode, trackId, isPlaying]);

  // Poll SDK playback progress for smooth scrubber motion
  useEffect(() => {
    if (effectiveMode !== 'sdk' || !isPlaying) return;
    const timer = window.setInterval(async () => {
      const state = await sdkPlayerRef.current?.getCurrentState?.().catch(() => null);
      if (!state || state.track_window?.current_track?.id !== trackIdRef.current) return;
      if (Number.isFinite(state.duration) && state.duration > 0) {
        callbacksRef.current.onTimeUpdate(state.position / 1000, state.duration / 1000);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [effectiveMode, isPlaying]);

  // =========================================================================
  // MODE B: Spotify Embed IFrame API (Works for Free accounts & fallback)
  // =========================================================================
  const embedHostRef = useRef<HTMLDivElement | null>(null);
  const embedControllerRef = useRef<SpotifyEmbedController | null>(null);
  const embedReadyRef = useRef(false);
  const embedLoadedTrackRef = useRef<string | null>(null);
  const embedLastStateRef = useRef<{ isPaused: boolean; positionMs: number; durationMs: number }>({
    isPaused: true,
    positionMs: 0,
    durationMs: 0,
  });
  const embedRequestedPlayAtRef = useRef<number>(0);

  useEffect(() => {
    if (effectiveMode !== 'embed' || !trackId) {
      if (embedControllerRef.current) {
        try {
          embedControllerRef.current.destroy();
        } catch {
          // ignore destroy errors
        }
        embedControllerRef.current = null;
      }
      embedReadyRef.current = false;
      embedLoadedTrackRef.current = null;
      return;
    }

    if (!/^[a-zA-Z0-9]{10,40}$/.test(trackId)) return;

    let cancelled = false;

    const attachController = (api: SpotifyIFrameApi) => {
      if (cancelled || !embedHostRef.current) return;

      // Reuse existing EmbedController across track changes so audio stays inside the same iframe
      if (embedControllerRef.current && embedReadyRef.current) {
        if (embedLoadedTrackRef.current !== trackId) {
          embedLoadedTrackRef.current = trackId;
          embedLastStateRef.current = { isPaused: true, positionMs: 0, durationMs: 0 };
          embedControllerRef.current.loadUri(`spotify:track:${trackId}`);
          if (isPlayingRef.current) {
            embedRequestedPlayAtRef.current = Date.now();
            embedControllerRef.current.play();
          }
        }
        return;
      }

      const mountTarget = document.createElement('div');
      embedHostRef.current.replaceChildren(mountTarget);
      embedReadyRef.current = false;
      embedLoadedTrackRef.current = trackId;
      embedLastStateRef.current = { isPaused: true, positionMs: 0, durationMs: 0 };

      api.createController(
        mountTarget,
        {
          uri: `spotify:track:${trackId}`,
          width: '100%',
          height: 80,
          theme: '0',
        },
        (controller) => {
          if (cancelled) {
            try {
              controller.destroy();
            } catch {
              // ignore
            }
            return;
          }

          embedControllerRef.current = controller;

          controller.addListener('ready', () => {
            if (cancelled) return;
            embedReadyRef.current = true;
            if (isPlayingRef.current) {
              embedRequestedPlayAtRef.current = Date.now();
              controller.play();
            }
          });

          controller.addListener('playback_update', (payload) => {
            if (cancelled) return;
            const data = (payload as {
              data?: { isPaused?: boolean; position?: number; duration?: number };
            })?.data;
            if (!data) return;

            const isPaused = Boolean(data.isPaused);
            const positionMs = Number(data.position) || 0;
            const durationMs = Number(data.duration) || 0;

            const prev = embedLastStateRef.current;
            embedLastStateRef.current = { isPaused, positionMs, durationMs };

            if (durationMs > 0) {
              callbacksRef.current.onTimeUpdate(positionMs / 1000, durationMs / 1000);
            }

            if (!isPaused) {
              setEmbedBlockedNotice(false);
              callbacksRef.current.onStateChange(true);
              return;
            }

            // Detect natural end of Embed preview/track
            const endedNaturally =
              !prev.isPaused &&
              prev.positionMs > 1000 &&
              durationMs > 0 &&
              (positionMs === 0 || prev.positionMs >= durationMs - 1500);

            if (endedNaturally) {
              callbacksRef.current.onEnded();
              return;
            }

            // Only push pause back to App state after our initial play attempt settles
            const withinStartupGrace = Date.now() - embedRequestedPlayAtRef.current < 1600;
            if (!withinStartupGrace) {
              callbacksRef.current.onStateChange(false);
            }
          });
        }
      );
    };

    if (window.__drivecastSpotifyIframeApi) {
      attachController(window.__drivecastSpotifyIframeApi);
    } else {
      const prevReady = window.onSpotifyIframeApiReady;
      window.onSpotifyIframeApiReady = (api) => {
        window.__drivecastSpotifyIframeApi = api;
        prevReady?.(api);
        attachController(api);
      };
      if (!document.querySelector('script[src="https://open.spotify.com/embed/iframe-api/v1"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://open.spotify.com/embed/iframe-api/v1';
        tag.async = true;
        document.head.appendChild(tag);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [effectiveMode, trackId]);

  // Sync play/pause to EmbedController + detect browser autoplay block
  useEffect(() => {
    if (effectiveMode !== 'embed') return;
    const ctrl = embedControllerRef.current;
    if (!ctrl || !embedReadyRef.current) return;

    if (isPlaying) {
      embedRequestedPlayAtRef.current = Date.now();
      ctrl.play();
      const timer = window.setTimeout(() => {
        if (
          isPlayingRef.current &&
          embedLastStateRef.current.isPaused &&
          embedLastStateRef.current.positionMs === 0
        ) {
          setEmbedBlockedNotice(true);
        }
      }, 1500);
      return () => window.clearTimeout(timer);
    }

    ctrl.pause();
    setEmbedBlockedNotice(false);
  }, [effectiveMode, isPlaying, trackId]);

  // Unified Seek handling for both SDK and Embed modes
  useEffect(() => {
    if (seekTargetSeconds === null || effectiveMode === 'none') return;

    if (effectiveMode === 'sdk' && sdkPlayerRef.current) {
      void sdkPlayerRef.current.seek(Math.max(0, Math.round(seekTargetSeconds * 1000))).catch(() => {});
      callbacksRef.current.onSeekHandled();
      return;
    }

    if (effectiveMode === 'embed' && embedControllerRef.current && embedReadyRef.current) {
      embedControllerRef.current.seek(Math.max(0, Math.round(seekTargetSeconds)));
      callbacksRef.current.onSeekHandled();
    }
  }, [seekTargetSeconds, effectiveMode]);

  if (effectiveMode !== 'embed') {
    return null;
  }

  const isCardVisible = embedBlockedNotice || forceShowCard;

  return (
    <div
      className={
        isCardVisible
          ? 'fixed bottom-[122px] lg:bottom-4 right-4 z-50 w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-slate-200 dark:border-white/15 bg-white/95 dark:bg-[#14171B]/95 backdrop-blur-md p-3 shadow-2xl space-y-2'
          : 'fixed -left-[9999px] top-0 w-[300px] h-[80px] opacity-0 pointer-events-none'
      }
      aria-hidden={!isCardVisible}
    >
      {isCardVisible && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <p className="text-[11px] font-medium text-slate-700 dark:text-zinc-300 truncate">
            {embedBlockedNotice
              ? `Tap Play inside Spotify to unlock audio${trackTitle ? ` · ${trackTitle}` : ''}`
              : trackTitle || 'Spotify Player'}
          </p>
          <button
            type="button"
            onClick={() => {
              setEmbedBlockedNotice(false);
              onDismissCard();
            }}
            className="min-h-[28px] min-w-[28px] rounded-full text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Hide Spotify card"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div ref={embedHostRef} className="w-full min-h-[80px] overflow-hidden rounded-xl" />
    </div>
  );
};
