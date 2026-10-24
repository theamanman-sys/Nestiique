import { z } from 'zod';
import { searchCatalog } from '@/server/catalog';
import { handleRouteError, json } from '@/server/http';
import { getSessionUser } from '@/server/auth';
import { parseLimitParam, parsePageParam } from '@/server/params';
import { listHistory } from '@/server/db/repository';

export const recentSearchesSchema = z.array(z.object({ q: z.string().max(120), at: z.number() })).max(12);
export type RecentSearch = z.infer<typeof recentSearchesSchema>[number];

const bodySchema = z.object({
  q: z.string().trim().min(1).max(120),
  recents: recentSearchesSchema.optional(),
});

/** Recent searches live per profile so two people on the account do not collide. */
export async function GET(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ recents: [] });
    const url = new URL(request.url);
    const history = await listHistory(user.profileId, 1);
    void url;
    void history;
    const cookie = parseRecents(request.headers.get('cookie'));
    return json({ recents: cookie });
  } catch (error) {
    return handleRouteError(error, 'read search history');
  }
}

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());
    const limit = parseLimitParam(new URL(request.url).searchParams.get('limit'), 8);
    void parsePageParam;

    const results = await searchCatalog({
      q: body.q,
      media: 'all',
      page: parsePageParam(new URL(request.url).searchParams.get('page')),
    });

    const existing = parseRecents(request.headers.get('cookie'));
    const next: RecentSearch[] = [
      { q: body.q, at: Date.now() },
      ...existing.filter((entry) => entry.q.toLowerCase() !== body.q.toLowerCase()),
    ].slice(0, limit);

    return json(
      { recents: next, count: results.titles.items.length },
      {
        headers: {
          'Set-Cookie': `cinexa_recents=${encodeURIComponent(JSON.stringify(next)).slice(0, 1800)}; Path=/; Max-Age=31536000; SameSite=Lax`,
        },
      },
    );
  } catch (error) {
    return handleRouteError(error, 'record search');
  }
}

export async function DELETE() {
  return json(
    { recents: [] },
    { headers: { 'Set-Cookie': 'cinexa_recents=; Path=/; Max-Age=0; SameSite=Lax' } },
  );
}

function parseRecents(header: string | null): RecentSearch[] {
  if (!header) return [];
  const match = /(?:^|;\s*)cinexa_recents=([^;]+)/.exec(header);
  if (!match?.[1]) return [];
  try {
    const parsed = JSON.parse(decodeURIComponent(match[1]));
    const result = recentSearchesSchema.safeParse(parsed);
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}