import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDetails } from '@/server/catalog';
import { getActiveViewer } from '@/server/auth';
import { getProgress } from '@/server/db/repository';
import { getCatalogProvider } from '@/server/catalog';
import { Artwork } from '@/components/artwork';
import { TitleActions } from '@/components/title/title-actions';
import { SeasonEpisodes } from '@/components/title/season-episodes';
import { CatalogRow } from '@/components/catalog/catalog-row';
import { Badge, EmptyState, InlineNotice } from '@/components/ui/states';
import { Button } from '@/components/ui/button';
import { formatDate, formatRuntime, languageName } from '@/lib/format';
import { IconArrowLeft, IconExternal, IconInfo } from '@/components/ui/icon';
import type { TitleSummary } from '@/types/catalog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const details = await getDetails(decodeURIComponent(id));
  if (!details) return { title: 'Title not found' };
  return {
    title: details.title,
    description: details.overview.slice(0, 180),
  };
}

export default async function TitlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const titleId = decodeURIComponent(id);
  const details = await getDetails(titleId);
  if (!details) notFound();

  const viewer = await getActiveViewer();
  const progress = viewer?.profile ? await getProgress(viewer.profile.id, titleId) : null;
  const provider = getCatalogProvider();

  const meta = [
    details.year,
    details.certification,
    formatRuntime(details.runtimeMinutes),
    details.status,
    details.originalLanguage ? languageName(details.originalLanguage) : null,
    details.voteAverage != null ? `★ ${details.voteAverage.toFixed(1)}` : null,
  ].filter(Boolean);

  const similar: TitleSummary[] = details.similar;

  return (
    <div className="pb-16">
      {/* Backdrop hero */}
      <section className="relative isolate -mt-[var(--hero-lift,var(--header-h))]">
        <div className="absolute inset-0">
          <Artwork
            src={details.backdropUrl}
            alt=""
            seed={details.id}
            kind="backdrop"
            priority
            sizes="100vw"
            className="h-full w-full object-cover"
          />
        </div>
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ground via-ground/80 to-transparent" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-ground/95 via-ground/40 to-transparent" />
        <div aria-hidden="true" className="grain absolute inset-0" />

        <div className="relative px-[var(--pad-x)] pb-8 pt-[calc(var(--header-h)+3rem)]">
          <Link
            href="/home"
            className="mb-5 inline-flex items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-fg"
          >
            <IconArrowLeft size={15} />
            Back to browse
          </Link>

          <div className="flex flex-col gap-6 md:flex-row md:items-end">
            <div className="w-36 shrink-0 overflow-hidden rounded-xl shadow-lift ring-1 ring-inset ring-white/10 sm:w-44">
              <div className="aspect-[2/3]">
                <Artwork
                  src={details.posterUrl}
                  alt={details.title}
                  seed={details.id}
                  priority
                  sizes="180px"
                />
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Badge tone="accent">{details.kind === 'series' ? 'Series' : 'Film'}</Badge>
                {details.title.startsWith('CINEXA Demo') ? <Badge tone="warning">Demo production</Badge> : null}
                {details.adult ? <Badge tone="warning">Mature</Badge> : null}
                {details.availability.status === 'available' ? (
                  <Badge tone="positive">Playable</Badge>
                ) : (
                  <Badge>Metadata only</Badge>
                )}
              </div>
              <h1 className="text-balance text-[28px] font-black leading-[1.05] tracking-tight drop-shadow-2xl md:text-[42px]">
                {details.title}
              </h1>
              {details.tagline ? (
                <p className="mt-2 text-[14px] italic text-muted">{details.tagline}</p>
              ) : null}
              <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-medium text-white/70">
                {meta.map((value, index) => (
                  <span key={String(value) + index} className="flex items-center gap-2">
                    {index > 0 ? <span className="text-faint">·</span> : null}
                    {value}
                  </span>
                ))}
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="px-[var(--pad-x)]">
        <TitleActions
          title={details}
          media={details.availability.media}
          progressSeconds={progress?.positionSeconds ?? null}
        />

        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <section aria-label="Synopsis">
              <h2 className="mb-2 text-[15px] font-bold tracking-tight">Synopsis</h2>
              <p className="max-w-3xl text-pretty text-[14px] leading-relaxed text-white/80">
                {details.overview ||
                  'The metadata provider did not supply a synopsis for this title.'}
              </p>
              {details.genres.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {details.genres.map((genre) => (
                    <Link
                      key={genre}
                      href={`/genre/${genre.toLowerCase().replace(/\s+/g, '-')}`}
                      className="rounded-md border border-line px-2 py-0.5 text-[11.5px] text-muted transition-colors hover:border-line-strong hover:text-fg"
                    >
                      {genre}
                    </Link>
                  ))}
                </div>
              ) : null}
            </section>

            <div id="availability" className="mt-6 scroll-mt-24">
              {details.availability.status === 'available' ? (
                <InlineNotice tone="accent">
                  Playable in this deployment. {details.availability.media.length} source
                  {details.availability.media.length === 1 ? '' : 's'} connected
                  {details.availability.media[0]?.license
                    ? ` — ${details.availability.media[0].license}.`
                    : '.'}
                </InlineNotice>
              ) : (
                <InlineNotice tone="warning">
                  {details.availability.message ??
                    'This title is available as metadata only.'}{' '}
                  {provider.isLive
                    ? 'Add it to CINEXA_MEDIA_MANIFEST with a stream you hold the rights to in order to play or download it.'
                    : 'The bundled deployment only plays its own in-house generated trailers. Real titles are shown as metadata only, with no licensed stream attached.'}
                </InlineNotice>
              )}
            </div>

            {details.kind === 'series' && details.seasons.length > 0 ? (
              <div className="mt-8">
                <SeasonEpisodes
                  titleId={details.id}
                  seasons={details.seasons}
                  seasonNumber={details.seasons[0]?.seasonNumber ?? 1}
                  onSeasonChange={() => {
                    /* the list is loaded per-season by the component itself */
                  }}
                />
              </div>
            ) : null}
            {details.kind === 'series' && details.seasons.length === 0 ? (
              <div className="mt-8">
                <InlineNotice tone="warning">
                  No episode listing is available for this series in the connected catalog. The
                  bundled sample catalog does not invent episode names or air dates for real
                  shows. Connect TMDB metadata, or open one of the two CINEXA Demo productions,
                  to browse seasons and episodes.
                </InlineNotice>
              </div>
            ) : null}
          </div>

          <aside className="space-y-6">
            <section aria-label="Details">
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-faint">
                Details
              </h2>
              <dl className="space-y-1.5 text-[12.5px]">
                {details.releaseDate ? (
                  <Row label="Release" value={formatDate(details.releaseDate)} />
                ) : null}
                {details.runtimeMinutes ? (
                  <Row label="Runtime" value={formatRuntime(details.runtimeMinutes)} />
                ) : null}
                {details.status ? <Row label="Status" value={details.status} /> : null}
                {details.certification ? <Row label="Rated" value={details.certification} /> : null}
                {details.originalLanguage ? (
                  <Row label="Language" value={languageName(details.originalLanguage)} />
                ) : null}
                {details.voteAverage != null && details.voteCount ? (
                  <Row
                    label="Provider rating"
                    value={`${details.voteAverage.toFixed(1)} / 10 · ${details.voteCount.toLocaleString()} votes`}
                  />
                ) : null}
                <Row label="Source" value={provider.label} />
              </dl>
            </section>

            {details.cast.length > 0 ? (
              <section aria-label="Cast">
                <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-faint">
                  Cast
                </h2>
                <ul className="space-y-2">
                  {details.cast.slice(0, 8).map((person) => (
                    <li key={person.id} className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-elevated text-[11px] font-semibold text-muted">
                        {person.profileUrl ? (
                          <Artwork src={person.profileUrl} alt={person.name} seed={person.id} sizes="36px" />
                        ) : (
                          person.name.slice(0, 1)
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px]">{person.name}</span>
                        <span className="block truncate text-[11px] text-faint">{person.character}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {details.crew.length > 0 ? (
              <section aria-label="Crew">
                <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-faint">
                  Crew
                </h2>
                <ul className="space-y-1.5">
                  {details.crew.map((person) => (
                    <li key={`${person.id}-${person.character}`} className="text-[12.5px]">
                      <span className="text-muted">{person.character}</span>
                      <span className="block text-faint">{person.name}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {details.homepage ? (
              <a
                href={details.homepage}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 text-[12.5px] text-accent hover:underline"
              >
                <IconExternal size={14} />
                Official site
              </a>
            ) : null}
          </aside>
        </div>

        {similar.length > 0 ? (
          <div className="mt-12">
            <CatalogRow
              title="More like this"
              subtitle="Matched by the provider"
              items={similar}
            />
          </div>
        ) : (
          <div className="mt-12">
            <EmptyState
              icon={<IconInfo size={22} />}
              title="No similar titles"
              description="The catalog did not return related titles for this one. Browse by genre instead."
              action={
                <Link href="/browse">
                  <Button variant="secondary" size="sm">
                    Browse the catalog
                  </Button>
                </Link>
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-faint">{label}</dt>
      <dd className="text-right text-muted">{value}</dd>
    </div>
  );
}