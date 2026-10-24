import 'server-only';

/**
 * Development datastore.
 *
 * A single JSON document under `CINEXA_DATA_DIR`, loaded once per process and
 * written back atomically (temp file + rename) behind an in-process write queue.
 *
 * It exists so the whole product — accounts, profiles, libraries, progress,
 * downloads, settings, project instructions — genuinely works with zero external
 * services. `db/schema.sql` is the PostgreSQL target; swapping in a real
 * database means reimplementing `src/server/db/repository.ts` only.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { env } from '@/server/env';
import type { UserSettings } from '@/types/app';
import { defaultSettings } from '@/lib/settings-defaults';
import { seedDatabase } from './seed';
import type { DatabaseShape, SessionRecord } from './store-types';

export type { DatabaseShape, SessionRecord };

const EMPTY: DatabaseShape = {
  version: 1,
  accounts: {},
  profiles: {},
  sessions: {},
  watchlist: [],
  progress: [],
  history: [],
  collections: [],
  favorites: [],
  downloads: [],
  settings: {},
  deployment: {
    downloadsEnabled: true,
    assistantEnabled: true,
    announcement: '',
    updatedAt: new Date().toISOString(),
    updatedBy: null,
  },
  notifications: [],
  instructions: {},
  voteQuestions: [],
  voteBallots: [],
  feedbackComments: [],
  feedbackReactions: [],
  appliedDecisions: {},
};

const DB_VERSION = 1;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

interface StoreState {
  data: DatabaseShape | null;
  loaded: Promise<DatabaseShape> | null;
  writeChain: Promise<void>;
  dirty: boolean;
}

// Survive Next.js hot reloads without re-reading the file on every edit.
const globalRef = globalThis as unknown as { __cinexaStore?: StoreState };
const state: StoreState = (globalRef.__cinexaStore ??= {
  data: null,
  loaded: null,
  writeChain: Promise.resolve(),
  dirty: false,
});

function dbPath(): string {
  return join(process.cwd(), env.dataDir, 'cinexa.json');
}

async function load(): Promise<DatabaseShape> {
  const path = dbPath();
  try {
    const raw = await readFile(path, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseShape>;
    const merged: DatabaseShape = {
      ...EMPTY,
      ...parsed,
      version: DB_VERSION,
    } as DatabaseShape;
    return seedDatabase(merged);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code !== 'ENOENT') {
      // A corrupt document must not take the app down silently.
      console.error('[cinexa] could not read the development database:', error);
      throw new Error('Development database is unreadable. Delete .data/cinexa.json to reset.');
    }
    return seedDatabase(structuredClone(EMPTY));
  }
}

export async function db(): Promise<DatabaseShape> {
  if (state.data) return state.data;
  if (!state.loaded) {
    state.loaded = load().then((data) => {
      state.data = data;
      state.dirty = true;
      return data;
    });
  }
  return state.loaded;
}

/** Queue an atomic write. Multiple mutations in one tick collapse into one write. */
export async function persist(): Promise<void> {
  state.dirty = true;
  const run = async () => {
    if (!state.data || !state.dirty) return;
    state.dirty = false;
    const path = dbPath();
    const tmp = `${path}.${process.pid}.tmp`;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(tmp, JSON.stringify(state.data, null, 2), 'utf8');
    await rename(tmp, path);
  };
  state.writeChain = state.writeChain.then(run, run);
  return state.writeChain;
}

/** Run a mutation and flush it. Never let two writers interleave. */
export async function mutate<T>(fn: (data: DatabaseShape) => T | Promise<T>): Promise<T> {
  const data = await db();
  const result = await fn(data);
  await persist();
  return result;
}

export function sessionExpiry(from = Date.now()): string {
  return new Date(from + SESSION_TTL_MS).toISOString();
}

export function sessionTtlSeconds(): number {
  return Math.floor(SESSION_TTL_MS / 1000);
}

export function makeSettings(profileId: string): UserSettings {
  return {
    profileId,
    ...structuredClone(defaultSettings),
    updatedAt: new Date().toISOString(),
  };
}

/** Test helper: drop the in-memory document (does not touch disk). */
export function __resetStoreForTests(): void {
  state.data = null;
  state.loaded = null;
  state.dirty = false;
  state.writeChain = Promise.resolve();
}