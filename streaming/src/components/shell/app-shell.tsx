'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { MOBILE_NAV, isActiveNav } from '@/config/navigation';
import { Header, type HeaderProfile } from './header';
import { MobileDrawer, Sidebar } from './sidebar';
import { DevelopmentBanner } from './development-banner';
import { useSettings } from '@/components/providers/settings-provider';
import { brand } from '@/config/brand';
import { BrandLogo } from '@/components/brand-logo';

export function AppShell({
  profile,
  devCatalog = false,
  isAdmin = false,
  announcement = null,
  children,
}: {
  profile: HeaderProfile;
  /** True when the connected catalog is the bundled development dataset. */
  devCatalog?: boolean;
  isAdmin?: boolean;
  /** Deployment-wide notice written by an admin. */
  announcement?: string | null;
  children: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const { settings, update } = useSettings();
  const sidebarMode = settings.appearance.sidebar;
  const collapsed = sidebarMode === 'collapsed';
  const hidden = sidebarMode === 'hidden';

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const hasNotice = Boolean(announcement) || devCatalog;
  const shellStyle = { '--hero-lift': hasNotice ? '0px' : 'var(--header-h)' } as CSSProperties;
  const toggleSidebar = useCallback(() => void update({ appearance: { ...settings.appearance, sidebar: collapsed ? 'expanded' : 'collapsed' } }), [collapsed, settings.appearance, update]);
  const retractSidebar = useCallback(() => void update({ appearance: { ...settings.appearance, sidebar: 'hidden' } }), [settings.appearance, update]);
  const expandSidebar = useCallback(() => void update({ appearance: { ...settings.appearance, sidebar: 'expanded' } }), [settings.appearance, update]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  /**
   * The player owns the whole viewport. Rendering the sidebar, header and
   * bottom bar around it only steals space from the video.
   */
  const immersive = pathname.startsWith('/watch/');
  if (immersive) {
    return (
      <div className="min-h-dvh bg-black">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-ink"
        >
          Skip to player
        </a>
        <main id="main" className="min-h-dvh">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-ground">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-ink"
      >
        Skip to content
      </a>

      <Sidebar
        collapsed={collapsed}
        hidden={hidden}
        onToggle={toggleSidebar}
        onRetract={retractSidebar}
        onExpand={expandSidebar}
        profileName={profile.name}
        isKids={profile.kind === 'kids'}
        isAdmin={isAdmin}
      />

      <MobileDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        profileName={profile.name}
        isKids={profile.kind === 'kids'}
        isAdmin={isAdmin}
      />

      <div
        style={shellStyle}
        className={cn(
          'flex min-w-0 flex-1 flex-col transition-[margin-left] duration-300 ease-cinema max-lg:ml-0',
          !hidden && !collapsed && 'lg:ml-[var(--sidebar-w)]',
          !hidden && collapsed && 'lg:ml-[var(--sidebar-w-collapsed)]',
        )}
      >
        <header className="fixed inset-x-0 top-0 z-40 transition-colors duration-300">
          <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/40 to-transparent" />
          <div className="relative mx-auto flex h-[var(--header-h)] items-center gap-6 px-[var(--pad-x)]">
            <div className="flex items-center gap-2 lg:hidden">
              <Link href="/home" className="flex items-center gap-2">
                <BrandLogo size={28} priority />
                <span className="text-[18px] font-black tracking-tight text-white">{brand.name}</span>
              </Link>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Header profile={profile} onOpenDrawer={() => setDrawerOpen(true)} hideBrand />
            </div>
          </div>
        </header>

        <div className="flex min-w-0 flex-1 flex-col pt-[var(--header-h)]">
          {announcement ? (
            <div
              role="status"
              className="border-b border-accent/25 bg-accent/10 px-4 py-2 text-center text-[12px] leading-snug text-fg"
            >
              {announcement}
            </div>
          ) : null}
          {devCatalog ? <DevelopmentBanner /> : null}
          <main id="main" className="min-w-0 flex-1 pb-16 lg:pb-0">
            {children}
          </main>
        </div>
      </div>

      <nav
        aria-label="Primary mobile"
        className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-line bg-chrome/95 backdrop-blur-xl lg:hidden"
      >
        {MOBILE_NAV.map((item) => {
          const active = isActiveNav(pathname, item);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors',
                active ? 'text-accent' : 'text-muted',
              )}
            >
              <Icon size={19} />
              {item.mobileLabel ?? item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
