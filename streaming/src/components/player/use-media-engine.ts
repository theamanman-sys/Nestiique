'use client';

import Hls from 'hls.js';
import { useCallback, useEffect, useRef, useState } from 'react';

export type EngineState = 'idle' | 'loading' | 'ready' | 'error';

export interface EngineError {
  message: string;
  recoverable: boolean;
}

export interface EngineSource {
  /** The media origin's own URL. */
  url: string;
  /**
   * This server's streaming URL for the same media, when the deployment
   * routes playback through its own origin. Preferred when present.
   */
  streamUrl?: string | null;
  container: string;
  mimeType: string;
}

/**
 * Media engine.
 *
 * HLS is played with hls.js everywhere MSE is available and natively on
 * platforms that ship it (Safari/iOS). Progressive MP4/WebM goes straight to the
 * `<video>` element.
 *
 * When the source offers a server URL, playback goes through this server
 * first — that is what makes byte-range seeking work on origins that do not
 * support it and keeps the origin URL private. If that path fails, the engine
 * falls back to the origin once, so a broken proxy never becomes a dead
 * player.
 *
 * MPEG-DASH is deliberately **not** wired up: dash.js is a large dependency and
 * this build has no DASH playback to stand behind. When the chosen source is
 * DASH, the player reports that honestly instead of showing a broken screen.
 */
export function useMediaEngine(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  source: EngineSource | null,
  opts: { maxQuality?: number; dataSaver?: boolean },
) {
  const [state, setState] = useState<EngineState>('idle');
  const [error, setError] = useState<EngineError | null>(null);
  const [levels, setLevels] = useState<Array<{ index: number; height: number; bitrate: number }>>([]);
  const [currentLevel, setCurrentLevel] = useState(-1);
  const [audioTracks, setAudioTracks] = useState<Array<{ index: number; lang: string | null; name: string | null }>>([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState(-1);
  const hlsRef = useRef<Hls | null>(null);

  const destroy = useCallback(() => {
    const hls = hlsRef.current;
    if (hls) {
      hls.destroy();
      hlsRef.current = null;
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !source) return;

    setError(null);
    setLevels([]);
    setCurrentLevel(-1);
    setAudioTracks([]);
    setCurrentAudioTrack(-1);

    if (source.container === 'dash') {
      setState('error');
      setError({
        message:
          'This source is MPEG-DASH. This build plays HLS and progressive files; add a DASH-capable player or an HLS rendition for this title.',
        recoverable: false,
      });
      return;
    }

    const preferred = source.streamUrl || source.url;
    let fellBack = false;

    /** Start playback from a given URL. */
    const start = (url: string) => {
      if (source.container === 'mp4' || source.container === 'webm') {
        video.src = url;
        setState('loading');
        return;
      }

      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
        setState('loading');
        return;
      }

      if (!Hls.isSupported()) {
        setState('error');
        setError({
          message: 'This browser cannot play HLS streams natively and does not support MSE.',
          recoverable: false,
        });
        return;
      }

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60,
        maxBufferLength: opts.dataSaver ? 20 : 60,
        startLevel: opts.maxQuality ? -1 : 0,
      });
      hlsRef.current = hls;
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        setLevels(
          data.levels
            .map((level, index) => ({
              index,
              height: level.height ?? 0,
              bitrate: level.bitrate ?? 0,
            }))
            .sort((a, b) => b.height - a.height),
        );
        setState('ready');
        // HLS can carry alternate audio renditions. Expose the ones the engine
        // actually parsed, so the control never offers a track that cannot play.
        setAudioTracks(
          hls.audioTracks.map((track, index) => ({
            index,
            lang: track.lang ?? null,
            name: track.name ?? null,
          })),
        );
        setCurrentAudioTrack(hls.audioTrack);
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        setCurrentLevel(data.level);
      });
      hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_event, data) => {
        setCurrentAudioTrack(data.id);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setState('loading');
          setError({ message: 'The stream connection dropped. Retrying…', recoverable: true });
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          setError({ message: 'The stream could not be decoded. Recovering…', recoverable: true });
          hls.recoverMediaError();
          return;
        }
        if (!fellBack && preferred !== source.url) {
          fellBack = true;
          destroy();
          start(source.url);
          return;
        }
        setState('error');
        setError({
          message: `Playback failed: ${data.details || data.type}`,
          recoverable: true,
        });
      });

      hls.loadSource(url);
    };

    start(preferred);

    // A progressive file that fails to load surfaces on the element itself.
    const onElementError = () => {
      if (!fellBack && preferred !== source.url) {
        fellBack = true;
        start(source.url);
        return;
      }
      setState('error');
      setError({
        message: 'This file could not be played. The media origin may be unavailable.',
        recoverable: true,
      });
    };
    video.addEventListener('error', onElementError);

    return () => {
      video.removeEventListener('error', onElementError);
      destroy();
    };
  }, [source, destroy, opts.dataSaver, opts.maxQuality, videoRef]);

  const setQuality = useCallback((height: number) => {
    const hls = hlsRef.current;
    if (!hls) return;
    if (height === 0) {
      hls.currentLevel = -1;
      setCurrentLevel(-1);
      return;
    }
    const level = hls.levels.findIndex((item) => (item.height ?? 0) === height);
    if (level >= 0) {
      hls.currentLevel = level;
    }
  }, []);

  const setAudioTrack = useCallback((index: number) => {
    const hls = hlsRef.current;
    if (!hls || index < 0 || index >= hls.audioTracks.length) return;
    hls.audioTrack = index;
    setCurrentAudioTrack(index);
  }, []);

  return {
    state,
    error,
    levels,
    currentLevel,
    setQuality,
    audioTracks,
    currentAudioTrack,
    setAudioTrack,
    destroy,
    setError,
  };
}
