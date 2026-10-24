'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { formatClock } from '@/lib/format';
import type { MediaSource, TitleSummary } from '@/types/catalog';
import type { LibraryTitleSnapshot } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Select, Textarea } from '@/components/ui/controls';
import { DownloadDialog } from '@/components/downloads/download-dialog';
import { useLibrary, toSnapshot } from '@/components/providers/library-provider';
import { useToast } from '@/components/providers/toast-provider';
import {
  IconBookmark,
  IconCheck,
  IconDownload,
  IconFlag,
  IconHeart,
  IconPlay,
  IconShare,
} from '@/components/ui/icon';

/**
 * Title actions.
 *
 * Play opens the real playback route when a media source exists, and the title
 * page itself when it does not — with the reason visible rather than a dead
 * button. Download opens the options dialog built from the media manifest.
 */
export function TitleActions({
  title,
  media,
  progressSeconds,
}: {
  title: TitleSummary;
  media: MediaSource[];
  progressSeconds: number | null;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const { isInWatchlist, isFavorite, isWatched, toggleWatchlist, toggleFavorite, reportPlaybackIssue } =
    useLibrary();
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const saved = isInWatchlist(title.id);
  const favorited = isFavorite(title.id);
  const watched = isWatched(title.id);
  const playable = media.some((source) => Boolean(source.url));
  const downloadable = media.some((source) => source.renditions.length > 0);

  const share = async () => {
    const url = `${window.location.origin}/title/${encodeURIComponent(title.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: title.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      notify('Link copied to your clipboard', 'info');
    } catch {
      notify('Could not share this title', 'error');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <Button
        variant="primary"
        size="lg"
        onClick={() =>
          router.push(playable ? `/watch/${encodeURIComponent(title.id)}` : `#availability`)
        }
        disabled={!playable}
        title={playable ? undefined : 'No licensed stream is connected for this title'}
      >
        <IconPlay size={17} />
        {progressSeconds && progressSeconds > 30 ? 'Resume' : 'Play'}
      </Button>

      <Button
        variant="secondary"
        size="lg"
        onClick={() => void toggleWatchlist(title.id, toSnapshot(title))}
        aria-pressed={saved}
      >
        {saved ? <IconCheck size={17} /> : <IconBookmark size={17} />}
        {saved ? 'In my list' : 'My list'}
      </Button>

      <Button
        variant="secondary"
        size="lg"
        onClick={() => void toggleFavorite(title.id)}
        aria-pressed={favorited}
        aria-label={favorited ? 'Remove from favourites' : 'Add to favourites'}
      >
        <IconHeart size={17} className={cn(favorited && 'fill-accent text-accent')} />
      </Button>

      <Button
        variant="secondary"
        size="lg"
        onClick={() => setDownloadOpen(true)}
        disabled={!downloadable}
        title={downloadable ? undefined : 'No downloadable file is connected for this title'}
      >
        <IconDownload size={17} />
        Download
      </Button>

      <Button variant="ghost" size="lg" onClick={() => void share()}>
        <IconShare size={17} />
        Share
      </Button>

      {progressSeconds && progressSeconds > 0 ? (
        <span className="text-[12.5px] text-muted">
          {watched ? 'Watched' : `${formatClock(progressSeconds)} watched`}
        </span>
      ) : null}

      <button
        type="button"
        onClick={() => setReportOpen(true)}
        className="inline-flex items-center gap-1.5 text-[12.5px] text-faint underline-offset-2 transition-colors hover:text-muted hover:underline"
      >
        <IconFlag size={14} />
        Report a problem
      </button>

      <DownloadDialog
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        titleId={title.id}
        titleName={title.title}
        posterUrl={title.posterUrl}
        media={media}
      />

      <ReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        titleId={title.id}
        titleName={title.title}
        onSubmit={async (detail, message) => {
          await reportPlaybackIssue(title.id, title.title, message ? `${detail}: ${message}` : detail);
          setReportOpen(false);
        }}
      />

      {!playable ? (
        <Link
          href="#availability"
          className="w-full text-[12px] text-muted underline-offset-2 hover:underline"
        >
          Why can’t this play? See availability below.
        </Link>
      ) : null}
    </div>
  );
}

const REASONS = [
  ['buffering', 'Keeps buffering'],
  ['wrong-video', 'Wrong title playing'],
  ['audio', 'No sound or wrong audio'],
  ['subtitles', 'Subtitles are wrong'],
  ['controls', 'Player controls problem'],
  ['other', 'Something else'],
] as const;

function ReportDialog({
  open,
  onClose,
  titleName,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  titleId: string;
  titleName: string;
  onSubmit: (detail: string, message: string) => Promise<void>;
}) {
  const [detail, setDetail] = useState<string>(REASONS[0][0]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Report a problem — ${titleName}`}
      description="The report is stored against your profile and shown in your notifications. Nothing is sent to a third party from this build."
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
              try {
                await onSubmit(detail, message);
                setMessage('');
              } finally {
                setBusy(false);
              }
            }}
          >
            Send report
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label="What went wrong?" htmlFor="report-reason">
          <Select id="report-reason" value={detail} onChange={(event) => setDetail(event.target.value)}>
            {REASONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Anything else? (optional)" htmlFor="report-message">
          <Textarea
            id="report-message"
            value={message}
            maxLength={1000}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="What did you expect to happen?"
          />
        </Field>
      </div>
    </Dialog>
  );
}

export type { LibraryTitleSnapshot };