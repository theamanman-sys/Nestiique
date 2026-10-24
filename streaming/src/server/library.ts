import 'server-only';

import { getActiveViewer } from '@/server/auth';
import {
  listCollections,
  listContinueWatching,
  listDownloads,
  listFavorites,
  listHistory,
  listWatchlist,
} from '@/server/db/repository';
import { toSnapshotEntry, type LibraryEntry } from '@/lib/library';
import type {
  DownloadJob,
  ProjectInstruction,
  UserCollection,
  ViewingHistoryEntry,
  ViewingProgress,
} from '@/types/app';

export interface LibraryPayload {
  watchlist: LibraryEntry[];
  favorites: LibraryEntry[];
  progress: ViewingProgress[];
  history: ViewingHistoryEntry[];
  collections: UserCollection[];
  downloads: DownloadJob[];
  instructions: ProjectInstruction | null;
}

export async function loadLibrary(): Promise<LibraryPayload | null> {
  const viewer = await getActiveViewer();
  if (!viewer?.profile) return null;
  const profileId = viewer.profile.id;

  const [watchlist, favorites, progress, history, collections, downloads] = await Promise.all([
    listWatchlist(profileId),
    listFavorites(profileId),
    listContinueWatching(profileId, 100),
    listHistory(profileId, 200),
    listCollections(profileId),
    listDownloads(profileId),
  ]);

  return {
    watchlist: watchlist.map(toSnapshotEntry),
    favorites: favorites.map(toSnapshotEntry),
    progress,
    history,
    collections,
    downloads,
    instructions: null,
  };
}