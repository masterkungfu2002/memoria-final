"use client";

import { useEffect, useRef } from "react";

type Props = {
  url: string;
  autoPlay?: boolean;
  onPlaybackChange: (playing: boolean) => void;
  onEnded?: () => void;
};

// YouTube's iframe API keeps native controls (including pause) in sync with music.
type Player = { destroy: () => void };
type YouTubeAPI = { Player: new (element: HTMLElement, options: object) => Player };
let youtubeReady: Promise<YouTubeAPI> | undefined;
function loadYouTube() {
  return youtubeReady ??= new Promise<YouTubeAPI>((resolve) => {
    const target = window as typeof window & { YT?: YouTubeAPI; onYouTubeIframeAPIReady?: () => void };
    if (target.YT?.Player) return resolve(target.YT);
    const previous = target.onYouTubeIframeAPIReady;
    target.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (target.YT) resolve(target.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(script);
  });
}

export function MemoryVideo({ url, autoPlay = false, onPlaybackChange, onEnded }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ onPlaybackChange, onEnded });
  useEffect(() => { callbacks.current = { onPlaybackChange, onEnded }; });
  const youtubeId = url.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?.*?v=|embed\/|shorts\/))([\w-]{11})/)?.[1];
  const driveId = url.match(/\/d\/([\w-]+)/)?.[1];
  const source = driveId ? `https://drive.google.com/uc?export=view&id=${driveId}` : url;

  useEffect(() => {
    let disposed = false;
    let player: Player | undefined;
    if (youtubeId && host.current) {
      // Reserve audio before autoplay, even while the API is loading/buffering.
      if (autoPlay) callbacks.current.onPlaybackChange(true);
      const mount = document.createElement("div");
      host.current.appendChild(mount);
      void loadYouTube().then((api) => {
        if (disposed) return;
        player = new api.Player(mount, {
          host: "https://www.youtube-nocookie.com",
          videoId: youtubeId,
          width: "100%", height: "100%",
          playerVars: { autoplay: autoPlay ? 1 : 0, controls: 1, playsinline: 1, rel: 0 },
          events: {
            onStateChange: ({ data }: { data: number }) => {
              if (disposed) return;
              // Keep music paused during buffering; release on pause/end/cued.
              callbacks.current.onPlaybackChange(data === 1 || data === 3);
              if (data === 0) callbacks.current.onEnded?.();
            },
            onError: () => callbacks.current.onPlaybackChange(false),
            onAutoplayBlocked: () => callbacks.current.onPlaybackChange(false),
          },
        });
      });
      return () => {
        disposed = true;
        player?.destroy();
        mount.remove();
        callbacks.current.onPlaybackChange(false);
      };
    }
    const element = video.current;
    if (autoPlay && element) {
      callbacks.current.onPlaybackChange(true);
      void element.play().catch(() => {
        if (!disposed) callbacks.current.onPlaybackChange(false);
      });
    }
    return () => {
      disposed = true;
      element?.pause();
      callbacks.current.onPlaybackChange(false);
    };
  }, [youtubeId, source, autoPlay]);

  return youtubeId ? <div ref={host} className="absolute inset-0 h-full w-full [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0" /> : (
    <video ref={video} src={source} controls playsInline preload="metadata"
      onPlay={() => onPlaybackChange(true)} onPlaying={() => onPlaybackChange(true)}
      onPause={() => onPlaybackChange(false)} onError={() => onPlaybackChange(false)}
      onEnded={() => { onPlaybackChange(false); onEnded?.(); }}
      className="absolute inset-0 h-full w-full object-contain" />
  );
}
