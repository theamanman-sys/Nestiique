import { describe, expect, it } from 'vitest';
import { DevCatalogProvider } from '@/server/catalog/dev/provider';
import { makeTitleId, parseTitleId } from '@/server/catalog/provider';
import { dedupe } from '@/server/catalog';

const provider = new DevCatalogProvider();

describe('parseTitleId', () => {
  it('round-trips a well-formed id', () => {
    const id = makeTitleId('tmdb', 'movie', '603');
    expect(id).toBe('tmdb:movie:603');
    expect(parseTitleId(id)).toEqual({ providerId: 'tmdb', kind: 'movie', externalId: '603' });
  });

  it('rejects malformed ids instead of guessing', () => {
    expect(parseTitleId('603')).toBeNull();
    expect(parseTitleId('tmdb:album:603')).toBeNull();
    expect(parseTitleId('tmdb:movie:')).toBeNull();
  });
});

describe('DevCatalogProvider.pagination', () => {
  it('returns a first page with a cursor when more results exist', async () => {
    const page = await provider.discover({ media: 'all', sort: 'popularity', page: 1 });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.page).toBe(1);
    expect(page.hasMore).toBe(true);
    expect(page.cursor).toBe('2');
  });

  it('walks pages without ever repeating a title', async () => {
    const seen = new Set<string>();
    for (let page = 1; page <= 4; page += 1) {
      const result = await provider.discover({ media: 'all', sort: 'popularity', page });
      for (const item of result.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
      }
    }
    expect(seen.size).toBeGreaterThan(20);
  });

  it('reports the end of the catalog instead of looping forever', async () => {
    const last = await provider.discover({ media: 'all', sort: 'popularity', page: 999 });
    expect(last.hasMore).toBe(false);
    expect(last.cursor).toBeNull();
  });

  it('never fabricates ratings or popularity', async () => {
    const page = await provider.discover({ media: 'all', sort: 'popularity', page: 1 });
    for (const item of page.items) {
      expect(item.voteAverage).toBeNull();
      expect(item.voteCount).toBeNull();
      expect(item.popularity).toBeNull();
    }
  });
});

describe('DevCatalogProvider.filters', () => {
  it('filters by genre and actually changes the result set', async () => {
    const horror = await provider.discover({
      media: 'all',
      sort: 'popularity',
      page: 1,
      genreId: 'horror',
    });
    expect(horror.items.length).toBeGreaterThan(0);
    for (const item of horror.items) expect(item.genres).toContain('Horror');
  });

  it('filters by language', async () => {
    const japanese = await provider.discover({
      media: 'all',
      sort: 'popularity',
      page: 1,
      language: 'ja',
    });
    expect(japanese.items.length).toBeGreaterThan(0);
    for (const item of japanese.items) expect(item.originalLanguage).toBe('ja');
  });

  it('returns an empty page rather than an error when nothing matches', async () => {
    const none = await provider.discover({
      media: 'all',
      sort: 'popularity',
      page: 1,
      year: 1904,
    });
    expect(none.items).toEqual([]);
    expect(none.hasMore).toBe(false);
  });

  it('refuses to fake a minimum-rating match in a catalog with no ratings', async () => {
    const rated = await provider.discover({
      media: 'all',
      sort: 'popularity',
      page: 1,
      minRating: 8,
    });
    expect(rated.items).toEqual([]);
  });
});

describe('DevCatalogProvider.search', () => {
  it('matches on title', async () => {
    const result = await provider.search({ q: 'matrix', media: 'all', page: 1 });
    expect(result.titles.items.some((item) => item.title === 'The Matrix')).toBe(true);
  });

  it('matches on genre and language', async () => {
    const byGenre = await provider.search({ q: 'horror', media: 'all', page: 1 });
    expect(byGenre.titles.items.length).toBeGreaterThan(0);

    const byLanguage = await provider.search({ q: 'japanese', media: 'all', page: 1 });
    expect(byLanguage.titles.items.length).toBeGreaterThan(0);
  });

  it('reports that this catalog cannot search people', async () => {
    const result = await provider.search({ q: 'matrix', media: 'all', page: 1 });
    expect(result.peopleSupported).toBe(false);
    expect(result.people).toEqual([]);
  });

  it('returns nothing for a query that matches nothing', async () => {
    const result = await provider.search({ q: 'zzzznotarealtitle', media: 'all', page: 1 });
    expect(result.titles.items).toEqual([]);
  });

  it('searches by readable language name as well as language code', async () => {
    const byName = await provider.search({ q: 'japanese', media: 'all', page: 1 });
    expect(byName.titles.items.length).toBeGreaterThan(0);

    const byCode = await provider.search({ q: 'ja', media: 'all', page: 1 });
    expect(byCode.titles.items.length).toBeGreaterThan(0);
  });

  it('returns a usable page for a one-character query instead of throwing', async () => {
    const result = await provider.search({ q: 'x', media: 'all', page: 1 });
    expect(Array.isArray(result.titles.items)).toBe(true);
  });
});

describe('DevCatalogProvider.details', () => {
  it('marks playable titles using the media manifest', async () => {
    const details = await provider.details({
      providerId: 'dev',
      kind: 'movie',
      externalId: 'big-buck-bunny',
    });
    expect(details.availability.status).toBe('available');
    expect(details.availability.media.length).toBeGreaterThan(0);
    expect(details.availability.media.every((source) => Boolean(source.license))).toBe(true);
  });

  it('resolves the generated trailer for a catalogued title', async () => {
    const details = await provider.details({
      providerId: 'dev',
      kind: 'movie',
      externalId: 'inception',
    });
    expect(details.availability.status).toBe('available');
    expect(details.availability.media.length).toBeGreaterThan(0);
    expect(details.availability.media[0]?.license).toMatch(/generated|in-house/i);
    expect(details.availability.media[0]?.label).toMatch(/trailer/i);
  });

  it('returns related titles by shared genre', async () => {
    const details = await provider.details({
      providerId: 'dev',
      kind: 'movie',
      externalId: 'parasite',
    });
    expect(details.similar.length).toBeGreaterThan(0);
    expect(details.similar.every((item) => item.id !== details.id)).toBe(true);
  });

  it('throws for an unknown title rather than inventing one', async () => {
    await expect(
      provider.details({ providerId: 'dev', kind: 'movie', externalId: 'nope' }),
    ).rejects.toThrow(/Unknown title/);
  });
});

describe('DevCatalogProvider.trending', () => {
  it('returns a ranked, de-duplicated list', async () => {
    const page = await provider.trending({ media: 'all', window: 'week', page: 1 });
    const ids = page.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(0);
  });

  it('honours the media filter', async () => {
    const movies = await provider.trending({ media: 'movie', window: 'week', page: 1 });
    expect(movies.items.every((item) => item.kind === 'movie')).toBe(true);
  });
});

describe('DevCatalogProvider.supportsUpcoming', () => {
  it('is false, so no "coming soon" shelf is invented', () => {
    expect(provider.supportsUpcoming()).toBe(false);
  });
});

describe('dedupe', () => {
  it('keeps first occurrence order and drops repeats', () => {
    const input = [{ id: 'a' }, { id: 'b' }, { id: 'a' }, { id: 'c' }, { id: 'b' }];
    expect(dedupe(input).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });
});