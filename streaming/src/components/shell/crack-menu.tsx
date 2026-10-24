'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import { formatRelativeTime, formatUptime } from '@/lib/format';
import { brand } from '@/config/brand';
import { Popover } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Badge, InlineNotice, Skeleton } from '@/components/ui/states';
import { VotePanel } from '@/components/feedback/vote-panel';
import {
  IconAlert,
  IconAsk,
  IconCheck,
  IconExternal,
  IconRefresh,
  IconSparkle,
  IconSpinner,
} from '@/components/ui/icon';

type Panel = 'problems' | 'updates' | 'vote' | 'ask';

interface Diagnostic {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'error' | 'unknown';
  detail: string;
  fix?: string;
}

interface ServerSummary {
  uptimeSeconds: number;
  requests: number;
  refused: number;
  upstreamErrors: number;
  mediaRequests: number;
  topRoutes: Array<{ route: string; count: number }>;
}

interface StatusReport {
  version: string;
  checkedAt: string;
  overall: 'healthy' | 'degraded' | 'broken';
  diagnostics: Diagnostic[];
  reports: Array<{ id: string; title: string; detail: string; at: string }>;
  server: ServerSummary;
}

interface UpdateReport {
  currentVersion: string;
  checkedAt: string;
  source: 'remote' | 'local';
  updateAvailable: boolean;
  latestKnownVersion: string;
  releaseUrl: string | null;
  error: string | null;
  changelog: Array<{ version: string; date: string; summary: string; changes: string[] }>;
  knownLimitations: string[];
}

interface AssistantResponse {
  question: string;
  answer: string;
  outcome: 'answer' | 'out-of-scope' | 'no-match';
  sources: Array<{ id: string; title: string; category: string }>;
  modelAssisted: boolean;
  openSite?: boolean;
  scope: string;
}

const PANELS: Array<{ id: Panel; label: string }> = [
  { id: 'problems', label: 'Problems' },
  { id: 'updates', label: 'Updates' },
  { id: 'vote', label: 'Vote' },
  { id: 'ask', label: 'Ask' },
];

const STATUS_STYLE: Record<Diagnostic['status'], string> = {
  ok: 'bg-positive',
  warning: 'bg-warning',
  error: 'bg-danger',
  unknown: 'bg-faint',
};

const SUGGESTIONS = [
  'How do downloads work?',
  'What does Trending Now use?',
  'Where are my subtitles?',
  'Why will this title not play?',
  'What is the Build Assistant?',
];

/**
 * The crack menu.
 *
 * Three panels behind one header button: live diagnostics, the update channel,
 * and an assistant scoped to this website.
 */
export function CrackMenu() {
  const [panel, setPanel] = useState<Panel>('problems');
  const [status, setStatus] = useState<StatusReport | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [updates, setUpdates] = useState<UpdateReport | null>(null);
  const [updatesError, setUpdatesError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loadedOnce = useRef(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setStatusError(null);
    try {
      const response = await fetch('/api/status', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Status check failed (${response.status})`);
      setStatus((await response.json()) as StatusReport);
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Could not run the checks.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUpdates = useCallback(async () => {
    setLoading(true);
    setUpdatesError(null);
    try {
      const response = await fetch('/api/updates');
      if (!response.ok) throw new Error(`Update check failed (${response.status})`);
      setUpdates((await response.json()) as UpdateReport);
    } catch (error) {
      setUpdatesError(error instanceof Error ? error.message : 'Could not check for updates.');
    } finally {
      setLoading(false);
    }
  }, []);

  const openPanel = (next: Panel) => {
    setPanel(next);
    if (next === 'problems' && !loadedOnce.current) {
      loadedOnce.current = true;
      void loadStatus();
    }
    if (next === 'updates' && !updates) void loadUpdates();
  };

  return (
    <Popover
      label="Diagnostics, updates and help"
      width={420}
      trigger={({ toggle, open, ref }) => (
        <button
          ref={ref}
          type="button"
          onClick={() => {
            toggle();
            if (!open) openPanel(panel);
          }}
          aria-expanded={open}
          aria-label="Crack menu: problems, updates and site assistant"
          title="Crack menu"
          className={cn(
            'relative flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors',
            'hover:bg-white/8 hover:text-fg',
            open && 'bg-white/10 text-fg',
          )}
        >
          <IconSparkle size={19} />
          {status && status.overall !== 'healthy' && !open ? (
            <span
              aria-hidden="true"
              className={cn(
                'absolute right-1.5 top-1.5 h-2 w-2 rounded-full',
                status.overall === 'broken' ? 'bg-danger' : 'bg-warning',
              )}
            />
          ) : null}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center gap-1 border-b border-line p-1.5">
            {PANELS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openPanel(item.id)}
                aria-current={panel === item.id ? 'page' : undefined}
                className={cn(
                  'flex-1 rounded-lg px-3 py-2 text-[12.5px] font-medium transition-colors',
                  panel === item.id
                    ? 'bg-white/10 text-fg'
                    : 'text-muted hover:bg-white/6 hover:text-fg',
                )}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                // Only two panels fetch from the server on demand; the Vote and
                // Ask panels manage their own refresh.
                if (panel === 'updates') void loadUpdates();
                else if (panel === 'problems') void loadStatus();
              }}
              disabled={panel === 'vote' || panel === 'ask'}
              aria-label="Re-check"
              title={panel === 'vote' || panel === 'ask' ? 'Not applicable here' : 'Re-check'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-faint transition-colors hover:bg-white/8 hover:text-fg disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
            >
              {loading ? <IconSpinner size={15} /> : <IconRefresh size={15} />}
            </button>
          </div>

          <div className="max-h-[26rem] overflow-y-auto">
            {panel === 'problems' ? (
              <ProblemsPanel status={status} error={statusError} onRetry={loadStatus} onClose={close} />
            ) : null}
            {panel === 'updates' ? (
              <UpdatesPanel updates={updates} error={updatesError} onRetry={loadUpdates} />
            ) : null}
            {panel === 'vote' ? <VotePanel /> : null}
            {panel === 'ask' ? <AskPanel /> : null}
          </div>
        </div>
      )}
    </Popover>
  );
}

function ProblemsPanel({
  status,
  error,
  onRetry,
  onClose,
}: {
  status: StatusReport | null;
  error: string | null;
  onRetry: () => void;
  onClose: () => void;
}) {
  if (error) {
    return (
      <div className="p-4">
        <InlineNotice tone="warning">{error}</InlineNotice>
        <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-4 w-40" />
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  const tone = {
    healthy: 'positive',
    degraded: 'warning',
    broken: 'danger',
  } as const;

  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold">Diagnostics</p>
        <Badge tone={tone[status.overall]}>
          {status.overall === 'healthy'
            ? 'All checks passed'
            : status.overall === 'degraded'
              ? 'Running with warnings'
              : 'Something is broken'}
        </Badge>
      </div>

      <ul className="space-y-2">
        {status.diagnostics.map((item) => (
          <li key={item.id} className="flex gap-2.5">
            <span
              aria-hidden="true"
              className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', STATUS_STYLE[item.status])}
            />
            <span className="min-w-0">
              <span className="block text-[12.5px] font-medium">{item.label}</span>
              <span className="block text-[12px] leading-snug text-muted">{item.detail}</span>
              {item.fix ? (
                <span className="mt-1 block text-[11.5px] leading-snug text-accent">{item.fix}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>

      {status.server ? (
        <section className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">
            This server
          </p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
            <dt className="text-muted">Uptime</dt>
            <dd className="text-right font-medium">{formatUptime(status.server.uptimeSeconds)}</dd>
            <dt className="text-muted">Requests</dt>
            <dd className="text-right font-medium">{status.server.requests}</dd>
            <dt className="text-muted">Media served</dt>
            <dd className="text-right font-medium">{status.server.mediaRequests}</dd>
            <dt className="text-muted">Refused</dt>
            <dd className="text-right font-medium">{status.server.refused}</dd>
            <dt className="text-muted">Upstream errors</dt>
            <dd className="text-right font-medium">{status.server.upstreamErrors}</dd>
          </dl>
          {status.server.topRoutes.length > 0 ? (
            <p className="mt-2 text-[11.5px] leading-snug text-faint">
              Busiest: {status.server.topRoutes.map((item) => `${item.route} (${item.count})`).join(' · ')}
            </p>
          ) : null}
        </section>
      ) : null}

      {status.reports.length > 0 ? (
        <section className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">
            Problems you reported
          </p>
          <ul className="space-y-1.5">
            {status.reports.map((report) => (
              <li key={report.id} className="text-[12px] leading-snug">
                <span className="font-medium">{report.title}</span>
                <span className="block text-muted">{report.detail}</span>
                <span className="text-[11px] text-faint">{formatRelativeTime(report.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-4 flex gap-2 border-t border-line pt-3">
        <Button variant="secondary" size="sm" className="flex-1" onClick={onRetry}>
          <IconRefresh size={14} />
          Re-run checks
        </Button>
        <Button variant="ghost" size="sm" className="flex-1" onClick={onClose}>
          Close
        </Button>
      </div>
      <p className="mt-2 text-center text-[10.5px] text-faint">
        v{status.version} · checked {formatRelativeTime(status.checkedAt)}
      </p>
    </div>
  );
}

function UpdatesPanel({
  updates,
  error,
  onRetry,
}: {
  updates: UpdateReport | null;
  error: string | null;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <div className="p-4">
        <InlineNotice tone="warning">{error}</InlineNotice>
        <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  if (!updates) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold">What is happening</p>
        {updates.updateAvailable ? (
          <Badge tone="accent">Update available</Badge>
        ) : (
          <Badge tone="positive">Up to date</Badge>
        )}
      </div>

      <p className="text-[12px] leading-relaxed text-muted">
        This build is <span className="font-semibold text-fg">v{updates.currentVersion}</span>
        {updates.source === 'remote' ? (
          <>
            {' '}· the update feed reports v{updates.latestKnownVersion}
          </>
        ) : (
          <> · no update channel is configured for this deployment</>
        )}
        .
      </p>

      {updates.updateAvailable && updates.releaseUrl ? (
        <a
          href={updates.releaseUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-accent hover:underline"
        >
          <IconExternal size={14} />
          Release notes
        </a>
      ) : null}

      {updates.changelog.map((release) => (
        <section key={release.version} className="mt-4 border-t border-line pt-3">
          <p className="text-[12.5px] font-semibold">
            v{release.version}
            <span className="ml-2 text-[11.5px] font-normal text-faint">{release.date}</span>
          </p>
          <p className="mt-1 text-[12px] text-muted">{release.summary}</p>
          <ul className="mt-2 space-y-1">
            {release.changes.map((change) => (
              <li key={change} className="flex gap-2 text-[12px] leading-snug text-muted">
                <IconCheck size={12} className="mt-1 shrink-0 text-faint" />
                <span>{change}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="mt-4 border-t border-line pt-3">
        <p className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-faint">
          Known limitations
        </p>
        <ul className="space-y-1">
          {updates.knownLimitations.map((item) => (
            <li key={item} className="flex gap-2 text-[12px] leading-snug text-muted">
              <IconAlert size={12} className="mt-1 shrink-0 text-warning" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={onRetry}>
        <IconRefresh size={14} />
        Check again
      </Button>
    </div>
  );
}

function AskPanel() {
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState<AssistantResponse[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const ask = useCallback(
    async (value: string) => {
      const trimmed = value.trim();
      if (trimmed.length < 2) return;
      setBusy(true);
      setError(null);
      try {
        const response = await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question: trimmed }),
        });
        const body = (await response.json()) as AssistantResponse & { error?: string };
        if (!response.ok) {
          setError(body.error ?? 'The assistant could not answer right now.');
          return;
        }
        setAnswers((current) => [body, ...current].slice(0, 6));
        setQuestion('');
        // Saying or typing the site's address opens it.
        if (body.openSite) router.push('/home');
      } catch {
        setError('The assistant could not be reached.');
      } finally {
        setBusy(false);
      }
    },
    [router],
  );

  useEffect(() => {
    if (answers.length > 0) {
      // Focus the input so the conversation can continue without a click.
      document.getElementById('crack-ask-input')?.focus();
    }
  }, [answers.length]);

  return (
    <div className="p-4">
      <p className="mb-2 text-[13px] font-semibold">Ask about this site</p>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        Scoped to {brand.name} only — playback, downloads, profiles, settings, library and known
        problems. It cannot change anything, and it will decline anything unrelated.
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void ask(question);
        }}
        className="flex gap-2"
      >
        <input
          id="crack-ask-input"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={500}
          placeholder="How do downloads work?"
          aria-label="Ask a question about this website"
          className="min-w-0 flex-1 rounded-lg border border-line bg-ground/70 px-3 py-2 text-[13px] outline-none placeholder:text-faint focus:border-accent/60"
        />
        <Button type="submit" variant="primary" size="sm" loading={busy} disabled={question.trim().length < 2}>
          Ask
        </Button>
      </form>

      {answers.length === 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void ask(suggestion)}
              className="rounded-lg border border-line px-2.5 py-1.5 text-[11.5px] text-muted transition-colors hover:border-line-strong hover:text-fg"
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <p className="mt-3 text-[12px] text-danger">{error}</p> : null}

      {answers.length > 0 ? (
        <ul className="mt-4 space-y-3 border-t border-line pt-3">
          {answers.map((answer, index) => (
            <li key={`${answer.question}-${index}`}>
              <p className="flex items-center gap-1.5 text-[12.5px] font-medium">
                <IconAsk size={14} className="shrink-0 text-accent" />
                {answer.question}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-[12px] leading-relaxed text-muted">
                {answer.answer}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {answer.outcome === 'out-of-scope' ? <Badge>Out of scope</Badge> : null}
                {answer.outcome === 'no-match' ? <Badge>No match</Badge> : null}
                {answer.sources.map((source) => (
                  <span
                    key={source.id}
                    className="rounded border border-line px-1.5 py-0.5 text-[10px] text-faint"
                  >
                    {source.category}
                  </span>
                ))}
                {answer.modelAssisted ? <Badge tone="accent">Model worded</Badge> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
