import type { CategoryKey, MediaFilter, SortOption } from '@/types/catalog';

/**
 * Homepage shelves.
 *
 * Every shelf declares the provider query behind it so the label can never
 * drift from the data. Shelves whose data does not exist (no history, no
 * personalisation, provider cannot enumerate upcoming) are simply not rendered.
 */
export interface ShelfDef {
  key: string;
  title: string;
  subtitle?: string;
  /** Honest note about what is actually being ordered by. */
  note?: string;
  category: CategoryKey | 'trending';
  media: MediaFilter;
  genre?: string;
  sort?: SortOption;
  window?: 'day' | 'week';
  limit?: number;
  ranked?: boolean;
  /** Personal data required before the shelf makes sense. */
  requires?: 'history' | 'watchlist' | 'personalization';
  href?: string;
}

export const HOME_SHELVES: ShelfDef[] = [
  {
    key: 'trending',
    title: 'Trending now',
    subtitle: 'Ranked by the provider this week',
    category: 'trending',
    media: 'all',
    window: 'week',
    limit: 10,
    ranked: true,
    href: '/browse?sort=popularity',
  },
  {
    key: 'popular-week',
    title: 'Popular this week',
    category: 'movie',
    media: 'all',
    sort: 'popularity',
    limit: 18,
    href: '/browse?media=movie&sort=popularity',
  },
  {
    key: 'new-releases',
    title: 'New releases',
    subtitle: 'Released in the last few months',
    category: 'movie',
    media: 'all',
    sort: 'release_date',
    limit: 18,
    href: '/browse?sort=release_date',
  },
  {
    key: 'recommended',
    title: 'Recommended for you',
    subtitle: 'Built from what you actually watch',
    category: 'movie',
    media: 'all',
    sort: 'popularity',
    limit: 18,
    requires: 'personalization',
  },
  {
    key: 'top-rated',
    title: 'Top rated',
    category: 'movie',
    media: 'all',
    sort: 'rating',
    limit: 18,
    href: '/browse?sort=rating',
  },
  {
    key: 'because-you-watched',
    title: 'Because you watched',
    category: 'movie',
    media: 'all',
    sort: 'popularity',
    limit: 18,
    requires: 'history',
  },
  {
    key: 'recently-added',
    title: 'Recently added to the catalog',
    subtitle: 'Released within the last year',
    category: 'movie',
    media: 'all',
    sort: 'release_date',
    limit: 18,
    href: '/browse?sort=release_date',
  },
  {
    key: 'hidden-gems',
    title: 'Hidden gems',
    subtitle: 'Highly rated, outside the trending charts',
    category: 'movie',
    media: 'all',
    sort: 'rating',
    limit: 18,
  },
  {
    key: 'most-watched',
    title: 'Most watched',
    subtitle: 'Ordered by the provider popularity index',
    category: 'movie',
    media: 'movie',
    sort: 'popularity',
    limit: 18,
    note: 'popularity',
  },
  {
    key: 'anime',
    title: 'Anime',
    category: 'anime',
    media: 'anime',
    sort: 'popularity',
    limit: 18,
    href: '/anime',
  },
  {
    key: 'documentaries',
    title: 'Documentaries',
    category: 'documentary',
    media: 'documentary',
    sort: 'popularity',
    limit: 18,
    href: '/category/documentary',
  },
  {
    key: 'kids',
    title: 'Family & kids',
    category: 'kids',
    media: 'kids',
    sort: 'popularity',
    limit: 18,
    href: '/kids',
  },
  {
    key: 'coming-soon',
    title: 'Coming soon',
    subtitle: 'Titles with a release date in the future',
    category: 'coming-soon',
    media: 'all',
    sort: 'release_date',
    limit: 18,
    href: '/category/coming-soon',
  },
];

/** Genre rails shown under the main shelves. */
export const GENRE_RAILS: Array<{ key: string; title: string; genre: string; href: string }> = [
  { key: 'action', title: 'Action', genre: 'Action', href: '/genre/action' },
  { key: 'comedy', title: 'Comedy', genre: 'Comedy', href: '/genre/comedy' },
  { key: 'scifi', title: 'Science fiction', genre: 'Science Fiction', href: '/genre/science-fiction' },
  { key: 'horror', title: 'Horror', genre: 'Horror', href: '/genre/horror' },
  { key: 'thriller', title: 'Thrillers', genre: 'Thriller', href: '/genre/thriller' },
  { key: 'drama', title: 'Drama', genre: 'Drama', href: '/genre/drama' },
  { key: 'fantasy', title: 'Fantasy', genre: 'Fantasy', href: '/genre/fantasy' },
  { key: 'romance', title: 'Romance', genre: 'Romance', href: '/genre/romance' },
  { key: 'crime', title: 'Crime', genre: 'Crime', href: '/genre/crime' },
  { key: 'mystery', title: 'Mystery', genre: 'Mystery', href: '/genre/mystery' },
  { key: 'adventure', title: 'Adventure', genre: 'Adventure', href: '/genre/adventure' },
  { key: 'music', title: 'Music', genre: 'Music', href: '/genre/music' },
  { key: 'war', title: 'War', genre: 'War', href: '/genre/war' },
  { key: 'history', title: 'History', genre: 'History', href: '/genre/history' },
  { key: 'sports', title: 'Sports', genre: 'Sports', href: '/genre/sports' },
];

/** Category landing pages, in navigation order. */
export const CATEGORY_PAGES: Array<{
  key: CategoryKey;
  title: string;
  description: string;
  href: string;
  media: MediaFilter;
}> = [
  { key: 'anime', title: 'Anime', description: 'Japanese animation, from feature films to long-running series.', href: '/anime', media: 'anime' },
  { key: 'animation-movie', title: 'Animated movies', description: 'Feature-length animation from every studio tradition.', href: '/category/animation-movie', media: 'movie' },
  { key: 'animation-series', title: 'Animated series', description: 'Animation built for the screen, episode by episode.', href: '/category/animation-series', media: 'tv' },
  { key: 'reality', title: 'Reality TV', description: 'Reality formats, competition and documentary-soaked unscripted shows.', href: '/category/reality', media: 'tv' },
  { key: 'series', title: 'TV shows', description: 'Series with seasons, episodes and continuing stories.', href: '/tv', media: 'tv' },
  { key: 'miniseries', title: 'Mini-series', description: 'Limited series built around one story.', href: '/category/miniseries', media: 'tv' },
  { key: 'kdrama', title: 'K-dramas', description: 'Korean series and films, from romance to historical epics.', href: '/category/kdrama', media: 'tv' },
  { key: 'international', title: 'International cinema', description: 'Non-English-language features and series.', href: '/category/international', media: 'all' },
  { key: 'standup', title: 'Stand-up comedy', description: 'Recorded specials and comedy features.', href: '/category/standup', media: 'movie' },
  { key: 'documentary', title: 'Documentaries', description: 'Non-fiction features and series.', href: '/category/documentary', media: 'documentary' },
  { key: 'kids', title: 'Kids & family', description: 'Age-appropriate viewing for younger profiles.', href: '/kids', media: 'kids' },
  { key: 'coming-soon', title: 'Coming soon', description: 'Titles the provider has already scheduled.', href: '/category/coming-soon', media: 'all' },
];