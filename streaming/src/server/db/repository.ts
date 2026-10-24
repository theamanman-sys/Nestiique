import 'server-only';

/**
 * Repository layer.
 *
 * Every read/write in the application goes through these functions. They talk
 * to the JSON development store today; a PostgreSQL implementation against
 * `db/schema.sql` can replace them without any change to routes or UI.
 *
 * Every function takes the *profile or account id resolved from the session* —
 * never an id supplied by the client. That is what stops one viewer reaching
 * another viewer's library.
 */

import { newId, sha256 } from '@/server/crypto';
import {
  defaultAppearance,
  defaultDownloads,
  defaultNotifications,
  defaultPlayback,
  defaultPrivacy,
} from '@/lib/settings-defaults';
import { defaultInstructions } from '@/lib/instructions-defaults';
import type {
  Account,
  AppNotification,
  DeploymentSettings,
  DownloadJob,
  LibraryTitleSnapshot,
  NotificationKind,
  Profile,
  ProjectInstruction,
  ProjectInstructionVersion,
  UserCollection,
  UserSettings,
  ViewingHistoryEntry,
  ViewingProgress,
} from '@/types/app';
import { db, makeSettings, mutate, sessionExpiry } from './store';

// --- Accounts --------------------------------------------------------------

export async function findAccountByEmail(email: string): Promise<Account | null> {
  const data = await db();
  const needle = email.trim().toLowerCase();
  return Object.values(data.accounts).find((a) => a.email.toLowerCase() === needle) ?? null;
}

export async function findAccountById(id: string): Promise<Account | null> {
  const data = await db();
  return data.accounts[id] ?? null;
}

export async function createAccount(input: {
  email: string;
  passwordHash: string;
  name?: string;
  isDemo?: boolean;
  isGuest?: boolean;
  role?: 'admin' | 'viewer';
}): Promise<{ account: Account; profile: Profile }> {
  return mutate((data) => {
    const id = newId();
    const now = new Date().toISOString();
    const account: Account = {
      id,
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? 'viewer',
      isDemo: input.isDemo ?? false,
      isGuest: input.isGuest ?? false,
      createdAt: now,
      lastLoginAt: null,
    };
    data.accounts[id] = account;

    const profileId = newId();
    const profile: Profile = {
      id: profileId,
      accountId: id,
      name: input.name?.trim() || 'Viewer',
      avatarId: 'cinexa',
      pinHash: null,
      kind: 'adult',
      colorSeed: '#FF2E4D',
      favouriteGenres: [],
      createdAt: now,
    };
    data.profiles[profileId] = profile;
    data.settings[profileId] = makeSettings(profileId);
    data.instructions[profileId] = {
      profileId,
      updatedAt: now,
      current: defaultInstructions(),
      history: [],
    };
    return { account, profile };
  });
}

export async function touchAccountLogin(accountId: string): Promise<void> {
  await mutate((data) => {
    const account = data.accounts[accountId];
    if (account) account.lastLoginAt = new Date().toISOString();
  });
}

export async function deleteAccount(accountId: string): Promise<void> {
  await mutate((data) => {
    const profileIds = Object.values(data.profiles)
      .filter((p) => p.accountId === accountId)
      .map((p) => p.id);
    for (const profileId of profileIds) {
      delete data.profiles[profileId];
      delete data.settings[profileId];
      delete data.instructions[profileId];
      data.watchlist = data.watchlist.filter((w) => w.profileId !== profileId);
      data.progress = data.progress.filter((p) => p.profileId !== profileId);
      data.history = data.history.filter((h) => h.profileId !== profileId);
      data.collections = data.collections.filter((c) => c.profileId !== profileId);
      data.favorites = data.favorites.filter((f) => f.profileId !== profileId);
      data.downloads = data.downloads.filter((d) => d.profileId !== profileId);
      data.notifications = data.notifications.filter((n) => n.profileId !== profileId);
      data.voteBallots = data.voteBallots.filter((b) => b.profileId !== profileId);
      data.feedbackReactions = data.feedbackReactions.filter((r) => r.profileId !== profileId);
      data.feedbackComments = data.feedbackComments.filter((c) => c.profileId !== profileId);
    }
    delete data.accounts[accountId];
    for (const [hash, session] of Object.entries(data.sessions)) {
      if (session.accountId === accountId) delete data.sessions[hash];
    }
  });
}

// --- Profiles --------------------------------------------------------------

export async function listProfiles(accountId: string): Promise<Profile[]> {
  const data = await db();
  return Object.values(data.profiles)
    .filter((p) => p.accountId === accountId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function getProfile(profileId: string): Promise<Profile | null> {
  const data = await db();
  return data.profiles[profileId] ?? null;
}

export async function getProfileForAccount(
  accountId: string,
  profileId: string,
): Promise<Profile | null> {
  const profile = await getProfile(profileId);
  return profile && profile.accountId === accountId ? profile : null;
}

export async function createProfile(
  accountId: string,
  input: {
    name: string;
    avatarId: string;
    kind: 'adult' | 'kids';
    colorSeed: string;
    pinHash?: string | null;
    favouriteGenres?: string[];
  },
): Promise<Profile> {
  return mutate((data) => {
    const now = new Date().toISOString();
    const profile: Profile = {
      id: newId(),
      accountId,
      name: input.name.trim().slice(0, 40) || 'Viewer',
      avatarId: input.avatarId,
      pinHash: input.pinHash ?? null,
      kind: input.kind,
      colorSeed: input.colorSeed,
      favouriteGenres: input.favouriteGenres ?? [],
      createdAt: now,
    };
    data.profiles[profile.id] = profile;
    data.settings[profile.id] = makeSettings(profile.id);
    data.instructions[profile.id] = {
      profileId: profile.id,
      updatedAt: now,
      current: defaultInstructions(),
      history: [],
    };
    return profile;
  });
}

export async function updateProfile(
  accountId: string,
  profileId: string,
  patch: Partial<Pick<Profile, 'name' | 'avatarId' | 'kind' | 'colorSeed' | 'pinHash' | 'favouriteGenres'>>,
): Promise<Profile | null> {
  return mutate((data) => {
    const profile = data.profiles[profileId];
    if (!profile || profile.accountId !== accountId) return null;
    if (patch.name !== undefined) profile.name = patch.name.trim().slice(0, 40) || profile.name;
    if (patch.avatarId !== undefined) profile.avatarId = patch.avatarId;
    if (patch.kind !== undefined) profile.kind = patch.kind;
    if (patch.colorSeed !== undefined) profile.colorSeed = patch.colorSeed;
    if (patch.pinHash !== undefined) profile.pinHash = patch.pinHash;
    if (patch.favouriteGenres !== undefined) profile.favouriteGenres = patch.favouriteGenres;
    return profile;
  });
}

export async function deleteProfile(accountId: string, profileId: string): Promise<boolean> {
  return mutate((data) => {
    const profile = data.profiles[profileId];
    if (!profile || profile.accountId !== accountId) return false;
    const siblings = listProfilesSync(data, accountId);
    if (siblings.length <= 1) return false; // never leave an account profileless
    delete data.profiles[profileId];
    delete data.settings[profileId];
    delete data.instructions[profileId];
    data.watchlist = data.watchlist.filter((w) => w.profileId !== profileId);
    data.progress = data.progress.filter((p) => p.profileId !== profileId);
    data.history = data.history.filter((h) => h.profileId !== profileId);
    data.collections = data.collections.filter((c) => c.profileId !== profileId);
    data.favorites = data.favorites.filter((f) => f.profileId !== profileId);
    data.downloads = data.downloads.filter((d) => d.profileId !== profileId);
    data.notifications = data.notifications.filter((n) => n.profileId !== profileId);
    // Votes, reactions and comments are shared across profiles, so they are
    // cleaned here rather than being deleted with the profile's private rows.
    data.voteBallots = data.voteBallots.filter((b) => b.profileId !== profileId);
    data.feedbackReactions = data.feedbackReactions.filter((r) => r.profileId !== profileId);
    data.feedbackComments = data.feedbackComments.filter((c) => c.profileId !== profileId);
    return true;
  });
}

function listProfilesSync(data: Awaited<ReturnType<typeof db>>, accountId: string): Profile[] {
  return Object.values(data.profiles).filter((p) => p.accountId === accountId);
}

// --- Sessions --------------------------------------------------------------

export async function createSession(input: {
  accountId: string;
  token: string;
  userAgent: string | null;
}): Promise<void> {
  await mutate((data) => {
    const now = Date.now();
    for (const [hash, session] of Object.entries(data.sessions)) {
      if (new Date(session.expiresAt).getTime() < now) delete data.sessions[hash];
    }
    data.sessions[sha256(input.token)] = {
      tokenHash: sha256(input.token),
      accountId: input.accountId,
      createdAt: new Date(now).toISOString(),
      expiresAt: sessionExpiry(now),
      userAgent: input.userAgent,
    };
  });
}

export async function resolveSession(token: string): Promise<Account | null> {
  const data = await db();
  const session = data.sessions[sha256(token)];
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() < Date.now()) return null;
  return data.accounts[session.accountId] ?? null;
}

export async function destroySession(token: string): Promise<void> {
  await mutate((data) => {
    delete data.sessions[sha256(token)];
  });
}

// --- Watchlist -------------------------------------------------------------

export async function listWatchlist(profileId: string): Promise<WatchlistRow[]> {
  const data = await db();
  return data.watchlist
    .filter((w) => w.profileId === profileId)
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
    .map((w) => ({ ...w.title, addedAt: w.addedAt }));
}

export interface WatchlistRow {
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
  addedAt: string;
}

export async function addToWatchlist(
  profileId: string,
  titleId: string,
  snapshot: LibraryTitleSnapshot,
): Promise<boolean> {
  return mutate((data) => {
    if (data.watchlist.some((w) => w.profileId === profileId && w.titleId === titleId)) {
      return false;
    }
    data.watchlist.push({
      profileId,
      titleId,
      addedAt: new Date().toISOString(),
      title: snapshot,
    });
    return true;
  });
}

export async function removeFromWatchlist(profileId: string, titleId: string): Promise<boolean> {
  return mutate((data) => {
    const before = data.watchlist.length;
    data.watchlist = data.watchlist.filter(
      (w) => !(w.profileId === profileId && w.titleId === titleId),
    );
    return data.watchlist.length !== before;
  });
}

export async function isInWatchlist(profileId: string, titleId: string): Promise<boolean> {
  const data = await db();
  return data.watchlist.some((w) => w.profileId === profileId && w.titleId === titleId);
}

// --- Favorites -------------------------------------------------------------

export async function listFavorites(profileId: string): Promise<WatchlistRow[]> {
  const data = await db();
  return data.favorites
    .filter((f) => f.profileId === profileId)
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt))
    .flatMap((f) => {
      const item = data.watchlist.find((w) => w.profileId === profileId && w.titleId === f.titleId);
      if (item) return [{ ...item.title, addedAt: f.addedAt }];
      const progress = data.progress.find(
        (p) => p.profileId === profileId && p.titleId === f.titleId,
      );
      if (progress) return [{ ...progress.snapshot, addedAt: f.addedAt }];
      return [];
    });
}

export async function toggleFavorite(profileId: string, titleId: string): Promise<boolean> {
  return mutate((data) => {
    const index = data.favorites.findIndex(
      (f) => f.profileId === profileId && f.titleId === titleId,
    );
    if (index >= 0) {
      data.favorites.splice(index, 1);
      return false;
    }
    data.favorites.push({ profileId, titleId, addedAt: new Date().toISOString() });
    return true;
  });
}

export async function isFavorite(profileId: string, titleId: string): Promise<boolean> {
  const data = await db();
  return data.favorites.some((f) => f.profileId === profileId && f.titleId === titleId);
}

// --- Progress & history ----------------------------------------------------

const CONTINUE_MIN_SECONDS = 30;

export async function getProgress(
  profileId: string,
  titleId: string,
): Promise<ViewingProgress | null> {
  const data = await db();
  return (
    data.progress.find((p) => p.profileId === profileId && p.titleId === titleId) ?? null
  );
}

export async function upsertProgress(input: {
  profileId: string;
  titleId: string;
  positionSeconds: number;
  durationSeconds: number | null;
  episodeId: string | null;
  completed: boolean;
  snapshot: LibraryTitleSnapshot;
}): Promise<ViewingProgress> {
  return mutate((data) => {
    const now = new Date().toISOString();
    const existing = data.progress.find(
      (p) => p.profileId === input.profileId && p.titleId === input.titleId,
    );
    if (existing) {
      existing.positionSeconds = input.positionSeconds;
      existing.durationSeconds = input.durationSeconds ?? existing.durationSeconds;
      existing.episodeId = input.episodeId ?? existing.episodeId;
      existing.completed = input.completed;
      existing.updatedAt = now;
      existing.snapshot = input.snapshot;
      return existing;
    }
    const created: ViewingProgress = {
      profileId: input.profileId,
      titleId: input.titleId,
      positionSeconds: input.positionSeconds,
      durationSeconds: input.durationSeconds,
      episodeId: input.episodeId,
      updatedAt: now,
      completed: input.completed,
      snapshot: input.snapshot,
    };
    data.progress.push(created);
    return created;
  });
}

export async function listContinueWatching(
  profileId: string,
  limit = 20,
): Promise<ViewingProgress[]> {
  const data = await db();
  return data.progress
    .filter(
      (p) =>
        p.profileId === profileId &&
        !p.completed &&
        p.positionSeconds > CONTINUE_MIN_SECONDS &&
        (!p.durationSeconds || p.positionSeconds < p.durationSeconds - 30),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit);
}

export async function removeProgress(profileId: string, titleId: string): Promise<boolean> {
  return mutate((data) => {
    const before = data.progress.length;
    data.progress = data.progress.filter(
      (p) => !(p.profileId === profileId && p.titleId === titleId),
    );
    return data.progress.length !== before;
  });
}

// --- History ---------------------------------------------------------------

export async function listHistory(profileId: string, limit = 100): Promise<ViewingHistoryEntry[]> {
  const data = await db();
  return data.history
    .filter((h) => h.profileId === profileId)
    .sort((a, b) => b.watchedAt.localeCompare(a.watchedAt))
    .slice(0, limit);
}

export async function recordHistory(input: {
  profileId: string;
  titleId: string;
  secondsWatched: number;
  snapshot: LibraryTitleSnapshot;
}): Promise<void> {
  await mutate((data) => {
    const now = new Date().toISOString();
    const existing = data.history.find(
      (h) => h.profileId === input.profileId && h.titleId === input.titleId,
    );
    if (existing) {
      existing.watchedAt = now;
      existing.secondsWatched = Math.max(existing.secondsWatched, input.secondsWatched);
      existing.snapshot = input.snapshot;
      return;
    }
    data.history.push({
      id: newId(),
      profileId: input.profileId,
      titleId: input.titleId,
      watchedAt: now,
      secondsWatched: input.secondsWatched,
      snapshot: input.snapshot,
    });
  });
}

export async function removeHistoryEntry(profileId: string, entryId: string): Promise<boolean> {
  return mutate((data) => {
    const before = data.history.length;
    data.history = data.history.filter((h) => !(h.profileId === profileId && h.id === entryId));
    return data.history.length !== before;
  });
}

export async function clearHistory(profileId: string): Promise<number> {
  return mutate((data) => {
    const removed = data.history.filter((h) => h.profileId === profileId).length;
    data.history = data.history.filter((h) => h.profileId !== profileId);
    return removed;
  });
}

// --- Collections -----------------------------------------------------------

export async function listCollections(profileId: string): Promise<UserCollection[]> {
  const data = await db();
  return data.collections
    .filter((c) => c.profileId === profileId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createCollection(
  profileId: string,
  input: { name: string; description?: string | null },
): Promise<UserCollection | null> {
  return mutate((data) => {
    const name = input.name.trim().slice(0, 60);
    if (!name) return null;
    const exists = data.collections.some(
      (c) => c.profileId === profileId && c.name.toLowerCase() === name.toLowerCase(),
    );
    if (exists) return null;
    const collection: UserCollection = {
      id: newId(),
      profileId,
      name,
      description: input.description?.trim() || null,
      createdAt: new Date().toISOString(),
      titleIds: [],
    };
    data.collections.push(collection);
    return collection;
  });
}

export async function updateCollection(
  profileId: string,
  collectionId: string,
  patch: { name?: string; description?: string | null; titleIds?: string[] },
): Promise<UserCollection | null> {
  return mutate((data) => {
    const collection = data.collections.find(
      (c) => c.id === collectionId && c.profileId === profileId,
    );
    if (!collection) return null;
    if (patch.name !== undefined) collection.name = patch.name.trim().slice(0, 60) || collection.name;
    if (patch.description !== undefined) collection.description = patch.description;
    if (patch.titleIds !== undefined) collection.titleIds = patch.titleIds;
    return collection;
  });
}

export async function deleteCollection(profileId: string, collectionId: string): Promise<boolean> {
  return mutate((data) => {
    const before = data.collections.length;
    data.collections = data.collections.filter(
      (c) => !(c.id === collectionId && c.profileId === profileId),
    );
    return data.collections.length !== before;
  });
}

// --- Downloads -------------------------------------------------------------

export async function listDownloads(profileId: string): Promise<DownloadJob[]> {
  const data = await db();
  return data.downloads
    .filter((d) => d.profileId === profileId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function upsertDownload(
  profileId: string,
  job: Omit<DownloadJob, 'profileId' | 'updatedAt'>,
): Promise<DownloadJob> {
  return mutate((data) => {
    const now = new Date().toISOString();
    const existing = data.downloads.find((d) => d.id === job.id && d.profileId === profileId);
    if (existing) {
      Object.assign(existing, job, { updatedAt: now });
      return existing;
    }
    const created: DownloadJob = { ...job, profileId, updatedAt: now };
    data.downloads.push(created);
    return created;
  });
}

export async function removeDownload(profileId: string, jobId: string): Promise<boolean> {
  return mutate((data) => {
    const before = data.downloads.length;
    data.downloads = data.downloads.filter((d) => !(d.id === jobId && d.profileId === profileId));
    return data.downloads.length !== before;
  });
}

export async function clearFinishedDownloads(profileId: string): Promise<number> {
  return mutate((data) => {
    const removable = data.downloads.filter(
      (d) =>
        d.profileId === profileId &&
        (d.status === 'completed' || d.status === 'cancelled' || d.status === 'failed'),
    );
    const ids = new Set(removable.map((d) => d.id));
    data.downloads = data.downloads.filter((d) => !(ids.has(d.id) && d.profileId === profileId));
    return removable.length;
  });
}

// --- Settings --------------------------------------------------------------

export async function getSettings(profileId: string): Promise<UserSettings> {
  const data = await db();
  const existing = data.settings[profileId];
  if (existing) return mergeSettings(existing);
  const created = makeSettings(profileId);
  data.settings[profileId] = created;
  return created;
}

export async function saveSettings(
  profileId: string,
  patch: Partial<Omit<UserSettings, 'profileId' | 'updatedAt'>>,
): Promise<UserSettings> {
  return mutate((data) => {
    const current = data.settings[profileId] ?? makeSettings(profileId);
    const next: UserSettings = {
      profileId,
      playback: { ...defaultPlayback(), ...current.playback, ...patch.playback },
      appearance: { ...defaultAppearance(), ...current.appearance, ...patch.appearance },
      downloads: { ...defaultDownloads(), ...current.downloads, ...patch.downloads },
      notifications: { ...defaultNotifications(), ...current.notifications, ...patch.notifications },
      privacy: { ...defaultPrivacy(), ...current.privacy, ...patch.privacy },
      updatedAt: new Date().toISOString(),
    };
    data.settings[profileId] = next;
    return next;
  });
}

function mergeSettings(existing: UserSettings): UserSettings {
  return {
    profileId: existing.profileId,
    playback: { ...defaultPlayback(), ...existing.playback },
    appearance: { ...defaultAppearance(), ...existing.appearance },
    downloads: { ...defaultDownloads(), ...existing.downloads },
    notifications: { ...defaultNotifications(), ...existing.notifications },
    privacy: { ...defaultPrivacy(), ...existing.privacy },
    updatedAt: existing.updatedAt,
  };
}

// --- Deployment (admin-owned) ----------------------------------------------

const DEFAULT_DEPLOYMENT: DeploymentSettings = {
  downloadsEnabled: true,
  assistantEnabled: true,
  announcement: '',
  updatedAt: new Date(0).toISOString(),
  updatedBy: null,
};

export async function getDeploymentSettings(): Promise<DeploymentSettings> {
  const data = await db();
  return data.deployment ?? DEFAULT_DEPLOYMENT;
}

export async function saveDeploymentSettings(
  patch: Partial<Pick<DeploymentSettings, 'downloadsEnabled' | 'assistantEnabled' | 'announcement'>>,
  updatedBy: string | null,
): Promise<DeploymentSettings> {
  return mutate((data) => {
    const current = data.deployment ?? DEFAULT_DEPLOYMENT;
    const next: DeploymentSettings = {
      downloadsEnabled: patch.downloadsEnabled ?? current.downloadsEnabled,
      assistantEnabled: patch.assistantEnabled ?? current.assistantEnabled,
      announcement:
        typeof patch.announcement === 'string'
          ? patch.announcement.trim().slice(0, 500)
          : current.announcement,
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
    data.deployment = next;
    return next;
  });
}

// --- Accounts (admin-owned) ------------------------------------------------

export async function listAccounts(): Promise<Account[]> {
  const data = await db();
  return Object.values(data.accounts).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function countAccountAdmins(): Promise<number> {
  const data = await db();
  return Object.values(data.accounts).filter((account) => account.role === 'admin').length;
}

export async function setAccountRole(
  accountId: string,
  role: 'admin' | 'viewer',
): Promise<Account | null> {
  return mutate((data) => {
    const account = data.accounts[accountId];
    if (!account) return null;
    account.role = role;
    return account;
  });
}

// --- Notifications ---------------------------------------------------------

export async function listNotifications(
  profileId: string,
  limit = 50,
): Promise<AppNotification[]> {
  const data = await db();
  return data.notifications
    .filter((n) => n.profileId === profileId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function pushNotification(input: {
  profileId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href?: string | null;
}): Promise<AppNotification> {
  return mutate((data) => {
    const notification: AppNotification = {
      id: newId(),
      profileId: input.profileId,
      kind: input.kind,
      title: input.title,
      body: input.body,
      href: input.href ?? null,
      createdAt: new Date().toISOString(),
      readAt: null,
    };
    data.notifications.unshift(notification);
    // Bound growth on a long-lived dev database.
    const mine = data.notifications.filter((n) => n.profileId === input.profileId);
    if (mine.length > 200) {
      const excess = new Set(
        mine
          .slice(200)
          .map((n) => n.id),
      );
      data.notifications = data.notifications.filter((n) => !excess.has(n.id));
    }
    return notification;
  });
}

export async function markNotificationRead(profileId: string, id: string): Promise<void> {
  await mutate((data) => {
    const notification = data.notifications.find((n) => n.id === id && n.profileId === profileId);
    if (notification) notification.readAt = new Date().toISOString();
  });
}

export async function markAllNotificationsRead(profileId: string): Promise<number> {
  return mutate((data) => {
    let count = 0;
    const now = new Date().toISOString();
    for (const notification of data.notifications) {
      if (notification.profileId === profileId && !notification.readAt) {
        notification.readAt = now;
        count += 1;
      }
    }
    return count;
  });
}

export async function clearNotifications(profileId: string): Promise<number> {
  return mutate((data) => {
    const removed = data.notifications.filter((n) => n.profileId === profileId).length;
    data.notifications = data.notifications.filter((n) => n.profileId !== profileId);
    return removed;
  });
}

// --- Project instructions --------------------------------------------------

const MAX_HISTORY = 20;

export async function getInstructions(profileId: string): Promise<ProjectInstruction> {
  const data = await db();
  const existing = data.instructions[profileId];
  if (existing) return existing;
  const created: ProjectInstruction = {
    profileId,
    updatedAt: new Date().toISOString(),
    current: defaultInstructions(),
    history: [],
  };
  data.instructions[profileId] = created;
  return created;
}

export async function saveInstructions(
  profileId: string,
  next: Omit<ProjectInstructionVersion, 'id' | 'createdAt'>,
  options: { snapshot?: boolean } = {},
): Promise<ProjectInstruction> {
  return mutate((data) => {
    const existing = data.instructions[profileId] ?? {
      profileId,
      updatedAt: new Date().toISOString(),
      current: defaultInstructions(),
      history: [] as ProjectInstructionVersion[],
    };
    if (options.snapshot) {
      const version: ProjectInstructionVersion = {
        ...existing.current,
        id: newId(),
        createdAt: new Date().toISOString(),
      };
      existing.history = [version, ...existing.history].slice(0, MAX_HISTORY);
    }
    existing.current = next;
    existing.updatedAt = new Date().toISOString();
    data.instructions[profileId] = existing;
    return existing;
  });
}

export async function resetInstructions(profileId: string): Promise<ProjectInstruction> {
  await mutate((data) => {
    const existing = data.instructions[profileId];
    if (existing) {
      const version: ProjectInstructionVersion = {
        ...existing.current,
        id: newId(),
        createdAt: new Date().toISOString(),
      };
      existing.history = [version, ...existing.history].slice(0, MAX_HISTORY);
    }
  });
  return saveInstructions(profileId, defaultInstructions());
}