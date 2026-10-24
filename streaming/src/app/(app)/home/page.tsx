import type { Metadata } from 'next';
import Link from 'next/link';
import { getActiveViewer } from '@/server/auth';
import { getSettings } from '@/server/db/repository';
import { getTrending } from '@/server/catalog';
import { getGenreRailItems, playableTitleIds, resolveGenreRails, resolveShelves } from '@/server/catalog/home';
import { listContinueWatching, listWatchlist } from '@/server/db/repository';
import { Hero, type FeaturedTitle } from '@/components/catalog/hero';
import { CatalogRow } from '@/components/catalog/catalog-row';
import { ContinueCard } from '@/components/catalog/continue-card';
import { Button } from '@/components/ui/button';
import { IconBookmark, IconLibrary } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/states';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const viewer = await getActiveViewer();
  if (!viewer?.profile) return null;
  const profile = viewer.profile;
  const settings = await getSettings(profile.id);

  const [shelves, continueWatching, watchlist, playable, trending] = await Promise.all([
    resolveShelves({
      profileId: profile.id,
      personalization: settings.privacy.personalization,
      isKids: profile.kind === 'kids',
    }),
    listContinueWatching(profile.id, 14),
    listWatchlist(profile.id),
    playableTitleIds(),
    getTrending({ media: 'all', window: 'week', page: 1 }),
  ]);

  // Hero picks the five most prominent titles this deployment can actually play,
  // falling back to metadata-only titles so the banner is never empty.
  const playableFeatured = trending.items.filter((item) => playable.has(item.id));
  const heroSource = [...playableFeatured, ...trending.items.filter((item) => !playable.has(item.id))].slice(0, 5);

  const featured: FeaturedTitle[] = heroSource.map((title) => ({
    title,
    playable: playable.has(title.id),
    logoAvailable: Boolean(title.backdropUrl),
    preview: null,
  }));

  const genreRails = resolveGenreRails(profile.kind === 'kids');
  const genreItems = (
    await getGenreRailItems(
      genreRails.slice(0, 6).map((rail) => ({
        genre: rail.genre,
        isKids: profile.kind === 'kids',
        excludeIds: trending.items.map((item) => item.id),
        limit: 18,
      })),
    )
  ).map((items, index) => ({ rail: genreRails[index]!, items }));

  const rows = shelves.filter((shelf) => shelf.key !== 'trending');

  return (
    <div className="pb-16">
      <Hero featured={featured} />

      <div className="mt-6 px-[var(--pad-x)]">
        {continueWatching.length > 0 ? (
          <section className="mb-[var(--row-gap)]" aria-label="Continue watching">
            <div className="mb-2.5 flex items-baseline justify-between gap-3">
              <h2 className="text-[17px] font-bold tracking-tight md:text-[19px]">Continue watching</h2>
              <Link href="/continue" className="text-[12px] font-medium text-muted hover:text-fg">
                All progress →
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {continueWatching.map((entry) => (
                <li key={entry.titleId}>
                  <ContinueCard
                    titleId={entry.titleId}
                    title={entry.snapshot.title}
                    kind={entry.snapshot.kind}
                    posterUrl={entry.snapshot.posterUrl}
                    backdropUrl={entry.snapshot.backdropUrl}
                    overview={entry.snapshot.overview}
                    genres={entry.snapshot.genres}
                    year={entry.snapshot.year}
                    positionSeconds={entry.positionSeconds}
                    durationSeconds={entry.durationSeconds}
                    playable={playable.has(entry.titleId)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {shelves
          .filter((shelf) => shelf.key === 'trending')
          .map((shelf) => (
            <CatalogRow
              key={shelf.key}
              title={shelf.title}
              subtitle={shelf.subtitle}
              href={shelf.href}
              ranked={shelf.ranked}
              size="large"
              items={shelf.items}
            />
          ))}

        {rows.map((shelf) => (
          <CatalogRow
            key={shelf.key}
            title={shelf.title}
            subtitle={shelf.subtitle}
            href={shelf.href}
            items={shelf.items}
          />
        ))}

        {watchlist.length > 0 ? (
          <CatalogRow
            title="Your watchlist"
            subtitle={`${watchlist.length} saved`}
            href="/watchlist"
            items={watchlist.slice(0, 18).map((item) => ({
              id: item.id,
              providerId: item.id.split(':')[0] ?? 'dev',
              externalId: item.id.split(':')[2] ?? item.id,
              kind: item.kind,
              title: item.title,
              originalTitle: null,
              tagline: null,
              overview: item.overview,
              year: item.year,
              releaseDate: item.releaseDate,
              posterUrl: item.posterUrl,
              backdropUrl: item.backdropUrl,
              genres: item.genres,
              runtimeMinutes: item.runtimeMinutes,
              certification: item.certification,
              originalLanguage: null,
              voteAverage: null,
              voteCount: null,
              popularity: null,
              categories: item.categories as never,
              adult: false,
              playable: playable.has(item.id),
            }))}
          />
        ) : null}

        {genreItems
          .filter((entry) => entry.items.length > 0)
          .map((entry) => (
            <CatalogRow
              key={entry.rail.key}
              title={entry.rail.title}
              href={entry.rail.href}
              items={entry.items}
            />
          ))}

        {profile.kind === 'kids' ? null : (
          <section className="mb-[var(--row-gap)]">
            <div className="rounded-xl border border-line bg-elevated/40 p-5">
              <h2 className="text-[15px] font-bold tracking-tight">Still exploring?</h2>
              <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-muted">
                The catalog keeps going — every browse page paginates from the provider, so you can
                keep scrolling through the whole thing without loading it all at once.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/browse">
                  <Button variant="primary" size="sm">
                    Browse with filters
                  </Button>
                </Link>
                <Link href="/search">
                  <Button variant="secondary" size="sm">
                    Search the catalog
                  </Button>
                </Link>
                <Link href="/library">
                  <Button variant="ghost" size="sm">
                    <IconLibrary size={15} />
                    My library
                  </Button>
                </Link>
              </div>
            </div>
          </section>
        )}

        {shelves.length === 0 && continueWatching.length === 0 ? (
          <EmptyState
            icon={<IconBookmark size={22} />}
            title="Nothing to show yet"
            description="The connected catalog returned no titles. Check the provider credentials in Settings › About, or browse the development dataset."
            action={
              <Link href="/browse">
                <Button variant="primary" size="sm">
                  Open Browse
                </Button>
              </Link>
            }
          />
        ) : null}
      </div>
    </div>
  );
}