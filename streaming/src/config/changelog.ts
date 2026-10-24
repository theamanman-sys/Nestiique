/**
 * Application changelog.
 *
 * The Update checker reads this list. It is a local, honest record of what
 * shipped in this codebase — it never claims a deployment is behind unless an
 * update feed is actually configured (see `src/server/updates.ts`).
 */

export interface Release {
  version: string;
  date: string;
  summary: string;
  changes: string[];
}

export const APP_VERSION = '0.3.0';

export const CHANGELOG: Release[] = [
  {
    version: '0.3.0',
    date: '2026-10-23',
    summary: 'CINEXA gets a persistent sidebar, a protected admin console and honest demo data.',
    changes: [
      'The desktop shell now keeps a real left sidebar — expanded, collapsed or fully retracted — with the header and content offset to match.',
      'A protected /admin console shows live deployment stats, catalog health, server errors and feature switches. Every read and write re-checks the signed-in account’s role on the server.',
      'Deployment switches can disable downloads or the assistant and publish a site-wide announcement; the affected APIs enforce the switch.',
      'Demo playback is limited to the clearly-labelled, in-house generated trailers. Real film and series metadata stays metadata-only unless a licensed manifest grants playback.',
      'Episode listings are no longer invented for real series. The bundled catalog either carries authored sample episodes for its original demo title or says plainly that episode data needs a metadata provider.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-10-17',
    summary: 'Renamed to CINEXA, plus a working autostart, a Vote panel and a site trigger.',
    changes: [
      'Named CINEXA, with the open-ring play mark and Crimson as the default accent.',
      'A photograph can replace the mark by setting brand.logoImage — one line, no component edits.',
      'Playback now starts by itself, and says "Playing muted — tap for sound" when the browser blocks sound. Settings › Playback › When a title opens can turn that off.',
      'New fourth crack-menu panel, Vote: settle open questions, react agree/unsure/disagree, and like or delete comments.',
      'Voting is one ballot per profile — voting again moves your vote rather than adding weight.',
      'Typed cinexa.stream into search or the assistant opens the site instead of searching for the phrase.',
      'Sidebar retracts completely, leaving an edge handle that restores it.',
      'Homepage shelves resolve concurrently, provider reads are de-duplicated per burst, and off-screen cards skip layout.',
      'Guest sign-in and an optional Google sign-in, both clearly labelled by what they actually are.',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-10-16',
    summary: 'First complete build of the streaming experience.',
    changes: [
      'Account selection with adult and kids profiles, optional 4-digit PIN, add/edit/delete.',
      'Cinematic homepage: rotating hero, Trending Now ranked, and shelf composition that drops empty rows.',
      'Provider-agnostic catalog: TMDB metadata or an offline development dataset, both behind one interface.',
      'Browse, genre, category, Movies, TV, Anime and Kids pages with filters that change the real query.',
      'Cursor-paginated infinite scrolling with duplicate protection, retry, Load More and scroll restore.',
      'Search with debounced suggestions, filters, recent searches and keyboard navigation.',
      'Title pages with availability reasons, cast, crew, seasons, episodes and similar titles.',
      'hls.js player with custom controls, speed, subtitles, PiP, keyboard shortcuts and error recovery.',
      'Download manager using the File System Access API, OPFS or a browser fallback — whichever the browser allows.',
      'Library with watchlist, continue watching, favourites, watched, history and collections.',
      'Full settings including the Build Assistant for stored, versioned project instructions.',
      'Header crack menu: live diagnostics, update channel and a website-scoped assistant.',
    ],
  },
];

/** Notes about things that are deliberately absent, surfaced in the Update panel. */
export const KNOWN_LIMITATIONS: string[] = [
  'Playback covers HLS and progressive files. MPEG-DASH sources report why they cannot play here.',
  'Browsers only permit sound on autoplay after you have clicked the site, so a title can begin muted.',
  'The site cannot hear you. Speech reaches it only through your operating system or a browser keyboard shortcut — no microphone permission is ever requested.',
  'Downloads cannot run in the background after the tab closes; no service worker is registered.',
  'Protected (DRM) streams cannot be downloaded, and no attempt is made to bypass any restriction.',
  'Search, browse and shelf ordering come from whichever catalog provider is connected.',
];