import type {
  Account,
  AppNotification,
  DeploymentSettings,
  DownloadJob,
  FeedbackComment,
  FeedbackReaction,
  Profile,
  ProjectInstruction,
  UserCollection,
  UserSettings,
  ViewingHistoryEntry,
  ViewingProgress,
  VoteQuestion,
  WatchlistItem,
} from '@/types/app';

/** A persisted session. Only the SHA-256 of the cookie token is stored. */
export interface SessionRecord {
  tokenHash: string;
  accountId: string;
  createdAt: string;
  expiresAt: string;
  userAgent: string | null;
}

/**
 * A cast vote. One row per (question, profile): voting again replaces the
 * ballot rather than adding weight, so nobody can inflate a tally by clicking.
 */
export interface VoteBallot {
  questionId: string;
  optionId: string;
  profileId: string;
  at: string;
}

/** A stored comment. `likes` holds the profile ids that liked it. */
export type FeedbackCommentRecord = Omit<FeedbackComment, 'likedByViewer'>;

/** A viewer's stance on a question, separate from the ballot. */
export interface ReactionRecord {
  questionId: string;
  profileId: string;
  reaction: FeedbackReaction;
  at: string;
}

export interface DatabaseShape {
  version: number;
  accounts: Record<string, Account>;
  profiles: Record<string, Profile>;
  sessions: Record<string, SessionRecord>;
  watchlist: WatchlistItem[];
  progress: ViewingProgress[];
  history: ViewingHistoryEntry[];
  collections: UserCollection[];
  favorites: Array<{ profileId: string; titleId: string; addedAt: string }>;
  downloads: DownloadJob[];
  settings: Record<string, UserSettings>;
  deployment: DeploymentSettings;
  notifications: AppNotification[];
  instructions: Record<string, ProjectInstruction>;
  voteQuestions: VoteQuestion[];
  voteBallots: VoteBallot[];
  feedbackComments: FeedbackCommentRecord[];
  feedbackReactions: ReactionRecord[];
  /** questionId -> the optionId that was applied as the decision. */
  appliedDecisions: Record<string, string>;
}