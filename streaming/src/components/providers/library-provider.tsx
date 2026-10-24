'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { LibraryTitleSnapshot } from '@/types/app';
import { useToast } from './toast-provider';

export interface ProgressEntry {
  titleId: string;
  positionSeconds: number;
  durationSeconds: number | null;
  completed: boolean;
  updatedAt: string;
}

interface LibraryState {
  watchlistIds: string[];
  favoriteIds: string[];
  progress: Record<string, ProgressEntry>;
  watchedIds: string[];
  loading: boolean;
}

interface LibraryContextValue extends LibraryState {
  toggleWatchlist: (titleId: string, snapshot: LibraryTitleSnapshot) => Promise<boolean>;
  toggleFavorite: (titleId: string) => Promise<boolean>;
  isInWatchlist: (titleId: string) => boolean;
  isFavorite: (titleId: string) => boolean;
  getProgress: (titleId: string) => ProgressEntry | null;
  isWatched: (titleId: string) => boolean;
  refresh: () => Promise<void>;
  reportPlaybackIssue: (titleId: string, titleName: string, detail: string) => Promise<void>;
}

const EMPTY: LibraryState = {
  watchlistIds: [],
  favoriteIds: [],
  progress: {},
  watchedIds: [],
  loading: true,
};

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({
  children,
  initialWatchlist = [],
  initialProgress = [],
}: {
  children: ReactNode;
  initialWatchlist?: string[];
  initialProgress?: ProgressEntry[];
}) {
  const [state, setState] = useState<LibraryState>(() => ({
    ...EMPTY,
    loading: false,
    watchlistIds: initialWatchlist,
    progress: Object.fromEntries(initialProgress.map((entry) => [entry.titleId, entry])),
    watchedIds: initialProgress.filter((entry) => entry.completed).map((entry) => entry.titleId),
  }));
  const { notify } = useToast();

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/library/state', { cache: 'no-store' });
      if (!response.ok) return;
      const body = (await response.json()) as {
        watchlistIds: string[];
        favoriteIds: string[];
        progress: ProgressEntry[];
        watchedIds: string[];
      };
      setState({
        watchlistIds: body.watchlistIds,
        favoriteIds: body.favoriteIds,
        watchedIds: body.watchedIds,
        progress: Object.fromEntries(body.progress.map((entry) => [entry.titleId, entry])),
        loading: false,
      });
    } catch {
      setState((current) => ({ ...current, loading: false }));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggleWatchlist = useCallback(
    async (titleId: string, snapshot: LibraryTitleSnapshot) => {
      const currentlyIn = state.watchlistIds.includes(titleId);
      setState((current) => ({
        ...current,
        watchlistIds: currentlyIn
          ? current.watchlistIds.filter((id) => id !== titleId)
          : [...current.watchlistIds, titleId],
      }));
      try {
        const response = await fetch('/api/library/watchlist', {
          method: currentlyIn ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ titleId, snapshot }),
        });
        if (!response.ok) throw new Error();
        notify(currentlyIn ? 'Removed from your watchlist' : 'Added to your watchlist');
        return !currentlyIn;
      } catch {
        await refresh();
        notify('Could not update your watchlist', 'error');
        return currentlyIn;
      }
    },
    [notify, refresh, state.watchlistIds],
  );

  const toggleFavorite = useCallback(
    async (titleId: string) => {
      const currentlyIn = state.favoriteIds.includes(titleId);
      setState((current) => ({
        ...current,
        favoriteIds: currentlyIn
          ? current.favoriteIds.filter((id) => id !== titleId)
          : [...current.favoriteIds, titleId],
      }));
      try {
        const response = await fetch('/api/library/favorite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ titleId }),
        });
        if (!response.ok) throw new Error();
        notify(currentlyIn ? 'Removed from favourites' : 'Added to favourites');
        return !currentlyIn;
      } catch {
        await refresh();
        notify('Could not update your favourites', 'error');
        return currentlyIn;
      }
    },
    [notify, refresh, state.favoriteIds],
  );

  const reportPlaybackIssue = useCallback(
    async (titleId: string, titleName: string, detail: string) => {
      try {
        const response = await fetch('/api/library/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ titleId, titleName, detail }),
        });
        if (!response.ok) throw new Error();
        notify('Thanks — the report was recorded for this profile.', 'info');
      } catch {
        notify('Could not send the report', 'error');
      }
    },
    [notify],
  );

  const value = useMemo<LibraryContextValue>(
    () => ({
      ...state,
      toggleWatchlist,
      toggleFavorite,
      isInWatchlist: (id) => state.watchlistIds.includes(id),
      isFavorite: (id) => state.favoriteIds.includes(id),
      getProgress: (id) => state.progress[id] ?? null,
      isWatched: (id) => state.watchedIds.includes(id),
      refresh,
      reportPlaybackIssue,
    }),
    [state, toggleWatchlist, toggleFavorite, refresh, reportPlaybackIssue],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext);
  if (!context) throw new Error('useLibrary must be used inside <LibraryProvider>');
  return context;
}

/** Build the snapshot the API needs from a catalog title. */
export function toSnapshot(title: {
  id: string;
  title: string;
  kind: 'movie' | 'series';
  posterUrl: string | null;
  backdropUrl: string | null;
  year: number | null;
  releaseDate: string | null;
  genres: string[];
  runtimeMinutes: number | null;
  certification: string | null;
  categories: string[];
  overview: string;
}): LibraryTitleSnapshot {
  return {
    id: title.id,
    title: title.title,
    kind: title.kind,
    posterUrl: title.posterUrl,
    backdropUrl: title.backdropUrl,
    year: title.year,
    releaseDate: title.releaseDate,
    genres: title.genres,
    runtimeMinutes: title.runtimeMinutes,
    certification: title.certification,
    categories: title.categories,
    overview: title.overview,
  };
}