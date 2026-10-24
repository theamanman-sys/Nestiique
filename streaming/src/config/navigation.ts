import type { ComponentType, SVGProps } from 'react';
import {
  IconAdmin,
  IconBookmark,
  IconClock,
  IconCompass,
  IconDownload,
  IconFilm,
  IconHistory,
  IconHome,
  IconKids,
  IconLibrary,
  IconSearch,
  IconSettings,
  IconSparkle,
  IconTv,
} from '@/components/ui/icon';

export interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;
  /** Short label used by the mobile bottom bar. */
  mobileLabel?: string;
  description: string;
  match?: 'exact' | 'prefix';
  /** Only rendered when the signed-in account holds the admin role. */
  adminOnly?: boolean;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Discover',
    items: [
      { href: '/home', label: 'Home', icon: IconHome, mobileLabel: 'Home', description: 'Trending and rows picked for you', match: 'exact' },
      { href: '/tv', label: 'TV Shows', icon: IconTv, mobileLabel: 'TV', description: 'Series, seasons and episodes', match: 'exact' },
      { href: '/movies', label: 'Movies', icon: IconFilm, mobileLabel: 'Movies', description: 'Feature films and collections', match: 'exact' },
      { href: '/new-popular', label: 'New & Popular', icon: IconSparkle, mobileLabel: 'New', description: 'New releases and trending', match: 'prefix' },
      { href: '/library', label: 'My List', icon: IconLibrary, mobileLabel: 'My List', description: 'Everything you have saved', match: 'prefix' },
    ],
  },
  {
    title: 'Browse',
    items: [
      { href: '/search', label: 'Search', icon: IconSearch, mobileLabel: 'Search', description: 'Find any title, person or genre', match: 'prefix' },
      { href: '/browse', label: 'Browse', icon: IconCompass, mobileLabel: 'Browse', description: 'Filter the whole catalog', match: 'exact' },
      { href: '/anime', label: 'Anime', icon: IconSparkle, mobileLabel: 'Anime', description: 'Japanese animation', match: 'exact' },
      { href: '/kids', label: 'Kids', icon: IconKids, mobileLabel: 'Kids', description: 'Age-appropriate viewing', match: 'exact' },
    ],
  },
  {
    title: 'Your stuff',
    items: [
      { href: '/downloads', label: 'Downloads', icon: IconDownload, mobileLabel: 'Downloads', description: 'Manage offline downloads', match: 'exact' },
      { href: '/continue', label: 'Continue Watching', icon: IconClock, mobileLabel: 'Continue', description: 'Pick up where you stopped', match: 'exact' },
      { href: '/watchlist', label: 'Watchlist', icon: IconBookmark, mobileLabel: 'Watchlist', description: 'Titles saved for later', match: 'exact' },
      { href: '/history', label: 'History', icon: IconHistory, mobileLabel: 'History', description: 'Everything you have played', match: 'exact' },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/account', label: 'Account', icon: IconSettings, mobileLabel: 'Account', description: 'Profiles, plan, billing', match: 'prefix' },
      { href: '/settings', label: 'Settings', icon: IconSettings, mobileLabel: 'Settings', description: 'Preferences, privacy and build instructions', match: 'prefix' },
      {
        href: '/admin',
        label: 'Admin',
        icon: IconAdmin,
        description: 'Deployment switches, catalog health and accounts',
        match: 'prefix',
        adminOnly: true,
      },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

/**
 * The navigation an account may actually see.
 *
 * This only shapes the menu. Every `/admin` page and `/api/admin/*` route
 * re-checks the role on the server, so hiding the link is cosmetic, not a
 * security boundary.
 */
export function navGroupsFor(isAdmin: boolean): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.adminOnly || isAdmin),
  })).filter((group) => group.items.length > 0);
}

/** Bottom navigation on small screens. */
export const MOBILE_NAV: NavItem[] = [
  NAV_ITEMS[0]!,
  NAV_ITEMS[1]!,
  NAV_ITEMS[2]!,
  NAV_ITEMS[4]!,
  NAV_ITEMS[6]!,
];

export function isActiveNav(pathname: string, item: NavItem): boolean {
  if (item.match === 'exact') return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}