'use client';

import { useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatBytes } from '@/lib/format';
import type { MediaSource, Rendition } from '@/types/catalog';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge, InlineNotice } from '@/components/ui/states';
import { IconDownload, IconFolder, IconInfo } from '@/components/ui/icon';
import { useDownloads } from './download-manager';
import { useSettings } from '@/components/providers/settings-provider';
import { brand } from '@/config/brand';

export interface DownloadDialogProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  titleName: string;
  posterUrl: string | null;
  media: MediaSource[];
  onQueued?: () => void;
}

/**
 * Download options.
 *
 * Every option here is derived from the media manifest — quality labels come
 * from real rendition heights, sizes come from a `Content-Length` probe, and
 * anything unknown is stated as unknown. Nothing is invented to fill the dialog.
 */
export function DownloadDialog({
  open,
  onClose,
  titleId,
  titleName,
  posterUrl,
  media,
  onQueued,
}: DownloadDialogProps) {
  const { start, capabilities, jobs } = useDownloads();
  const { settings, update } = useSettings();
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);

  const sources = useMemo(() => media.filter((source) => source.renditions.length > 0), [media]);

  const renditions: Array<{ source: MediaSource; rendition: Rendition }> = useMemo(
    () =>
      sources.flatMap((source) =>
        source.renditions.map((rendition) => ({ source, rendition })),
      ),
    [sources],
  );

  const activeSourceId = chosen ?? sources[0]?.id ?? null;
  const activeRenditions = renditions.filter((entry) => entry.source.id === activeSourceId);

  const startDownload = async (entry: { source: MediaSource; rendition: Rendition }) => {
    setBusy(true);
    try {
      await start({
        titleId,
        titleName,
        posterUrl,
        renditionId: entry.rendition.id,
        renditionLabel: entry.rendition.label,
        url: entry.rendition.url,
        mimeType: entry.rendition.mimeType,
        fileName: `${titleName.replace(/[^\w\s.-]+/g, '').trim() || 'title'}-${entry.rendition.height || 'source'}.mp4`,
        bytesTotal: entry.rendition.bytesVerified ? (entry.rendition.bytes ?? null) : null,
      });
      onQueued?.();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Download ${titleName}`}
      description="Options come from the media this deployment is licensed to serve."
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            disabled={activeRenditions.length === 0}
            onClick={() => {
              const first = activeRenditions[0];
              if (first) void startDownload(first);
            }}
          >
            <IconDownload size={15} />
            Start download
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {renditions.length === 0 ? (
          <InlineNotice tone="warning">
            This title has no downloadable file in the connected media manifest. Streaming-only
            sources (HLS/DASH) cannot be saved as a single file by a web page, and downloads of
            protected streams are not something a browser app can do.
          </InlineNotice>
        ) : (
          <>
            {sources.length > 1 ? (
              <div className="space-y-1.5">
                <p className="text-[12.5px] font-medium">Source</p>
                <div className="flex flex-wrap gap-1.5">
                  {sources.map((source) => (
                    <button
                      key={source.id}
                      type="button"
                      onClick={() => setChosen(source.id)}
                      aria-pressed={activeSourceId === source.id}
                      className={cn(
                        'rounded-lg border px-3 py-1.5 text-[12.5px] transition-colors',
                        activeSourceId === source.id
                          ? 'border-accent bg-accent/12 text-fg'
                          : 'border-line text-muted hover:text-fg',
                      )}
                    >
                      {source.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <p className="text-[12.5px] font-medium">Video quality</p>
              <ul className="space-y-1.5" role="radiogroup" aria-label="Video quality">
                {activeRenditions.map(({ source, rendition }) => {
                  const selected = (chosen ?? sources[0]?.id) === source.id;
                  const alreadyQueued = jobs.some(
                    (job) => job.renditionId === rendition.id && job.status === 'downloading',
                  );
                  return (
                    <li key={rendition.id}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setChosen(source.id)}
                        className={cn(
                          'flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors',
                          selected
                            ? 'border-accent/60 bg-accent/8'
                            : 'border-line hover:border-line-strong',
                        )}
                      >
                        <span className="min-w-0">
                          <span className="block text-[13px] font-medium">{rendition.label}</span>
                          <span className="mt-0.5 block text-[11.5px] text-muted">
                            {rendition.bytesVerified
                              ? formatBytes(rendition.bytes ?? null)
                              : 'Size not reported by the server'}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {alreadyQueued ? <Badge>Queued</Badge> : null}
                          {rendition.height ? <Badge>{rendition.height}p</Badge> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="rounded-lg border border-line bg-ground/50 p-3.5">
              <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                <IconFolder size={14} />
                Destination
              </p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                {capabilities.fileSystemAccess
                  ? 'Your browser supports the File System Access API: you will be asked where to save the file, and the download streams straight to disk with real progress, pause and resume.'
                  : capabilities.opfs
                    ? `'This browser cannot write to a folder you choose. The file is saved to private app storage and stays playable offline ${brand.name}.`
                    : 'This browser supports neither folder access nor private app storage, so the file is handed to the normal browser download manager. Progress is not reported back to the page.'}
              </p>
              {capabilities.fileSystemAccess ? (
                <p className="mt-1.5 text-[11.5px] text-faint">
                  Last used folder: {settings.downloads.lastDirectoryName ?? 'not chosen yet'}
                </p>
              ) : null}
            </div>

            {activeRenditions[0]?.source.license ? (
              <p className="flex items-start gap-1.5 text-[11.5px] leading-relaxed text-faint">
                <IconInfo size={13} className="mt-0.5 shrink-0" />
                <span>
                  Licence: {activeRenditions[0].source.license}
                  {activeRenditions[0].source.licenseUrl ? (
                    <>
                      {' '}
                      <a
                        href={activeRenditions[0].source.licenseUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline hover:text-muted"
                      >
                        source
                      </a>
                    </>
                  ) : null}
                </span>
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-3 rounded-lg border border-line px-3.5 py-2.5">
              <span className="text-[12.5px] text-muted">Use this quality next time</span>
              <select
                value={settings.downloads.defaultQuality}
                onChange={(event) =>
                  void update({
                    downloads: {
                      ...settings.downloads,
                      defaultQuality: event.target.value as typeof settings.downloads.defaultQuality,
                    },
                  })
                }
                className="rounded-md border border-line bg-ground px-2 py-1 text-[12.5px] outline-none"
              >
                <option value="best">Best available</option>
                <option value="1080">1080p</option>
                <option value="720">720p</option>
                <option value="480">480p</option>
              </select>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}