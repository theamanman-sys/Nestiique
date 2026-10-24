'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn, clamp } from '@/lib/cn';
import { formatClock } from '@/lib/format';
import type { MediaSource } from '@/types/catalog';
import type { PlaybackSettings } from '@/types/app';
import { useMediaEngine } from './use-media-engine';
import { Button, Spinner } from '@/components/ui/button';
import { Popover } from '@/components/ui/popover';
import { Artwork } from '@/components/artwork';
import {
  IconAlert,
  IconChevronLeft,
  IconMaximize,
  IconMinimize,
  IconPause,
  IconPip,
  IconPlay,
  IconSkipForward,
  IconSkipBack,
  IconSpeed,
  IconSubtitles,
  IconVolume,
  IconVolumeMute,
} from '@/components/ui/icon';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export interface PlayerProps {
  media: MediaSource[];
  posterUrl: string | null;
  titleName: string;
  subtitle?: string;
  /** Seconds to resume from, or null when there is nothing to resume. */
  startAtSeconds: number | null;
  nextEpisode?: { label: string; href: string } | null;
  /** Called every few seconds while playing, and once when leaving. */
  onProgress: (seconds: number, duration: number) => void;
  onEnded: () => void;
  defaultSpeed?: number;
  autoplayNext?: boolean;
  /** `ask` keeps the big play button as the only way to start. */
  startBehaviour?: PlaybackSettings['startBehaviour'];
  onExit: () => void;
}

export function VideoPlayer({
  media,
  posterUrl,
  titleName,
  subtitle,
  startAtSeconds,
  nextEpisode,
  onProgress,
  onEnded,
  defaultSpeed = 1,
  autoplayNext = true,
  startBehaviour = 'auto-muted',
  onExit,
}: PlayerProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [source, setSource] = useState<MediaSource | null>(media[0] ?? null);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [speed, setSpeed] = useState(defaultSpeed);
  const [subtitleLang, setSubtitleLang] = useState<string>('off');
  const [seekTarget, setSeekTarget] = useState<number | null>(null);
  /**
   * Picture-in-Picture support is a client-only capability. Reading it during
   * render would produce different markup on the server and the client, so it
   * is resolved after mount.
   */
  const [pipSupported, setPipSupported] = useState(false);
  const [showSkipIntro, setShowSkipIntro] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [nextArmed, setNextArmed] = useState(false);
  /**
   * True when the browser refused to autoplay with sound and the stream started
   * muted instead. Drives the visible Unmute prompt — silently starting muted
   * is how viewers end up thinking the player is broken.
   */
  const [autostartedMuted, setAutostartedMuted] = useState(false);

  const engine = useMediaEngine(videoRef, source, {});

  // --- Source resolution ---------------------------------------------------
  const playable = useCallback(() => media.filter((item) => Boolean(item.url)), [media]);

  useEffect(() => {
    if (media.length === 0) return;
    const first = playable()[0];
    if (first) setSource(first);
  }, [media, playable]);

  // --- Element wiring ------------------------------------------------------
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onLoadedMetadata = () => {
      setDuration(video.duration || 0);
      setBuffering(false);
      if (startAtSeconds && startAtSeconds > 30 && video.duration && startAtSeconds < video.duration - 30) {
        video.currentTime = startAtSeconds;
      }
      video.playbackRate = speed;

      // `ask` means the viewer decides when playback starts. The big play
      // button below is the only control, so nothing happens here.
      if (startBehaviour === 'ask') return;

      // Otherwise start by itself. Browsers block *unmuted* autoplay unless the
      // visitor has interacted with the site, so try with sound first and fall
      // back to muted — an already-consented session is the common case, and
      // when it is not we still get picture instead of a dead screen.
      void (async () => {
        if (video.paused) {
          try {
            await video.play();
            setAutostartedMuted(false);
            return;
          } catch {
            // Blocked. Fall through to the muted attempt.
          }
        }
        try {
          video.muted = true;
          await video.play();
          setAutostartedMuted(true);
        } catch {
          // Even muted autoplay was refused. The big play button stays visible
          // and the viewer is one click away, which is all a browser permits.
          if (video.paused) setMuted(true);
        }
      })();
    };
    const onTimeUpdate = () => {
      setCurrentTime(video.currentTime);
      if (video.buffered.length > 0) setBuffered(video.buffered.end(video.buffered.length - 1));
    };
    const onPlay = () => {
      setPlaying(true);
      setBuffering(false);
    };
    const onPause = () => {
      setPlaying(false);
      onProgress(video.currentTime, video.duration || 0);
    };
    const onWaiting = () => setBuffering(true);
    const onCanPlay = () => setBuffering(false);
    const onVolumeChange = () => {
      setVolume(video.volume);
      setMuted(video.muted);
    };
    const onEndedInternal = () => {
      onProgress(video.duration || 0, video.duration || 0);
      onEnded();
      if (nextEpisode && autoplayNext) {
        setNextArmed(true);
      }
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('canplay', onCanPlay);
    video.addEventListener('volumechange', onVolumeChange);
    video.addEventListener('ended', onEndedInternal);

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('volumechange', onVolumeChange);
      video.removeEventListener('ended', onEndedInternal);
    };
  }, [onEnded, onProgress, speed, startAtSeconds, autoplayNext, nextEpisode, startBehaviour]);

  // Periodic progress reporting (10s) plus a final report on unmount.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const timer = setInterval(() => {
      if (!video.paused && video.currentTime > 0) {
        onProgress(video.currentTime, video.duration || 0);
      }
    }, 10000);
    return () => {
      clearInterval(timer);
      // Flush the final position using the element captured here, not the ref,
      // so the report cannot read a different (or null) node at cleanup time.
      if (video.currentTime > 0) {
        onProgress(video.currentTime, video.duration || 0);
      }
    };
  }, [onProgress]);

  // --- Intro skip window (only when the manifest declares one) --------------
  useEffect(() => {
    const intro = source?.intro;
    if (!intro) {
      setShowSkipIntro(false);
      return;
    }
    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video) return;
      setShowSkipIntro(video.currentTime >= intro.start && video.currentTime < intro.end);
    }, 500);
    return () => clearInterval(timer);
  }, [source]);

  // --- Controls ------------------------------------------------------------
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => setBuffering(false));
    else video.pause();
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = clamp(video.currentTime + delta, 0, video.duration || 0);
  }, []);

  const seekTo = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = value;
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    // Unmuting by hand retires the "started silent" prompt.
    if (!video.muted) setAutostartedMuted(false);
  }, []);

  const changeVolume = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = clamp(value, 0, 1);
    video.muted = value === 0;
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const shell = shellRef.current;
    if (!shell) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shell.requestFullscreen();
    } catch {
      setFullscreen((value) => !value);
    }
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      /* the browser refused; nothing to do but stay in fullscreen */
    }
  }, []);

  // --- Subtitle cycling ----------------------------------------------------
  // Declared before the keyboard effect below so the shortcut handler closes
  // over the current implementation rather than a stale binding.
  const cycleSubtitles = useCallback(() => {
    const tracks = source?.subtitles ?? [];
    if (tracks.length === 0) return;
    const index = tracks.findIndex((track) => track.lang === subtitleLang);
    const next = index + 1 >= tracks.length ? 'off' : tracks[index + 1]!.lang;
    setSubtitleLang(next);
    const video = videoRef.current;
    if (!video) return;
    for (const track of Array.from(video.textTracks)) track.mode = 'disabled' as TextTrackMode;
    if (next !== 'off') {
      const match = tracks.find((track) => track.lang === next);
      if (match) {
        const element = document.createElement('track');
        element.kind = 'subtitles';
        element.src = match.url;
        element.srclang = match.lang;
        element.default = false;
        video.appendChild(element);
        video.load();
        const created = video.textTracks[video.textTracks.length - 1];
        if (created) created.mode = 'showing';
      }
    }
  }, [source, subtitleLang]);

  // --- Keyboard shortcuts --------------------------------------------------
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      switch (event.key) {
        case ' ':
        case 'k':
          event.preventDefault();
          togglePlay();
          break;
        case 'ArrowRight':
        case 'l':
          event.preventDefault();
          seekBy(event.key === 'ArrowRight' ? 5 : 10);
          break;
        case 'ArrowLeft':
        case 'j':
          event.preventDefault();
          seekBy(event.key === 'ArrowLeft' ? -5 : -10);
          break;
        case 'ArrowUp':
          event.preventDefault();
          changeVolume((videoRef.current?.volume ?? 0) + 0.05);
          break;
        case 'ArrowDown':
          event.preventDefault();
          changeVolume((videoRef.current?.volume ?? 1) - 0.05);
          break;
        case 'm':
          toggleMute();
          break;
        case 'f':
          void toggleFullscreen();
          break;
        case 'p':
          void togglePip();
          break;
        case 'c':
          cycleSubtitles();
          break;
        case 'Escape':
          onExit();
          break;
        case 'Home':
          seekTo(0);
          break;
        default:
          if (/^[0-9]$/.test(event.key) && duration > 0) {
            seekTo((duration * Number(event.key)) / 10);
          }
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [
    changeVolume,
    cycleSubtitles,
    duration,
    onExit,
    seekBy,
    seekTo,
    toggleFullscreen,
    toggleMute,
    togglePip,
    togglePlay,
  ]);

  // --- Chrome auto-hide --------------------------------------------------
  const pokeChrome = useCallback(() => {
    setChromeVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      const video = videoRef.current;
      if (video && !video.paused) setChromeVisible(false);
    }, 2800);
  }, []);

  useEffect(() => {
    pokeChrome();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [pokeChrome]);

  useEffect(() => {
    setPipSupported(typeof document !== 'undefined' && 'pictureInPictureEnabled' in document);
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  if (media.length === 0) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-black px-6 text-center">
        <IconAlert size={28} className="text-warning" />
        <h1 className="text-lg font-semibold text-white">No media source is connected</h1>
        <p className="max-w-md text-[13px] text-white/60">
          This title has metadata but no licensed stream in this deployment. Add it to
          CINEXA_MEDIA_MANIFEST to make it playable.
        </p>
        <Button variant="secondary" size="sm" onClick={onExit}>
          Back
        </Button>
      </div>
    );
  }

  const percent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPercent = duration > 0 ? (buffered / duration) * 100 : 0;
  const intro = source?.intro;

  return (
    <div
      ref={shellRef}
      onMouseMove={pokeChrome}
      onTouchStart={pokeChrome}
      className={cn(
        'relative aspect-video w-full overflow-hidden bg-black select-none',
        fullscreen && 'h-dvh w-screen',
      )}
    >
      <video
        ref={videoRef}
        poster={posterUrl ?? undefined}
        playsInline
        /* The server-served URL is same-origin, so CORS mode is not needed. */
        crossOrigin={source?.streamUrl ? undefined : 'anonymous'}
        className="h-full w-full bg-black object-contain"
        onClick={togglePlay}
        onDoubleClick={() => void toggleFullscreen()}
      >
        {source?.container === 'hls' ? (
          <track kind="metadata" />
        ) : null}
      </video>

      {engine.error ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center">
          <IconAlert size={26} className="text-warning" />
          <p className="max-w-md text-[13.5px] text-white/85">{engine.error.message}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {engine.error.recoverable ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  engine.setError(null);
                  const video = videoRef.current;
                  if (video) void video.play().catch(() => undefined);
                }}
              >
                Try again
              </Button>
            ) : null}
            {media.length > 1 ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const index = media.findIndex((item) => item.id === source?.id);
                  setSource(media[(index + 1) % media.length] ?? null);
                }}
              >
                Use another source
              </Button>
            ) : null}
            <Button size="sm" variant="ghost" onClick={onExit}>
              Back to title
            </Button>
          </div>
        </div>
      ) : null}

      {buffering && !engine.error ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/45 text-white">
            <Spinner size={22} />
          </span>
        </div>
      ) : null}

      {nextArmed && nextEpisode ? (
        <div className="absolute right-4 bottom-24 w-72 rounded-xl border border-white/15 bg-black/85 p-4 shadow-pop backdrop-blur">
          <p className="text-[11.5px] uppercase tracking-[0.12em] text-white/50">Up next</p>
          <p className="mt-1 text-[13.5px] font-semibold text-white">{nextEpisode.label}</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="primary" onClick={() => router.push(nextEpisode.href)}>
              Play now
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setNextArmed(false)}>
              Dismiss
            </Button>
          </div>
        </div>
      ) : null}

      {showSkipIntro && intro ? (
        <Button
          variant="glass"
          size="sm"
          onClick={() => seekTo(intro.end)}
          className="absolute bottom-28 right-4"
        >
          Skip intro
        </Button>
      ) : null}

      {/* Controls */}
      <div
        className={cn(
          'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-4 pb-3 pt-10 transition-opacity duration-300',
          chromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        {/* Seek bar */}
        <div className="group/seek relative mb-3">
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="absolute inset-y-0 left-0 bg-white/30"
              style={{ width: `${bufferedPercent}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 bg-accent"
              style={{ width: `${percent}%` }}
            />
            {seekTarget !== null ? (
              <div
                className="absolute inset-y-0 left-0 bg-white/45"
                style={{ width: `${(seekTarget / (duration || 1)) * 100}%` }}
              />
            ) : null}
          </div>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={seekTarget ?? currentTime}
            aria-label="Seek"
            onChange={(event) => setSeekTarget(Number(event.target.value))}
            onPointerUp={(event) => {
              seekTo(Number((event.target as HTMLInputElement).value));
              setSeekTarget(null);
            }}
            onKeyUp={(event) => {
              if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                seekTo(Number((event.target as HTMLInputElement).value));
                setSeekTarget(null);
              }
            }}
            className="absolute inset-0 h-4 w-full cursor-pointer opacity-0"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <IconControlButton label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
            {playing ? <IconPause size={20} /> : <IconPlay size={20} />}
          </IconControlButton>

          <IconControlButton label="Back 10 seconds" onClick={() => seekBy(-10)}>
            <IconSkipBack size={19} />
          </IconControlButton>
          <IconControlButton label="Forward 10 seconds" onClick={() => seekBy(10)}>
            <IconSkipForward size={19} />
          </IconControlButton>

          <div className="group/vol flex items-center gap-1.5">
            <IconControlButton label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
              {muted || volume === 0 ? <IconVolumeMute size={19} /> : <IconVolume size={19} />}
            </IconControlButton>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              aria-label="Volume"
              onChange={(event) => changeVolume(Number(event.target.value))}
              className="h-1 w-0 cursor-pointer appearance-none rounded-full bg-white/25 opacity-0 transition-all duration-200 group-hover/vol:w-20 group-hover/vol:opacity-100 focus:w-20 focus:opacity-100 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
            />
          </div>

          <span className="ml-1 font-mono text-[12px] text-white/85">
            {formatClock(currentTime)} <span className="text-white/40">/ {formatClock(duration)}</span>
          </span>

          <div className="ml-auto flex items-center gap-1.5">
            {engine.levels.length > 1 ? (
              <Popover
                label="Playback quality"
                width={210}
                trigger={({ toggle, open, ref }) => (
                  <button
                    ref={ref}
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    className="rounded-md px-2 py-1 text-[12px] font-medium text-white/80 transition-colors hover:bg-white/10"
                  >
                    {engine.currentLevel >= 0 && engine.levels.find((level) => level.index === engine.currentLevel)?.height
                      ? `${engine.levels.find((level) => level.index === engine.currentLevel)?.height}p`
                      : 'Auto'}
                  </button>
                )}
              >
                <ul className="p-1.5">
                  <li>
                    <button
                      type="button"
                      onClick={() => engine.setQuality(0)}
                      className={cn(
                        'w-full rounded-md px-3 py-2 text-left text-[12.5px] transition-colors',
                        engine.currentLevel === -1 ? 'bg-accent/15 text-fg' : 'text-muted hover:bg-white/8 hover:text-fg',
                      )}
                    >
                      Auto (adaptive)
                    </button>
                  </li>
                  {engine.levels.map((level) => (
                    <li key={level.index}>
                      <button
                        type="button"
                        onClick={() => engine.setQuality(level.height)}
                        className={cn(
                          'w-full rounded-md px-3 py-2 text-left text-[12.5px] transition-colors',
                          engine.currentLevel === level.index
                            ? 'bg-accent/15 text-fg'
                            : 'text-muted hover:bg-white/8 hover:text-fg',
                        )}
                      >
                        {level.height || 'Auto'}p · {Math.round(level.bitrate / 1000)} kbps
                      </button>
                    </li>
                  ))}
                </ul>
              </Popover>
            ) : null}

            <Popover
              label="Playback speed"
              width={170}
              trigger={({ toggle, open, ref }) => (
                <IconControlButton
                  label={`Playback speed: ${speed}x`}
                  onClick={toggle}
                  active={open}
                  ref={ref}
                >
                  <span className="flex items-center gap-1 text-[12px] font-semibold">
                    <IconSpeed size={17} />
                    {speed}×
                  </span>
                </IconControlButton>
              )}
            >
              <ul className="p-1.5">
                {SPEEDS.map((value) => (
                  <li key={value}>
                    <button
                      type="button"
                      onClick={() => {
                        setSpeed(value);
                        if (videoRef.current) videoRef.current.playbackRate = value;
                      }}
                      className={cn(
                        'w-full rounded-md px-3 py-2 text-left text-[12.5px] transition-colors',
                        speed === value ? 'bg-accent/15 text-fg' : 'text-muted hover:bg-white/8 hover:text-fg',
                      )}
                    >
                      {value === 1 ? 'Normal' : `${value}×`}
                    </button>
                  </li>
                ))}
              </ul>
            </Popover>

            {(source?.subtitles.length ?? 0) > 0 ? (
              <Popover
                label="Subtitles"
                width={200}
                trigger={({ toggle, open, ref }) => (
                  <IconControlButton label="Subtitles" onClick={toggle} active={open || subtitleLang !== 'off'} ref={ref}>
                    <IconSubtitles size={19} />
                  </IconControlButton>
                )}
              >
                <ul className="p-1.5">
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setSubtitleLang('off');
                        const video = videoRef.current;
                        if (video) for (const track of Array.from(video.textTracks)) track.mode = 'disabled' as TextTrackMode;
                      }}
                      className="w-full rounded-md px-3 py-2 text-left text-[12.5px] text-muted hover:bg-white/8 hover:text-fg"
                    >
                      Off
                    </button>
                  </li>
                  {source?.subtitles.map((track) => (
                    <li key={track.lang}>
                      <button
                        type="button"
                        onClick={() => cycleSubtitles()}
                        className="w-full rounded-md px-3 py-2 text-left text-[12.5px] text-muted hover:bg-white/8 hover:text-fg"
                      >
                        {track.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </Popover>
            ) : (
              <IconControlButton label="No subtitles in this source" disabled>
                <IconSubtitles size={19} className="opacity-40" />
              </IconControlButton>
            )}

            {engine.audioTracks.length > 1 ? (
              <Popover
                label="Audio track"
                width={200}
                trigger={({ toggle, open, ref }) => (
                  <IconControlButton label="Audio track" onClick={toggle} active={open} ref={ref}>
                    <IconVolume size={19} />
                  </IconControlButton>
                )}
              >
                <ul className="p-1.5">
                  {engine.audioTracks.map((track) => (
                    <li key={track.index}>
                      <button
                        type="button"
                        onClick={() => engine.setAudioTrack(track.index)}
                        className={cn(
                          'w-full rounded-md px-3 py-2 text-left text-[12.5px] transition-colors',
                          engine.currentAudioTrack === track.index
                            ? 'bg-accent/15 text-fg'
                            : 'text-muted hover:bg-white/8 hover:text-fg',
                        )}
                      >
                        {track.name || track.lang || `Track ${track.index + 1}`}
                      </button>
                    </li>
                  ))}
                </ul>
              </Popover>
            ) : null}

            {pipSupported ? (
              <IconControlButton label="Picture in picture" onClick={() => void togglePip()}>
                <IconPip size={19} />
              </IconControlButton>
            ) : null}

            <IconControlButton
              label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? <IconMinimize size={19} /> : <IconMaximize size={19} />}
            </IconControlButton>
          </div>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-3 text-[11.5px] text-white/45">
          <span className="truncate">
            {titleName}
            {subtitle ? ` · ${subtitle}` : ''}
            {source ? ` · ${source.label}` : ''}
          </span>
          <span className="hidden shrink-0 gap-3 sm:flex">
            <span>Space play/pause</span>
            <span>←→ seek</span>
            <span>F fullscreen</span>
            <span>Esc back</span>
          </span>
        </div>
      </div>

      {!playing && !buffering && !engine.error ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play"
          className="absolute inset-0 flex items-center justify-center bg-black/10"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-transform hover:scale-105">
            <IconPlay size={26} />
          </span>
        </button>
      ) : null}

      {/* The browser started this muted because it refused unmuted autoplay.
          Say so and offer the fix, rather than letting the viewer think the
          audio is broken. */}
      {playing && autostartedMuted && muted && !buffering ? (
        <button
          type="button"
          onClick={toggleMute}
          className="absolute left-1/2 top-6 z-30 -translate-x-1/2 animate-[fade-up_0.3s_ease-out] rounded-full border border-white/20 bg-black/65 px-4 py-2 text-[13px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-black/85"
        >
          <span className="flex items-center gap-2">
            <IconVolumeMute size={15} />
            Playing muted — tap for sound
          </span>
        </button>
      ) : null}

      {media.length > 1 ? (
        <div className="absolute right-4 top-4 flex gap-1.5">
          {media.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSource(item)}
              aria-pressed={source?.id === item.id}
              className={cn(
                'rounded-md px-2 py-1 text-[11px] font-medium backdrop-blur-sm transition-colors',
                source?.id === item.id
                  ? 'bg-accent text-accent-ink'
                  : 'bg-black/50 text-white/80 hover:bg-black/70',
              )}
            >
              {item.container.toUpperCase()}
            </button>
          ))}
        </div>
      ) : null}

      {engine.state === 'loading' && !engine.error ? (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <Artwork src={posterUrl} alt="" seed={titleName} kind="backdrop" sizes="400px" className="w-72 rounded-xl opacity-40 blur-md" />
        </div>
      ) : null}

      <Link
        href="#"
        onClick={(event) => {
          event.preventDefault();
          onExit();
        }}
        className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75"
        aria-label="Back to title"
      >
        <IconChevronLeft size={20} />
      </Link>
    </div>
  );
}

function IconControlButton({
  label,
  onClick,
  children,
  active = false,
  disabled = false,
  ref,
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        'flex h-9 min-w-9 items-center justify-center rounded-lg px-1.5 text-white/85 transition-colors',
        'hover:bg-white/12 hover:text-white disabled:pointer-events-none disabled:opacity-40',
        active && 'bg-white/15 text-white',
      )}
    >
      {children}
    </button>
  );
}