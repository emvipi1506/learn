import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ExternalLink, Repeat } from 'lucide-react';

export interface YouTubeSyncPlayerHandle {
  seekTo: (seconds: number, autoPlay?: boolean) => void;
  play: () => void;
  pause: () => void;
  setRate: (rate: number) => void;
}

interface YTPlayerInstance {
  destroy: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: () => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    PLAYING: number;
    PAUSED: number;
    ENDED: number;
  };
}

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  const win = window as unknown as {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  };
  if (win.YT && typeof win.YT.Player === 'function') {
    return Promise.resolve(win.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      ytApiPromise = null;
      reject(new Error('Quá thời gian tải YouTube IFrame API'));
    }, 12000);

    const prevCallback = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (win.YT && typeof win.YT.Player === 'function') {
        resolve(win.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API không khả dụng'));
      }
    };

    const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (existingScript && !existingScript.getAttribute('data-loading')) {
      existingScript.remove();
    }
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.setAttribute('data-loading', '1');
      script.onload = () => {
        script.removeAttribute('data-loading');
      };
      script.onerror = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        script.remove();
        ytApiPromise = null;
        reject(new Error('Không tải được YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

interface YouTubeSyncPlayerProps {
  youtubeId: string;
  loopRange: { startSec: number; endSec: number } | null;
  onClearLoop?: () => void;
  onTimeUpdate?: (seconds: number) => void;
  playbackRate?: number;
  onRateChange?: (rate: number) => void;
}

export const YouTubeSyncPlayer = forwardRef<YouTubeSyncPlayerHandle, YouTubeSyncPlayerProps>(
  function YouTubeSyncPlayer(
    { youtubeId, loopRange, onClearLoop, onTimeUpdate, playbackRate = 1, onRateChange },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const [ready, setReady] = useState(false);
    const [embedError, setEmbedError] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);

    const loopRangeRef = useRef(loopRange);
    loopRangeRef.current = loopRange;
    const onTimeUpdateRef = useRef(onTimeUpdate);
    onTimeUpdateRef.current = onTimeUpdate;
    const rateRef = useRef(playbackRate);
    rateRef.current = playbackRate;
    const lastLoopSeekAtRef = useRef(0);

    useImperativeHandle(
      ref,
      () => ({
        seekTo: (seconds: number, autoPlay = true) => {
          const player = playerRef.current;
          if (!player) return;
          try {
            player.seekTo(Math.max(0, seconds), true);
            if (autoPlay) {
              player.playVideo();
            }
          } catch {
            // ignore player state errors
          }
        },
        play: () => {
          try {
            playerRef.current?.playVideo();
          } catch {
            // ignore
          }
        },
        pause: () => {
          try {
            playerRef.current?.pauseVideo();
          } catch {
            // ignore
          }
        },
        setRate: (rate: number) => {
          try {
            playerRef.current?.setPlaybackRate(rate);
          } catch {
            // ignore
          }
        },
      }),
      []
    );

    useEffect(() => {
      let cancelled = false;
      setReady(false);
      setEmbedError(false);
      setCurrentTime(0);

      loadYouTubeIframeApi()
        .then((YT) => {
          if (cancelled || !hostRef.current) return;
          hostRef.current.innerHTML = '';
          const mountNode = document.createElement('div');
          mountNode.className = 'w-full h-full';
          hostRef.current.appendChild(mountNode);

          const player = new YT.Player(mountNode, {
            videoId: youtubeId,
            width: '100%',
            height: '100%',
            playerVars: {
              rel: 0,
              modestbranding: 1,
              playsinline: 1, // Bắt buộc cho iOS Safari để không bung toàn màn hình
              enablejsapi: 1,
            },
            events: {
              onReady: () => {
                if (cancelled) return;
                setReady(true);
                try {
                  player.setPlaybackRate(rateRef.current);
                } catch {
                  // ignore
                }
              },
              onError: () => {
                if (!cancelled) setEmbedError(true);
              },
            },
          });

          playerRef.current = player;
        })
        .catch(() => {
          if (!cancelled) setEmbedError(true);
        });

      return () => {
        cancelled = true;
        try {
          playerRef.current?.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      };
    }, [youtubeId]);

    useEffect(() => {
      if (!ready || !playerRef.current) return;
      try {
        playerRef.current.setPlaybackRate(playbackRate);
      } catch {
        // ignore
      }
    }, [playbackRate, ready]);

    useEffect(() => {
      if (!ready) return;
      const timer = window.setInterval(() => {
        const player = playerRef.current;
        if (!player || typeof player.getCurrentTime !== 'function') return;
        const t = player.getCurrentTime();
        if (!Number.isFinite(t)) return;
        setCurrentTime(t);
        onTimeUpdateRef.current?.(t);

        const loop = loopRangeRef.current;
        if (loop && loop.endSec > loop.startSec) {
          const state = typeof player.getPlayerState === 'function' ? player.getPlayerState() : 1;
          const now = Date.now();
          if (state === 1 && t >= loop.endSec && now - lastLoopSeekAtRef.current > 700) {
            lastLoopSeekAtRef.current = now;
            player.seekTo(loop.startSec, true);
          }
        }
      }, 150);

      return () => window.clearInterval(timer);
    }, [ready]);

    return (
      <div className="space-y-2.5">
        <div className="relative aspect-video w-full bg-[#090807] border border-[#C5A059]/30 overflow-hidden">
          <div ref={hostRef} className="w-full h-full" />
          {!ready && !embedError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0A08]/90 text-xs text-[#968D80] gap-2 pointer-events-none">
              <div className="w-6 h-6 border border-[#C5A059] border-t-[#E2C88D] animate-spin" />
              <span className="font-crest tracking-widest uppercase text-[10px]">
                Đang triệu hồi trình phát YouTube...
              </span>
            </div>
          )}
          {embedError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0A08]/95 p-4 text-center gap-3">
              <p className="text-xs text-[#ECE6D8]">
                Video này không cho phép nhúng trực tiếp hoặc mạng đang chặn YouTube.
              </p>
              <a
                href={`https://www.youtube.com/watch?v=${youtubeId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#C5A059]/50 text-xs text-[#E2C88D] hover:bg-[#C5A059]/10"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Mở trên YouTube
              </a>
            </div>
          )}
        </div>

        {/* Thanh điều khiển tốc độ, vòng lặp A-B & link YouTube */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[#968D80] mr-1">Tốc độ:</span>
            {[0.75, 1, 1.25].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onRateChange?.(r)}
                className={`px-2 py-1 border text-[11px] cursor-pointer transition ${
                  playbackRate === r
                    ? 'border-[#E2C88D] bg-[#C5A059]/20 text-[#E2C88D] font-semibold'
                    : 'border-[#C5A059]/20 bg-[#12100E] text-[#968D80] hover:text-[#ECE6D8]'
                }`}
              >
                {r}x
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {loopRange && (
              <button
                type="button"
                onClick={onClearLoop}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#8E2933] bg-[#8E2933]/25 text-[#F2B5BC] text-[11px] cursor-pointer hover:bg-[#8E2933]/35"
                title="Bấm để tắt lặp 1 câu"
              >
                <Repeat className="w-3 h-3 animate-pulse" />
                Đang lặp A-B ({Math.floor(currentTime)}s) · Tắt
              </button>
            )}
            <a
              href={`https://www.youtube.com/watch?v=${youtubeId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-[#968D80] hover:text-[#E2C88D]"
            >
              <ExternalLink className="w-3 h-3" />
              YouTube
            </a>
          </div>
        </div>
      </div>
    );
  }
);
