'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { brand } from '@/config/brand';
import { NAV_GROUPS, isActiveNav, navGroupsFor } from '@/config/navigation';
import { IconChevronLeft, IconChevronRight } from '@/components/ui/icon';
import { BrandLogo } from '@/components/brand-logo';
import { SearchField } from '@/components/search/search-field';

export function Sidebar({
  collapsed,
  hidden,
  onToggle,
  onRetract,
  onExpand,
  onNavigate,
  profileName,
  isKids,
  isAdmin = false,
}: {
  collapsed: boolean;
  hidden: boolean;
  onToggle: () => void;
  onRetract: () => void;
  onExpand: () => void;
  onNavigate?: () => void;
  profileName: string;
  isKids: boolean;
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const groups = navGroupsFor(isAdmin);
  const [hoverExpand, setHoverExpand] = useState(false);
  const [hoverTimer, setHoverTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    return () => {
      if (hoverTimer) clearTimeout(hoverTimer);
    };
  }, [hoverTimer]);

  const expanded = !collapsed || hoverExpand;

  // Fully retracted: nothing but a slim handle, so the content gets the width.
  if (hidden) {
    return (
      <button
        type="button"
        onClick={onExpand}
        aria-label="Show sidebar"
        title="Show sidebar"
        className="fixed left-0 top-1/2 z-50 hidden h-16 w-3 -translate-y-1/2 items-center justify-center rounded-r-lg border border-l-0 border-line bg-chrome/85 text-faint backdrop-blur transition-colors hover:text-fg focus-visible:text-fg lg:flex"
      >
        <span className="h-8 w-[3px] rounded-full bg-current" aria-hidden="true" />
      </button>
    );
  }

  return (
    <nav
      ref={navRef}
      aria-label="Primary"
      data-collapsed={collapsed}
      onMouseEnter={() => {
        if (!collapsed) return;
        setHoverTimer(setTimeout(() => setHoverExpand(true), 140));
      }}
      onMouseLeave={() => {
        if (hoverTimer) clearTimeout(hoverTimer);
        setHoverExpand(false);
      }}
      className={cn(
        'group/sidebar fixed inset-y-0 left-0 z-50 flex flex-col',
        'border-r border-line bg-chrome/92 backdrop-blur-xl transition-[width] duration-300 ease-cinema',
        'w-[var(--sidebar-w)] data-[collapsed=true]:w-[var(--sidebar-w-collapsed)]',
        'max-lg:hidden',
      )}
    >
      <div className="flex h-[var(--header-h)] shrink-0 items-center gap-2.5 px-4">
        <Link
          href="/home"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg px-1 py-1 transition-opacity hover:opacity-85"
        >
          <BrandLogo size={26} className="shrink-0" priority />
          <span
            className={cn(
              'overflow-hidden text-[15px] font-bold tracking-[0.18em] transition-opacity duration-200',
              !expanded && 'pointer-events-none w-0 opacity-0',
            )}
          >
            {brand.wordmark}
          </span>
        </Link>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2.5 pb-3">
        <div className={cn('mb-3', !expanded && 'pointer-events-none opacity-0')}>
          <SearchField compact placeholder="Search titles…" />
        </div>
        {groups.map((group) => (
          <div key={group.title} className="mb-4">
            <h2
              className={cn(
                'px-2.5 pb-1.5 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-faint',
                'transition-opacity duration-200',
                !expanded && 'opacity-0',
              )}
            >
              {group.title}
            </h2>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActiveNav(pathname, item);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        'group/item relative flex items-center gap-3 rounded-lg px-2.5 py-2.5',
                        'text-[13.5px] font-medium transition-colors duration-150',
                        active
                          ? 'bg-white/10 text-fg'
                          : 'text-muted hover:bg-white/6 hover:text-fg',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-accent transition-opacity',
                          active ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <Icon size={19} className="shrink-0" />
                      <span
                        className={cn(
                          'truncate transition-opacity duration-200',
                          !expanded && 'pointer-events-none w-0 opacity-0',
                        )}
                      >
                        {item.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="shrink-0 border-t border-line p-2.5">
        <div
          className={cn(
            'mb-2 flex items-center gap-2.5 rounded-lg bg-white/5 px-2.5 py-2 transition-opacity duration-200',
            !expanded && 'justify-center opacity-0',
          )}
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent/20 text-[11px] font-bold text-accent">
            {initials(profileName)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[12.5px] font-semibold leading-tight">{profileName}</p>
            <p className="truncate text-[11px] leading-tight text-faint">{isKids ? 'Kids profile' : 'Profile'}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-pressed={collapsed}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium',
            'text-muted transition-colors hover:bg-white/6 hover:text-fg',
          )}
        >
          {collapsed ? <IconChevronRight size={18} /> : <IconChevronLeft size={18} />}
          <span className={cn('transition-opacity duration-200', !expanded && 'opacity-0')}>Collapse</span>
        </button>
        <button
          type="button"
          onClick={onRetract}
          aria-label="Retract sidebar completely"
          className={cn(
            'mt-0.5 flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium',
            'text-muted transition-colors hover:bg-white/6 hover:text-fg',
          )}
        >
          <IconChevronLeft size={18} className="rotate-180" />
          <span className={cn('transition-opacity duration-200', !expanded && 'opacity-0')}>
            Retract
          </span>
        </button>
      </div>
    </nav>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function MobileBottomNavSpacer() {
  return <div aria-hidden="true" className="h-16 lg:hidden" />;
}

export function MobileDrawer({
  open,
  onClose,
  profileName,
  isKids,
  isAdmin = false,
}: {
  open: boolean;
  onClose: () => void;
  profileName: string;
  isKids: boolean;
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const groups = navGroupsFor(isAdmin);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] lg:hidden">
      <button
        type="button"
        aria-label="Close navigation"
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
      />
      <div className="absolute inset-y-0 left-0 flex w-[86vw] max-w-[19rem] flex-col border-r border-line bg-chrome shadow-pop animate-fade">
        <div className="flex h-[var(--header-h)] items-center gap-2.5 border-b border-line px-4">
          <BrandLogo size={24} priority />
          <span className="text-[15px] font-bold tracking-[0.18em]">{brand.wordmark}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-3">
          {groups.map((group) => (
            <div key={group.title} className="mb-4">
              <h2 className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-faint">
                {group.title}
              </h2>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActiveNav(pathname, item);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 rounded-lg px-2.5 py-3 text-[14px] font-medium',
                          active ? 'bg-white/10 text-fg' : 'text-muted hover:bg-white/6 hover:text-fg',
                        )}
                      >
                        <Icon size={19} />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-line p-3 text-[12px] text-faint">
          Watching as <span className="font-semibold text-muted">{profileName}</span>
          {isKids ? ' (kids)' : ''}
        </div>
      </div>
    </div>
  );
}

export { NAV_GROUPS };