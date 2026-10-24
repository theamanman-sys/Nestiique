/**
 * Application data model.
 *
 * These types mirror `db/schema.sql` (PostgreSQL DDL). The development build
 * stores them in a JSON document through the same repository interface a
 * PostgreSQL adapter would implement, so swapping the backing store does not
 * touch routes, UI or domain code.
 */

export type AccountRole = 'admin' | 'viewer';

export interface Account {
  id: string;
  email: string;
  /** scrypt hash — never the password itself. `null` for passwordless/OAuth/guest accounts. */
  passwordHash: string | null;
  /** Server-checked role. Only `admin` may open /admin or write deployment settings. */
  role: AccountRole;
  createdAt: string;
  lastLoginAt: string | null;
  /** Marks seeded development accounts in the UI. */
  isDemo: boolean;
  /** Local throwaway account created through "Sign in as guest". */
  isGuest: boolean;
}

export type ProfileKind = 'adult' | 'kids';

export interface Profile {
  id: string;
  accountId: string;
  name: string;
  avatarId: string;
  /** scrypt hash of the 4-digit profile PIN. `null` when no PIN is set. */
  pinHash: string | null;
  kind: ProfileKind;
  colorSeed: string;
  /** Preference weights used for first-pass recommendations. */
  favouriteGenres: string[];
  createdAt: string;
}

export type ThemeMode = 'dark' | 'light' | 'system';
/** `hidden` retracts the sidebar completely, leaving only a peek handle. */
export type SidebarMode = 'expanded' | 'collapsed' | 'hidden';
export type PosterSize = 'small' | 'medium' | 'large';
export type AnimationIntensity = 'full' | 'reduced' | 'off';

export interface PlaybackSettings {
  defaultQuality: 'auto' | '2160' | '1080' | '720' | '480';
  autoplayNextEpisode: boolean;
  autoplayPreviews: boolean;
  /**
   * What happens when a title opens.
   *
   * `auto-muted` starts immediately and, if the browser refuses unmuted
   * autoplay, starts silent with a visible Unmute button. `ask` never plays
   * unprompted. Browsers only ever allow unmuted autoplay after the visitor has
   * interacted with the site, so this setting cannot promise sound.
   */
  startBehaviour: 'auto-muted' | 'ask';
  defaultSubtitles: 'off' | 'english' | 'original';
  preferredAudioLanguage: string;
  playbackSpeed: number;
  reduceMotion: boolean;
  dataSaver: boolean;
  /**
   * Fetch playback from this server's own streaming origin instead of
   * straight from the media host.
   *
   * On: the browser only ever talks to this server, byte ranges work even
   * when the origin does not support them, and the origin URL stays private.
   * Off: the player talks to the media host directly.
   */
  routeThroughServer: boolean;
}

export interface AppearanceSettings {
  theme: ThemeMode;
  accent: string;
  density: 'comfortable' | 'compact';
  sidebar: SidebarMode;
  posterSize: PosterSize;
  animation: AnimationIntensity;
  backgroundIntensity: 'full' | 'dimmed' | 'off';
  highContrast: boolean;
}

export interface DownloadSettings {
  defaultQuality: 'best' | '1080' | '720' | '480';
  autoStart: boolean;
  wifiOnly: boolean;
  /** Stored File System Access handle name, when the user granted one. */
  lastDirectoryName: string | null;
  autoCleanup: 'never' | 'keep-5' | 'keep-10';
}

export interface NotificationSettings {
  newReleases: boolean;
  watchlistAvailable: boolean;
  continueWatching: boolean;
  productAnnouncements: boolean;
  downloadComplete: boolean;
}

export interface PrivacySettings {
  saveViewingHistory: boolean;
  saveSearchHistory: boolean;
  personalization: boolean;
  reducedMotion: boolean;
  screenReaderHints: boolean;
}

/**
 * Deployment-wide switches owned by an admin.
 *
 * These are deliberately server-side and enforced at the API boundary: hiding a
 * button in the UI is a courtesy, refusing the request is the control.
 */
export interface DeploymentSettings {
  downloadsEnabled: boolean;
  assistantEnabled: boolean;
  /** Rendered above the app shell. Empty string means no announcement. */
  announcement: string;
  updatedAt: string;
  updatedBy: string | null;
}

export interface UserSettings {
  profileId: string;
  playback: PlaybackSettings;
  appearance: AppearanceSettings;
  downloads: DownloadSettings;
  notifications: NotificationSettings;
  privacy: PrivacySettings;
  updatedAt: string;
}

export type LibraryKind = 'watchlist' | 'watched' | 'favorite' | 'collection';

export interface WatchlistItem {
  profileId: string;
  titleId: string;
  addedAt: string;
  /** Denormalised for list rendering; refreshed on read. */
  title: LibraryTitleSnapshot;
}

export interface LibraryTitleSnapshot {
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
}

export interface ViewingProgress {
  profileId: string;
  titleId: string;
  /** Seconds watched. */
  positionSeconds: number;
  /** Total seconds as reported by the player. */
  durationSeconds: number | null;
  episodeId: string | null;
  updatedAt: string;
  /** Marks progress that crossed the "continue watching" threshold. */
  completed: boolean;
  snapshot: LibraryTitleSnapshot;
}

export interface ViewingHistoryEntry {
  id: string;
  profileId: string;
  titleId: string;
  watchedAt: string;
  secondsWatched: number;
  snapshot: LibraryTitleSnapshot;
}

export interface UserCollection {
  id: string;
  profileId: string;
  name: string;
  description: string | null;
  createdAt: string;
  titleIds: string[];
}

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadJob {
  id: string;
  profileId: string;
  titleId: string;
  titleName: string;
  posterUrl: string | null;
  renditionId: string;
  renditionLabel: string;
  url: string;
  status: DownloadStatus;
  /** Bytes confirmed by `Content-Length`, or `null` when the server withholds it. */
  bytesTotal: number | null;
  bytesDone: number;
  /** `'fsa'` = written through the File System Access API, `'browser'` = browser download. */
  method: 'fsa' | 'browser';
  error: string | null;
  createdAt: string;
  updatedAt: string;
  /** Name of the file the browser was allowed to write, when known. */
  fileName: string | null;
}

export type NotificationKind =
  | 'new-season'
  | 'watchlist-available'
  | 'continue-watching'
  | 'download-complete'
  | 'announcement'
  | 'playback-report';

export interface AppNotification {
  id: string;
  profileId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  href: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface ProjectInstructionVersion {
  id: string;
  createdAt: string;
  /** Short label of what changed, typed by the user. */
  label: string;
  goals: string;
  approach: string;
  design: string;
  performance: string;
  conventions: string;
  nextFeatures: string;
  constraints: string;
  /** Free-form instructions typed into the large text area. */
  freeform: string;
}

export interface ProjectInstruction {
  profileId: string;
  updatedAt: string;
  current: Omit<ProjectInstructionVersion, 'id' | 'createdAt'>;
  /** Newest-first version history, capped server-side. */
  history: ProjectInstructionVersion[];
}

// --- Feedback & voting -----------------------------------------------------

/** The kinds of choice a viewer is asked to settle. */
export type VoteQuestionKind = 'feature' | 'content' | 'design' | 'settings';

export interface VoteOption {
  id: string;
  label: string;
  detail: string | null;
}

export interface VoteQuestion {
  id: string;
  kind: VoteQuestionKind;
  prompt: string;
  context: string | null;
  /** When true, the winning option is recorded as the applied decision. */
  autoApply: boolean;
  options: VoteOption[];
  createdAt: string;
  closesAt: string | null;
}

export interface VoteTally {
  optionId: string;
  votes: number;
}

export interface VoteResult extends VoteQuestion {
  tallies: VoteTally[];
  totalVotes: number;
  /** Highest tally, or null when nothing has been voted on yet. */
  leadingOptionId: string | null;
  /** The option this profile picked, or null. */
  myVote: string | null;
  applied: boolean;
}

/** A comment left on a vote question. */
export interface FeedbackComment {
  id: string;
  questionId: string;
  profileId: string;
  authorName: string;
  body: string;
  createdAt: string;
  likes: string[];
  likedByViewer: boolean;
  replies: Array<{ id: string; authorName: string; body: string; createdAt: string }>;
}

/** A viewer's reaction to a decision, separate from the vote itself. */
export type FeedbackReaction = 'agree' | 'disagree' | 'unsure';

export interface SessionUser {
  accountId: string;
  email: string;
  profileId: string;
  profileName: string;
  profileKind: ProfileKind;
}