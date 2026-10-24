'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { formatClock, formatRelativeTime, formatRuntime } from '@/lib/format';
import type { LibraryPayload } from '@/server/library';
import { snapshotToSummary } from '@/lib/library';
import { TitleCard } from '@/components/catalog/title-card';
import { ContinueCard } from '@/components/catalog/continue-card';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/states';
import { useToast } from '@/components/providers/toast-provider';
import { useLibrary } from '@/components/providers/library-provider';
import {
  IconBookmark,
  IconCheck,
  IconClock,
  IconDownload,
  IconHeart,
  IconHistory,
  IconPlus,
  IconTrash,
} from '@/components/ui/icon';

type TabId = 'watchlist' | 'continue' | 'favorites' | 'watched' | 'history' | 'collections' | 'downloads';

const TABS: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
  { id: 'watchlist', label: 'Watchlist', icon: <IconBookmark size={14} /> },
  { id: 'continue', label: 'Continue', icon: <IconClock size={14} /> },
  { id: 'favorites', label: 'Favourites', icon: <IconHeart size={14} /> },
  { id: 'watched', label: 'Watched', icon: <IconCheck size={14} /> },
  { id: 'history', label: 'History', icon: <IconHistory size={14} /> },
  { id: 'collections', label: 'Collections', icon: <IconPlus size={14} /> },
  { id: 'downloads', label: 'Downloads', icon: <IconDownload size={14} /> },
];

export function LibraryView({
  data,
  initialTab = 'watchlist',
}: {
  data: LibraryPayload;
  initialTab?: TabId;
}) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const { refresh } = useLibrary();
  const { notify } = useToast();

  const watched = useMemo(
    () => data.history.filter((entry) => entry.secondsWatched >= 600),
    [data.history],
  );

  return (
    <div className="px-[var(--pad-x)] pb-16 pt-6">
      <header className="mb-6">
        <h1 className="text-[26px] font-bold tracking-tight md:text-[32px]">My library</h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">
          Everything saved to this profile. It travels with your account, so signing in on another
          device brings the same library with it.
        </p>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-1 border-b border-line pb-3">
        {TABS.map((item) => {
          const count = countFor(item.id, data, watched.length);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-medium transition-colors',
                tab === item.id
                  ? 'bg-white/10 text-fg'
                  : 'text-muted hover:bg-white/6 hover:text-fg',
              )}
            >
              {item.icon}
              {item.label}
              {count > 0 ? (
                <span className="rounded-full bg-white/10 px-1.5 text-[10.5px]">{count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {tab === 'watchlist' ? (
        <Section
          title="Your watchlist"
          empty="Nothing saved yet. Use the bookmark button on any title to keep it here."
        >
          <ul className="grid grid-cols-3 gap-x-3.5 gap-y-6 sm:grid-cols-4 md:grid-cols-6">
            {data.watchlist.map((entry) => (
              <li key={entry.snapshot.id}>
                <TitleCard title={snapshotToSummary(entry.snapshot) as never} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === 'continue' ? (
        <Section
          title="Continue watching"
          empty="Nothing in progress. Start something and it will appear here automatically."
        >
          <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {data.progress.map((entry) => (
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
                />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === 'favorites' ? (
        <Section title="Favourites" empty="Mark a title as a favourite to keep it here.">
          <ul className="grid grid-cols-3 gap-x-3.5 gap-y-6 sm:grid-cols-4 md:grid-cols-6">
            {data.favorites.map((entry) => (
              <li key={entry.snapshot.id}>
                <TitleCard title={snapshotToSummary(entry.snapshot) as never} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === 'watched' ? (
        <Section
          title="Watched"
          empty="Titles you have watched for at least ten minutes will collect here."
        >
          <ul className="grid grid-cols-3 gap-x-3.5 gap-y-6 sm:grid-cols-4 md:grid-cols-6">
            {watched.map((entry) => (
              <li key={entry.id}>
                <TitleCard title={snapshotToSummary(entry.snapshot) as never} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === 'history' ? (
        <Section title="Viewing history" empty="Your history is empty — and that is a privacy setting away.">
          <div className="mb-4 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => setHistoryOpen(true)}>
              View as list
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                if (!window.confirm('Clear your entire viewing history for this profile?')) return;
                await fetch('/api/library/history', { method: 'DELETE' });
                notify('Viewing history cleared', 'info');
                void refresh();
              }}
            >
              <IconTrash size={14} />
              Clear all history
            </Button>
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {data.history.slice(0, 12).map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 px-3.5 py-3">
                <Link
                  href={`/title/${encodeURIComponent(entry.titleId)}`}
                  className="min-w-0 flex-1 truncate text-[13px] font-medium hover:underline"
                >
                  {entry.snapshot.title}
                </Link>
                <span className="shrink-0 text-[11.5px] text-faint">
                  {formatRelativeTime(entry.watchedAt)} · {formatClock(entry.secondsWatched)}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${entry.snapshot.title} from history`}
                  onClick={async () => {
                    await fetch(`/api/library/history?id=${entry.id}`, { method: 'DELETE' });
                    void refresh();
                  }}
                  className="shrink-0 rounded-md p-1.5 text-faint transition-colors hover:bg-danger/10 hover:text-danger"
                >
                  <IconTrash size={14} />
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === 'collections' ? (
        <Section
          title="My collections"
          empty="Group titles into named collections — for a film night, a class, a trip."
          action={
            <Button variant="secondary" size="sm" onClick={() => setCreating(true)}>
              <IconPlus size={14} />
              New collection
            </Button>
          }
        >
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.collections.map((collection) => (
              <li key={collection.id} className="rounded-xl border border-line p-4">
                <h3 className="text-[14px] font-semibold">{collection.name}</h3>
                {collection.description ? (
                  <p className="mt-1 text-[12.5px] text-muted">{collection.description}</p>
                ) : null}
                <p className="mt-2 text-[11.5px] text-faint">
                  {collection.titleIds.length} title{collection.titleIds.length === 1 ? '' : 's'} ·{' '}
                  {formatRuntime(null) || ''} created {formatRelativeTime(collection.createdAt)}
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      if (!window.confirm(`Delete “${collection.name}”?`)) return;
                      await fetch(`/api/library/collections?id=${collection.id}`, { method: 'DELETE' });
                      notify('Collection deleted', 'info');
                      void refresh();
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === 'downloads' ? (
        <Section
          title="Downloads"
          empty="Nothing downloaded. Open a title and use Download to save a file this browser is allowed to keep."
        >
          <Link href="/downloads">
            <Button variant="secondary" size="sm">
              Open the download manager
            </Button>
          </Link>
          {data.downloads.length > 0 ? (
            <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
              {data.downloads.slice(0, 8).map((job) => (
                <li key={job.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px]">
                  <span className="truncate">{job.titleName}</span>
                  <span className="shrink-0 text-faint">{job.status}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>
      ) : null}

      <Dialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Viewing history"
        description="Newest first. Individual entries can be removed."
        size="lg"
      >
        <ul className="divide-y divide-line">
          {data.history.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 py-2.5">
              <Link
                href={`/title/${encodeURIComponent(entry.titleId)}`}
                className="min-w-0 flex-1 truncate text-[13px] hover:underline"
              >
                {entry.snapshot.title}
              </Link>
              <span className="shrink-0 text-[11.5px] text-faint">
                {formatRelativeTime(entry.watchedAt)} · {formatClock(entry.secondsWatched)} watched
              </span>
              <button
                type="button"
                aria-label="Remove"
                onClick={async () => {
                  await fetch(`/api/library/history?id=${entry.id}`, { method: 'DELETE' });
                  void refresh();
                }}
                className="rounded-md p-1.5 text-faint hover:text-danger"
              >
                <IconTrash size={14} />
              </button>
            </li>
          ))}
        </ul>
      </Dialog>

      <NewCollectionDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          notify('Collection created', 'success');
          void refresh();
        }}
      />
    </div>
  );
}

function Section({
  title,
  empty,
  action,
  children,
}: {
  title: string;
  empty: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      {Array.isArray(children) && children.length === 0 ? (
        <EmptyState title="Nothing here yet" description={empty} />
      ) : (
        children
      )}
    </section>
  );
}

function NewCollectionDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New collection"
      description="A named group of titles, kept against this profile."
      size="sm"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const response = await fetch('/api/library/collections', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ name, description }),
                });
                if (!response.ok) {
                  const body = (await response.json()) as { error?: string };
                  setError(body.error ?? 'Could not create the collection.');
                  return;
                }
                setName('');
                setDescription('');
                onCreated();
              } finally {
                setBusy(false);
              }
            }}
          >
            Create
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="Name" htmlFor="collection-name">
          <Input
            id="collection-name"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            placeholder="Friday night films"
          />
        </Field>
        <Field label="Description (optional)" htmlFor="collection-description">
          <Input
            id="collection-description"
            value={description}
            maxLength={240}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        {error ? <p className="text-[12.5px] text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}

function countFor(tab: TabId, data: LibraryPayload, watchedCount: number): number {
  switch (tab) {
    case 'watchlist':
      return data.watchlist.length;
    case 'continue':
      return data.progress.length;
    case 'favorites':
      return data.favorites.length;
    case 'watched':
      return watchedCount;
    case 'history':
      return data.history.length;
    case 'collections':
      return data.collections.length;
    case 'downloads':
      return data.downloads.length;
    default:
      return 0;
  }
}

