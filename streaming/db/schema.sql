-- ---------------------------------------------------------------------------
-- Cinexa — PostgreSQL schema.
--
-- The development build runs against a JSON document (src/server/db/store.ts)
-- through the same repository interface. This DDL is the production target:
-- implement `src/server/db/repository.ts` against these tables and the rest of
-- the application is unchanged.
--
-- Media binaries are intentionally absent. Video lives in object storage /
-- a media origin; only its locator and metadata live here.
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- --- Identity --------------------------------------------------------------

CREATE TABLE accounts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         CITEXT UNIQUE NOT NULL,
  password_hash TEXT,                    -- NULL => passwordless/dev account
  is_demo       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE profiles (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name             TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  avatar_id        TEXT NOT NULL,
  pin_hash         TEXT,                -- scrypt hash of a 4-digit PIN
  kind             TEXT NOT NULL DEFAULT 'adult' CHECK (kind IN ('adult','kids')),
  color_seed       TEXT NOT NULL,
  favourite_genres TEXT[] NOT NULL DEFAULT '{}',
  is_default       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX profiles_account_idx ON profiles(account_id);
-- Exactly one default profile per account.
CREATE UNIQUE INDEX profiles_single_default_idx ON profiles(account_id) WHERE is_default;

CREATE TABLE sessions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,       -- SHA-256 of the opaque cookie value
  user_agent TEXT,
  ip_hash    TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sessions_account_idx ON sessions(account_id);
CREATE INDEX sessions_expiry_idx ON sessions(expires_at);

-- --- Catalog (mirror of the provider, for caching + local joins) -----------

CREATE TABLE titles (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id       TEXT NOT NULL,       -- 'tmdb' | 'dev'
  external_id       TEXT NOT NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('movie','series')),
  title             TEXT NOT NULL,
  original_title    TEXT,
  overview          TEXT NOT NULL DEFAULT '',
  tagline           TEXT,
  release_date      DATE,
  year              SMALLINT,
  runtime_minutes   SMALLINT,
  certification     TEXT,
  original_language TEXT,
  vote_average      NUMERIC(3,1),
  vote_count        INTEGER,
  popularity        DOUBLE PRECISION,
  adult             BOOLEAN NOT NULL DEFAULT FALSE,
  poster_url        TEXT,
  backdrop_url      TEXT,
  genres            TEXT[] NOT NULL DEFAULT '{}',
  categories        TEXT[] NOT NULL DEFAULT '{}',
  synced_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider_id, kind, external_id)
);
CREATE INDEX titles_kind_year_idx     ON titles(kind, year DESC);
CREATE INDEX titles_popularity_idx    ON titles(popularity DESC NULLS LAST);
CREATE INDEX titles_vote_average_idx  ON titles(vote_average DESC NULLS LAST);
CREATE INDEX titles_genres_idx        ON titles USING GIN (genres);
CREATE INDEX titles_categories_idx    ON titles USING GIN (categories);
CREATE INDEX titles_release_date_idx  ON titles(release_date DESC NULLS LAST);
-- Catalog browsing is always cursor/paginated; keep it cheap.
CREATE INDEX titles_paging_idx        ON titles(provider_id, kind, popularity DESC, id);

CREATE TABLE title_genres (
  title_id UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  genre_id INTEGER NOT NULL,
  name     TEXT NOT NULL,
  PRIMARY KEY (title_id, genre_id)
);
CREATE INDEX title_genres_genre_idx ON title_genres(genre_id, title_id);

CREATE TABLE credits (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_id    UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  person_id   TEXT,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL,            -- 'cast' | 'crew'
  job         TEXT,                     -- 'Director', 'Screenplay', …
  character   TEXT,
  profile_url TEXT,
  order_index INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX credits_title_idx ON credits(title_id, role, order_index);

CREATE TABLE seasons (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_id      UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  season_number SMALLINT NOT NULL,
  name          TEXT NOT NULL,
  overview      TEXT NOT NULL DEFAULT '',
  air_date      DATE,
  episode_count SMALLINT NOT NULL DEFAULT 0,
  UNIQUE (title_id, season_number)
);

CREATE TABLE episodes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id       UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  title_id        UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  episode_number  SMALLINT NOT NULL,
  name            TEXT NOT NULL,
  overview        TEXT NOT NULL DEFAULT '',
  runtime_minutes SMALLINT,
  air_date        DATE,
  still_url       TEXT,
  UNIQUE (season_id, episode_number)
);

CREATE TABLE media_sources (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_id         UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  episode_id       UUID REFERENCES episodes(id) ON DELETE CASCADE,
  label            TEXT NOT NULL,
  url              TEXT NOT NULL,       -- HLS manifest / DASH manifest / file
  container        TEXT NOT NULL CHECK (container IN ('hls','dash','mp4','webm')),
  mime_type        TEXT NOT NULL,
  duration_seconds INTEGER,
  license          TEXT NOT NULL,
  license_url      TEXT,
  downloadable     BOOLEAN NOT NULL DEFAULT FALSE,
  intro_start      INTEGER,
  intro_end        INTEGER
);
CREATE INDEX media_sources_title_idx ON media_sources(title_id);
CREATE INDEX media_sources_episode_idx ON media_sources(episode_id);

-- --- Library ---------------------------------------------------------------

CREATE TABLE watchlist_items (
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title_id    UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, title_id)
);
CREATE INDEX watchlist_items_recent_idx ON watchlist_items(profile_id, added_at DESC);

CREATE TABLE viewing_progress (
  profile_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title_id        UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  episode_id      UUID REFERENCES episodes(id) ON DELETE CASCADE,
  position_seconds INTEGER NOT NULL DEFAULT 0,
  duration_seconds INTEGER,
  completed       BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, title_id)
);
CREATE INDEX viewing_progress_recent_idx ON viewing_progress(profile_id, updated_at DESC);
-- "Continue watching" only ever reads the small, recent, unfinished slice.
CREATE INDEX viewing_progress_continue_idx
  ON viewing_progress(profile_id, updated_at DESC)
  WHERE completed = FALSE AND position_seconds > 30;

CREATE TABLE viewing_history (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title_id        UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  watched_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  seconds_watched INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX viewing_history_profile_idx ON viewing_history(profile_id, watched_at DESC);
CREATE UNIQUE INDEX viewing_history_dedupe_idx ON viewing_history(profile_id, title_id);

CREATE TABLE user_collections (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (profile_id, name)
);

CREATE TABLE collection_items (
  collection_id UUID NOT NULL REFERENCES user_collections(id) ON DELETE CASCADE,
  title_id      UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, title_id)
);

CREATE TABLE favorites (
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title_id   UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, title_id)
);

-- --- Downloads -------------------------------------------------------------

CREATE TABLE download_jobs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title_id        UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  rendition_id    TEXT NOT NULL,
  rendition_label TEXT NOT NULL,
  url             TEXT NOT NULL,
  method          TEXT NOT NULL CHECK (method IN ('fsa','browser')),
  status          TEXT NOT NULL CHECK (status IN
                    ('queued','downloading','paused','completed','failed','cancelled')),
  bytes_total     BIGINT,
  bytes_done      BIGINT NOT NULL DEFAULT 0,
  error           TEXT,
  file_name       TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX download_jobs_profile_idx ON download_jobs(profile_id, created_at DESC);
CREATE INDEX download_jobs_active_idx  ON download_jobs(profile_id) WHERE status IN ('downloading','queued','paused');

CREATE TABLE downloaded_media (
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title_id    UUID NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  rendition_id TEXT NOT NULL,
  size_bytes  BIGINT,
  storage     TEXT NOT NULL CHECK (storage IN ('opfs','file-system','browser-cache','external')),
  locator     TEXT,                    -- OPFS path or handle name; never a client path
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, title_id, rendition_id)
);
-- A profile can only ever read back its own bytes.
CREATE INDEX downloaded_media_owner_idx ON downloaded_media(profile_id, completed_at DESC);

-- --- Settings, notifications, project instructions -------------------------

CREATE TABLE user_settings (
  profile_id     UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  playback       JSONB NOT NULL,
  appearance     JSONB NOT NULL,
  downloads      JSONB NOT NULL,
  notifications  JSONB NOT NULL,
  privacy        JSONB NOT NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  href       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ
);
CREATE INDEX notifications_profile_idx ON notifications(profile_id, created_at DESC);

CREATE TABLE project_instructions (
  profile_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  current    JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_instruction_versions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  label      TEXT NOT NULL DEFAULT '',
  payload    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX project_instruction_versions_idx
  ON project_instruction_versions(profile_id, created_at DESC);

-- --- Feedback & voting -----------------------------------------------------
-- Questions and their tallies are shared across every profile; only ballots,
-- reactions and comments are attributable, so only those cascade on delete.

CREATE TABLE vote_questions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        TEXT NOT NULL CHECK (kind IN ('feature','content','design','settings')),
  prompt      TEXT NOT NULL,
  context     TEXT,
  auto_apply  BOOLEAN NOT NULL DEFAULT TRUE,
  options     JSONB NOT NULL,          -- [{ id, label, detail }]
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  closes_at   TIMESTAMPTZ
);
CREATE INDEX vote_questions_created_idx ON vote_questions(created_at DESC);

-- One row per (question, profile): re-voting UPDATEs, so a tally can never be
-- inflated by clicking repeatedly. No unique index is needed to count distinct
-- voters, but this one makes the invariant explicit and enforces it in the DB.
CREATE TABLE vote_ballots (
  question_id UUID NOT NULL REFERENCES vote_questions(id) ON DELETE CASCADE,
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  option_id   TEXT NOT NULL,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, profile_id)
);
CREATE INDEX vote_ballots_question_idx ON vote_ballots(question_id);

-- The recorded decision per question. Written once; a second write is refused,
-- so the original outcome cannot be quietly overwritten.
CREATE TABLE applied_decisions (
  question_id UUID PRIMARY KEY REFERENCES vote_questions(id) ON DELETE CASCADE,
  option_id   TEXT NOT NULL,
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE feedback_reactions (
  question_id UUID NOT NULL REFERENCES vote_questions(id) ON DELETE CASCADE,
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reaction    TEXT NOT NULL CHECK (reaction IN ('agree','disagree','unsure')),
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, profile_id)
);

CREATE TABLE feedback_comments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES vote_questions(id) ON DELETE CASCADE,
  profile_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  likes       UUID[] NOT NULL DEFAULT '{}'   -- profile ids
);
CREATE INDEX feedback_comments_question_idx ON feedback_comments(question_id, created_at DESC);

-- --- Rate limiting ---------------------------------------------------------

CREATE TABLE rate_limit_buckets (
  bucket       TEXT PRIMARY KEY,        -- e.g. 'login:1.2.3.4'
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  count        INTEGER NOT NULL DEFAULT 0
);