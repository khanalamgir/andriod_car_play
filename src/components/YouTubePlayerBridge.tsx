import React, { useEffect, useRef } from 'react';

interface YouTubePlayerBridgeProps {
  videoId: string | null;
  isPlaying: boolean;
  playbackRate: number;
  seekTargetSeconds: number | null;
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onEnded: () => void;
  onStateChange: (playing: boolean) => void;
  onSeekHandled: () => void;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YouTubePlayerBridge: React.FC<YouTubePlayerBridgeProps> = ({
  videoId,
  isPlaying,
  playbackRate,
  seekTargetSeconds,
  onTimeUpdate,
  onEnded,
  onStateChange,
  onSeekHandled,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);

  const callbacksRef = useRef({ onTimeUpdate, onEnded, onStateChange });
  callbacksRef.current = { onTimeUpdate, onEnded, onStateChange };

  useEffect(() => {
    if (!videoId) {
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
        readyRef.current = false;
      }
      return;
    }

    // Validate strict 11-character YouTube video ID
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return;

    let cancelled = false;

    const mountPlayer = () => {
      if (cancelled || !containerRef.current || !window.YT?.Player) return;
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
      readyRef.current = false;

      const host = document.createElement('div');
      containerRef.current.replaceChildren(host);

      playerRef.current = new window.YT.Player(host, {
        videoId,
        playerVars: {
          autoplay: isPlaying ? 1 : 0,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          // YouTube refuses to play embeds whose origin it cannot verify
          // ("Error 153") — the Android app's WebView origin must be passed.
          origin: window.location.origin,
          widget_referrer: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            readyRef.current = true;
            e.target.setPlaybackRate(playbackRate);
            if (isPlaying) e.target.playVideo();
          },
          onStateChange: (e) => {
            if (cancelled) return;
            const YTState = window.YT?.PlayerState;
            if (e.data === (YTState?.PLAYING ?? 1)) {
              callbacksRef.current.onStateChange(true);
            } else if (e.data === (YTState?.PAUSED ?? 2)) {
              callbacksRef.current.onStateChange(false);
            } else if (e.data === (YTState?.ENDED ?? 0)) {
              callbacksRef.current.onEnded();
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      mountPlayer();
    } else {
      const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existing) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prevCallback?.();
        mountPlayer();
      };
    }

    return () => {
      cancelled = true;
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
        readyRef.current = false;
      }
    };
  }, [videoId]);

  useEffect(() => {
    if (!playerRef.current || !readyRef.current) return;
    if (isPlaying) playerRef.current.playVideo();
    else playerRef.current.pauseVideo();
  }, [isPlaying]);

  useEffect(() => {
    if (!playerRef.current || !readyRef.current) return;
    playerRef.current.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  useEffect(() => {
    if (seekTargetSeconds === null || !playerRef.current || !readyRef.current) return;
    playerRef.current.seekTo(seekTargetSeconds, true);
    onSeekHandled();
  }, [seekTargetSeconds, onSeekHandled]);

  useEffect(() => {
    if (!videoId) return;
    const timer = setInterval(() => {
      if (!playerRef.current || !readyRef.current) return;
      const cur = playerRef.current.getCurrentTime?.() ?? 0;
      const dur = playerRef.current.getDuration?.() ?? 0;
      if (Number.isFinite(cur) && Number.isFinite(dur) && dur > 0) {
        callbacksRef.current.onTimeUpdate(cur, dur);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [videoId]);

  if (!videoId) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-black aspect-video w-full">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
};
