import type { ProjectInstructionVersion } from '@/types/app';

/**
 * Starting point for Settings › Build Assistant. These are project notes — they
 * are stored, versioned and exportable. They do not and cannot rewrite the
 * application's source code from inside a deployed browser (see the panel copy).
 */
export function defaultInstructions(): Omit<ProjectInstructionVersion, 'id' | 'createdAt'> {
  return {
    label: 'Default',
    goals: `Grow the product into the best browsing experience in the product: fast first paint, a
cinematic homepage, and a catalog that feels endless but never wastes a
request.

Priorities:
- A new visitor reaches playable content in under three clicks.
- Trending and personalised rows are visible on the very first screen.
- Nothing on the page is a dead button or invented statistic.`,
    approach: `Next.js App Router with server components for data-heavy surfaces and client
components only where interaction demands it (player, carousels, settings).

Catalog access always goes through the provider interface
(src/server/catalog/provider.ts) so TMDB can be swapped for another source —
or replaced entirely by a self-hosted library — without touching the UI.

Mutations are route handlers under src/app/api, always authenticated, always
validated with zod on the server.`,
    design: `Deep charcoal ground (#07070A), white type, muted secondary text, one
saturated accent used sparingly. Generous horizontal padding, 8px spacing
rhythm, 8px corner radius on cards.

Rows scroll horizontally with edge arrows; the page itself scrolls vertically
with a visible scrollbar. Motion is short (150–400ms) and always respects
prefers-reduced-motion.`,
    performance: `- Lazy-load every poster; never eager-load a full row.
- Virtualise grids beyond ~120 mounted cards.
- Cache catalog responses at the server; revalidate on a slow interval.
- Debounce search at 250ms and abort superseded requests.
- Keep the first route's JS payload small; code-split the player and settings.`,
    conventions: `TypeScript strict mode, no implicit any outside adapter boundaries.
Server-only modules import 'server-only'.
Components are function components with typed props; interactive widgets are
accessible (labels, focus states, keyboard operable).

Naming: files kebab-case, components PascalCase, hooks useX().`,
    nextFeatures: `- Picture-in-picture polish and keyboard shortcut overlay.
- "Because you watched" using genre vectors rather than raw co-occurrence.
- Download resumability across reloads via the service worker.
- Collections sharing between profiles on one account.`,
    constraints: `Do not invent popularity metrics, review counts, or streaming
availability. If a value is unknown, render nothing rather than a guess.

Do not add a heavy dependency without a written reason. No client-side secrets,
no DRM claims that are not implemented, no scraping third-party stream sources.`,
    freeform: `Example: make the movie cards larger, calm the hover animation, use a lighter
background, speed up loading, add a dedicated anime shelf, and improve search
ranking — while keeping everything that already works.`,
  };
}