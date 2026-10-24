'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatBytes, formatRelativeTime } from '@/lib/format';
import type { DownloadJob } from '@/types/app';
import { useDownloads } from './download-manager';
import { Button } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, InlineNotice, Skeleton } from '@/components/ui/states';
import {
  IconDownload,
  IconDrive,
  IconFolder,
  IconPause,
  IconPlay,
  IconRetry,
  IconTrash,
} from '@/components/ui/icon';
import { useToast } from '@/components/providers/toast-provider';
import { brand } from '@/config/brand';

type Filter = 'all' | 'active' | 'completed' | 'failed';

const STATUS_COPY: Record<DownloadJob['status'], string> = {
  queued: 'Queued',
  downloading: 'Downloading',
  paused: 'Paused',
  completed: 'Ready',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export function DownloadsView() {
  const { jobs, capabilities, usage, loading, error, pause, cancel, retry, remove, clearFinished, playLocally } =
    useDownloads();
  const [filter, setFilter] = useState<Filter>('all');
  const { notify } = useToast();
  const router = useRouter();

  const filtered = useMemo(() => {
    if (filter === 'all') return jobs;
    if (filter === 'active') return jobs.filter((job) => ['downloading', 'queued', 'paused'].includes(job.status));
    if (filter === 'completed') return jobs.filter((job) => job.status === 'completed');
    return jobs.filter((job) => ['failed', 'cancelled'].includes(job.status));
  }, [jobs, filter]);

  const counts = useMemo(
    () => ({
      all: jobs.length,
      active: jobs.filter((job) => ['downloading', 'queued', 'paused'].includes(job.status)).length,
      completed: jobs.filter((job) => job.status === 'completed').length,
      failed: jobs.filter((job) => ['failed', 'cancelled'].includes(job.status)).length,
    }),
    [jobs],
  );

  return (
    <div className="px-[var(--pad-x)] pb-16 pt-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight md:text-[32px]">Downloads</h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">
            Downloads move bytes straight from the media origin to your device. What this page can do
            depends on what your browser allows.
          </p>
        </div>
        {counts.all > 0 ? (
          <Button variant="ghost" size="sm" onClick={() => void clearFinished()}>
            Clear finished
          </Button>
        ) : null}
      </header>

      {/* Capability + storage report — honest about limits, no promises we can't keep. */}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-elevated/40 p-4">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
            <IconFolder size={15} />
            Destination
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
            {capabilities.fileSystemAccess
              ? 'You choose where each file is saved. The browser grants write access to that file only.'
              : capabilities.opfs
                ? `'This browser cannot write to a folder you pick, so files are kept in private app storage and played back ${brand.name}.`
                : 'This browser has neither folder access nor private app storage, so files go to the normal browser download manager.'}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-elevated/40 p-4">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
            <IconDrive size={15} />
            Storage
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
            {capabilities.storageEstimate && usage.usage != null && usage.quota != null
              ? `${formatBytes(usage.usage)} used of about ${formatBytes(usage.quota)} available to this site.`
              : capabilities.storageEstimate
                ? 'This browser reports a storage quota but not current usage.'
                : 'This browser does not expose storage usage to the page.'}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-elevated/40 p-4">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
            <IconDownload size={15} />
            Background downloads
          </p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
            Not available. A web page cannot keep downloading after you close the tab, unless a
            service worker is granted and the browser allows it — neither is implemented here.
          </p>
        </div>
      </div>

      <div className="mb-5 inline-flex flex-wrap gap-1 rounded-lg border border-line bg-ground/60 p-1">
        {(['all', 'active', 'completed', 'failed'] as Filter[]).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            aria-pressed={filter === value}
            className={cn(
              'rounded-md px-3 py-1.5 text-[12.5px] font-medium capitalize transition-colors',
              filter === value ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-white/6 hover:text-fg',
            )}
          >
            {value} ({counts[value]})
          </button>
        ))}
      </div>

      {error ? <ErrorState description={error} className="mb-6" /> : null}

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<IconDownload size={22} />}
          title={filter === 'all' ? 'No downloads yet' : `Nothing ${filter}`}
          description={
            filter === 'all'
              ? 'Open any title with a downloadable file and choose a quality. Titles without a licensed file keep their Download button disabled with the reason shown.'
              : 'Try a different filter.'
          }
          action={
            <Link href="/browse">
              <Button variant="primary" size="sm">
                Find something to download
              </Button>
            </Link>
          }
        />
      ) : (
        <ul className="space-y-2">
          {filtered.map((job) => {
            const percent =
              job.bytesTotal && job.bytesTotal > 0
                ? Math.min(100, Math.round((job.bytesDone / job.bytesTotal) * 100))
                : null;
            return (
              <li
                key={job.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-elevated/35 p-3"
              >
                <span className="flex h-12 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-ground text-faint">
                  <IconDownload size={16} />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{job.titleName}</span>
                  <span className="mt-0.5 block truncate text-[11.5px] text-faint">
                    {job.renditionLabel} · {STATUS_COPY[job.status]} · {formatRelativeTime(job.createdAt)}
                  </span>
                  <span className="mt-1.5 flex items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12">
                      <span
                        className={cn(
                          'block h-full transition-[width] duration-300',
                          job.status === 'failed' ? 'bg-danger' : 'bg-accent',
                        )}
                        style={{ width: `${percent ?? (job.status === 'completed' ? 100 : 0)}%` }}
                      />
                    </span>
                    <span className="shrink-0 text-[11px] text-faint">
                      {job.bytesTotal
                        ? `${formatBytes(job.bytesDone)} / ${formatBytes(job.bytesTotal)}`
                        : 'size not reported'}
                    </span>
                  </span>
                  {job.error ? (
                    <span className="mt-1 block text-[11.5px] text-danger">{job.error}</span>
                  ) : null}
                  {job.method === 'browser' && job.status === 'completed' ? (
                    <span className="mt-1 block text-[11px] text-faint">
                      Handed to the browser&apos;s download manager — the page cannot track its progress
                      or know where it was saved.
                    </span>
                  ) : null}
                </span>

                <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {job.status === 'downloading' ? (
                    <>
                      <Badge tone="accent">{percent != null ? `${percent}%` : 'Working'}</Badge>
                      <Button variant="ghost" size="sm" onClick={() => pause(job.id)}>
                        <IconPause size={14} />
                        Pause
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void cancel(job.id)}>
                        Cancel
                      </Button>
                    </>
                  ) : null}

                  {job.status === 'paused' ? (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => void retry(job.id)}>
                        <IconPlay size={14} />
                        Resume
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void cancel(job.id)}>
                        Cancel
                      </Button>
                    </>
                  ) : null}

                  {job.status === 'completed' ? (
                    <>
                      <Badge tone="positive">Ready</Badge>
                      {job.fileName?.startsWith('cinexa-downloads/') ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={async () => {
                            const url = await playLocally(job.fileName!);
                            if (url) router.push(`/watch/${encodeURIComponent(job.titleId)}?local=1&url=${encodeURIComponent(url)}`);
                            else notify('The offline file could not be opened.', 'error');
                          }}
                        >
                          <IconPlay size={14} />
                          Play offline
                        </Button>
                      ) : null}
                      <Button variant="ghost" size="sm" onClick={() => void remove(job.id)}>
                        <IconTrash size={14} />
                        Remove
                      </Button>
                    </>
                  ) : null}

                  {job.status === 'failed' || job.status === 'cancelled' ? (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => void retry(job.id)}>
                        <IconRetry size={14} />
                        Retry
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void remove(job.id)}>
                        <IconTrash size={14} />
                        Remove
                      </Button>
                    </>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <InlineNotice className="mt-8">
        Protected (DRM) streams cannot be downloaded by a web application, and this build does not
        attempt to bypass any provider restriction. Offline playback exists only for media this
        deployment is licensed to serve and only as far as your browser&apos;s storage rules allow.
      </InlineNotice>
    </div>
  );
}