# CINEXA

A cinematic streaming platform: account profiles, an endlessly browsable
catalog, search with real filters, a player that starts by itself, downloads, a
personal library, and a full settings surface.

Built with **Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · hls.js**.
It runs with **zero configuration** — no API key, no database, no cloud account.

> Name, wordmark, colours, logo and the site trigger all live in
> `src/config/brand.ts`. Re-skinning the product never requires touching a
> component.

---

## Quick start

```bash
cd streaming
npm install
npm run dev          # http://localhost:3000
```

Sign in with the seeded development account:

```
demo@cinexa.stream  /  cinexa
```

The seeded demo account is a **development bootstrap admin** when no other admin exists. You can promote or demote accounts in **/admin** (admin only). Press **Sign in as Guest**, or register your own account.

### Opening it on another device or browser

`npm run dev` only listens on your own machine. To open it from Chrome, Edge,
Firefox or a phone on the same Wi-Fi, start it bound to the network:

```bash
npm run dev -- --hostname 0.0.0.0 --port 3000
npm run start -- --hostname 0.0.0.0 --port 3000   # production build
```

It then prints a `Network:` URL (`http://192.168.x.x:3000`). Open that in any
modern browser. Requirements: a browser from the last two years (Chrome, Edge,
Firefox, Safari), and JavaScript enabled. Nothing needs installing — no plugin,
no extension, no native player.

> Firefox and Safari cannot save downloads to a folder you pick (no File System
> Access API). They fall back to private app storage, then to the browser's own
> download manager, and the site says which one is happening.

---

## What works right now, with nothing configured

| Area | Behaviour out of the box |
| --- | --- |
| Catalog | Bundled development dataset (145 titles), clearly labelled across every genre and content type |
| Metadata | Real values only — no invented ratings, popularity or review counts |
| Playback | In-house generated trailers for every title in the bundled catalog over progressive MP4 files |
| Autoplay | Starts by itself; says "Playing muted — tap for sound" if the browser blocks sound |
| Downloads | Real byte progress with pause/resume where the browser allows it |
| Accounts | Local registration, scrypt hashing, server-verified sessions, guest and Google sign-in; role-based access with admin dashboard (/admin) |
| Library | Watchlist, progress, history, favourites, collections — all persisted |
| Feedback | Open questions you can vote on, react to, and comment on |

Add `TMDB_API_KEY` and the same interface returns live metadata and artwork
instead. Nothing else changes.

---

## Commands

| Command | Does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (flat config; `next lint` was removed in Next 16) |
| `npm test` | 124 unit tests (Vitest) |
| `npm run smoke` | 71 end-to-end API checks against a running server |
| `npm run verify` | typecheck + lint + test + build |
| `npm run gen-secret` | Random `CINEXA_SESSION_SECRET` |
| `npm run hash-password -- "pw"` | Hash for `CINEXA_BOOTSTRAP_PASSWORD_HASH` |

---

## The streaming server

This is not only a catalogue with a player on top. It is a **server that
streams**, and the parts that make it safe to put on a network are built in:

| Capability | Where |
| --- | --- |
| Request identity, cross-site write refusal, body limits, rate limits, `Server-Timing` | `src/proxy.ts` |
| The streaming origin — byte ranges, HLS rewriting, streamed bytes | `/api/stream/[id]`, `/api/stream/[id]/segment` |
| Sliding-window rate limiting with named policies and `RateLimit-*` headers | `src/server/rate-limit.ts` |
| `ETag` / `304` caching for catalogue and search | `src/server/http-cache.ts` |
| Idempotency keys, so a double-click counts once | `src/server/idempotency.ts` |
| Timeouts, exponential backoff with jitter, `Retry-After` | `src/server/fetch-resilient.ts` |
| Structured logs, Prometheus metrics, readiness | `src/server/observability.ts`, `/api/metrics`, `/api/ready` |
| Start-up, crash logging and session housekeeping | `src/instrumentation.ts`, `src/server/lifecycle.ts` |
| CSP and the other security headers | `next.config.ts` |

**The full picture, with the honest limitations, is in
[`docs/SERVER.md`](docs/SERVER.md).**

### Playing through this server

Settings › Playback › **"Play through this server"** routes playback through
this server's own media origin instead of straight to the media host. Then:

- seeking works even when the host does not support byte ranges;
- the host's address never reaches the browser;
- the whole stream — including the nested variant playlists inside an HLS
  master playlist — stays on one origin.

If the proxied path fails, the player falls back to the origin once, so a
broken proxy never becomes a dead player.

---

## Layout

```
streaming/
├─ db/schema.sql               PostgreSQL DDL for every model
├─ docs/                       SERVER · AUTHENTICATION · MEDIA_MANIFEST · PROJECT_INSTRUCTIONS
├─ scripts/                    smoke · hash-password · gen-secret
├─ tests/                      124 unit tests
└─ src/
   ├─ proxy.ts                 The edge: request id, refusals, rate limits
   ├─ instrumentation.ts       Start-up, crash logging, housekeeping
   ├─ app/
   │  ├─ (app)/                Authenticated shell: home, browse, title, watch, library, settings…
   │  ├─ api/                  37 route handlers, all authenticated and zod-validated
   │  │  ├─ stream/[id]        The streaming origin (ranges, HLS rewriting)
   │  │  ├─ metrics, ready     Prometheus metrics and readiness
   │  │  └─ …                  catalogue, library, feedback, auth, assistant
   │  ├─ login · profiles      Entry points
   │  ├─ error.tsx             Route error boundary
   │  └─ not-found.tsx         404
   ├─ components/
   │  ├─ catalog/              Cards, rows, hero, infinite grid, filters
   │  ├─ player/               hls.js engine, custom controls, watch screen
   │  ├─ downloads/            Download manager, dialog, downloads page
   │  ├─ feedback/             The Vote panel
   │  ├─ shell/                Sidebar, header, crack menu, dev banner
   │  ├─ settings/             Settings panels + Build Assistant
   │  └─ providers/            Settings, library, download, toast contexts
   ├─ config/                  brand · navigation · shelves · filters · changelog
   ├─ lib/                     format, downloads engine, library helpers
   ├─ server/
   │  ├─ catalog/              Provider interface + TMDB + development providers
   │  ├─ db/                   Store, repository, feedback/voting, seed
   │  ├─ media/                Media manifest, HLS rewriting, playlist proxy
   │  ├─ assistant.ts          Website-scoped Q&A
   │  ├─ diagnostics.ts        Live health checks
   │  ├─ auth.ts               Sessions
   │  ├─ stream.ts             Byte ranges and the media proxy
   │  ├─ rate-limit.ts         Sliding-window policies
   │  ├─ http-cache.ts         ETag, 304, cache headers
   │  ├─ idempotency.ts        Idempotency keys
   │  ├─ security.ts           Origin checks, body limits
   │  ├─ fetch-resilient.ts    Timeout and backoff
   │  ├─ observability.ts      Logs, metrics, histograms
   │  └─ lifecycle.ts          Crash handling, session sweep
   └─ types/                   Shared domain types
```

---

## How it is put together

### The provider boundary

Every catalog read goes through `CatalogProvider`
(`src/server/catalog/provider.ts`). Two implementations exist:

- **`TmdbCatalogProvider`** — live metadata and artwork.
- **`DevCatalogProvider`** — the offline sample set.

Swapping in another source, or a self-hosted library, means writing one class
and registering it in `src/server/catalog/index.ts`. No component changes.

Genre ids are resolved **by name against the provider's own genre list**, so the
navigation only offers genres the provider actually has.

### Rights are separate from metadata

A title is playable only if the media manifest (`CINEXA_MEDIA_MANIFEST`) grants
this deployment a stream. Titles without one render a disabled Play button and
say why. See [`docs/MEDIA_MANIFEST.md`](docs/MEDIA_MANIFEST.md).

### Nothing is fabricated

| Situation | What the UI does |
| --- | --- |
| Provider has no rating | Renders no rating |
| Development catalog | Its "trending" is newest-first, and says so |
| No popularity index | The "Most watched" shelf is not rendered |
| No viewing history | "Because you watched" is not rendered |
| Provider cannot list future releases | "Coming soon" is not rendered |
| Origin withholds `Content-Length` | "Size not reported by the server" |
| No licensed stream | Disabled Play + the reason |
| Nobody has voted yet | "No votes yet" — never a fake 0% |
| DASH source selected | Names the format, says it is unsupported, falls back to HLS |

### Infinite browsing

Cursor-paginated, de-duplicated, single-flight. An `IntersectionObserver`
preloads the next page, with a visible **Load more** button for anyone not using
a pointer. Scroll position is restored when you return from a title.

### Performance

- Shelves resolve **concurrently**; one failing shelf cannot take the page down.
- Identical provider reads in the same burst share one in-flight promise
  (4-second window).
- Root-layout session reads are memoised per request with React `cache()`.
- Off-screen cards use `content-visibility: auto`, so a ~300-card homepage does
  not lay out every card up front.
- Artwork is lazy, responsive (`srcset`), and served by the provider CDN.

Measured on the production build, warm, development catalog:

| Route | Server render | HTML (gzip) |
| --- | --- | --- |
| `/home` | ~270 ms | ~72 KB |
| `/browse` | ~76 ms | ~19 KB |
| `/title/[id]` | ~76 ms | ~18 KB |
| `/library` | ~35 ms | ~9 KB |
| `/settings` | ~22 ms | ~8 KB |

---

## The crack menu

Next to the gear in the header. Four panels:

- **Problems** — live checks against this deployment: catalog provider (with
  latency), media manifest (with a real `HEAD` probe), session signing, browser
  capabilities, your session, plus every playback problem you have filed. Each
  non-green item states its fix.
- **Updates** — the changelog bundled with this build, the known limitations, and
  a check against `CINEXA_UPDATE_FEED_URL` when one is configured. With no
  channel it says exactly that rather than pretending to check online.
- **Vote** — the open decisions you get to settle. Pick an option, react
  agree/unsure/disagree, and comment with your reasoning. Comments can be liked.
- **Ask** — an assistant scoped to **this website only**. It retrieves from a
  knowledge base of the product's own documentation, refuses out-of-scope
  questions, is read-only, and cannot change anything. Setting
  `CINEXA_ASSISTANT_API_KEY` lets a hosted model reword the retrieved text; the
  prompt forbids answering from outside it, and no action is ever exposed.

### Voting integrity

- **One ballot per profile.** Voting again *moves* your vote instead of adding a
  second, so a tally always equals the number of distinct people who voted.
- Tallies are counted from ballots on read, so they cannot drift.
- An unvoted question reports **no leader**, not a 0% front-runner.
- Agree/disagree is separate from the vote: "I want this, but not now" is a real
  position and throwing it away would lose information.
- Once three people have voted, the leading option is recorded as the decision
  and shows as being built. It is idempotent — a second press does not overwrite
  it.

---

## The site trigger

Type **`cinexa.stream`** into the search box, or say it into the assistant, and
the site opens instead of searching for the phrase. Casing does not matter and a
leading `http://` is ignored.

**The site cannot hear you.** Speech only reaches the page through your
operating system's voice controls or a browser keyboard shortcut. This app
registers no microphone permission at all, so there is no way for it to listen.

---

## Playback

Titles start by themselves when you open them.

Browsers only permit **unmuted** autoplay after the visitor has clicked something
on the site. The player therefore:

1. tries to start with sound;
2. falls back to starting muted, and shows **"Playing muted — tap for sound"** —
   it never starts silently and leaves you to guess;
3. if even muted autoplay is refused, leaves the big play button as the only way
   to start, which is all a browser allows.

To disable autostart entirely: **Settings › Playback › When a title opens →
"Wait for me"**.

---

## Sign-in options

- **Email + password** — local accounts, scrypt hashing, server-verified sessions.
- **Continue with Google** — real OAuth 2.0 authorization-code flow, server-side
  exchange, CSRF-protected `state`. **Disabled with a visible reason** until
  `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are set.
- **Sign in as Guest** — a throwaway local account, no password, deletable
  anytime.

Details, and what is deliberately *not* implemented, in
[`docs/AUTHENTICATION.md`](docs/AUTHENTICATION.md).

---

## The logo

`src/components/brand-logo.tsx` is the single logo slot. It renders a
photograph when `brand.logoImage` is set, and the drawn lion mark otherwise.

```ts
// src/config/brand.ts
logoImage: null,            // drawn lion mark
logoImage: '/brand/logo.png', // put the file at public/brand/logo.png
```

No component needs to change either way.

---

## Privacy

History and search history can be switched off. Personalisation can be turned
off, in which case rows fall back to genre. Everything held about you exports as
one JSON file, and the account plus all its data deletes in one action.

**AI is never given your data.** The assistant receives a question and a fixed
corpus. It has no database access, no session data beyond "is someone signed
in", and no ability to take actions.

---

## Configuration

Every variable is optional. See [`.env.example`](.env.example) for the full list
with generation commands. The ones that matter:

| Variable | Effect when unset |
| --- | --- |
| `CINEXA_SESSION_SECRET` | Ephemeral secret; **restart signs everyone out** |
| `TMDB_API_KEY` | Development catalog, with a banner saying so |
| `CINEXA_MEDIA_MANIFEST` | Bundled Creative Commons sample media |
| `GOOGLE_CLIENT_ID` / `_SECRET` | Google button disabled, with the reason |
| `CINEXA_UPDATE_FEED_URL` | Update panel says no channel is configured |
| `CINEXA_ASSISTANT_API_KEY` | Assistant answers from retrieval alone |

---

## Honest limitations

- **MPEG-DASH does not play.** HLS and progressive files do. Adding `dash.js`
  would fix it; until then the player names the format and falls back.
- **Sound on autoplay cannot be guaranteed** by any website. See Playback above.
- **The site cannot hear you.** No microphone permission is ever requested.
- **No background downloads.** A web page cannot keep downloading after the tab
  closes without a service worker, which is not registered.
- **No DRM.** Protected streams cannot be downloaded, and nothing here tries to
  bypass any restriction.
- **Folder downloads are Chromium-only.** Elsewhere the file goes to private
  app storage, then to the browser's download manager.
- **The dev store is a JSON file**, fine for one instance. `db/schema.sql` is the
  PostgreSQL target; swap `src/server/db/repository.ts` and nothing else moves.
- **Rate limiting and idempotency are per-process**, correct for one instance
  only. A cluster needs a shared backend in front.
- **No transcoding.** The streaming origin serves the origin's own bytes; it
  does not re-encode them, and it does not cache them.
- **Plain HTTP cannot harden the session cookie.** The `__Host-` prefix needs
  TLS. Put a TLS-terminating proxy in front — `docs/SERVER.md` shows the
  configuration.
- **No email verification, password reset or MFA.** See the auth doc.

---

## Next steps

- [ ] Add `dash.js` if your media partner ships DASH
- [ ] Move the repository to PostgreSQL (`db/schema.sql` is ready)
- [ ] Replace in-memory rate limiting with a shared backend
- [ ] Add a service worker for resumable offline downloads
- [ ] Add per-title audio/subtitle track selection for Safari HLS
- [ ] Add email verification and password reset