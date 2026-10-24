'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatRelativeTime } from '@/lib/format';
import { newIdempotencyKey } from '@/lib/idempotency-key';
import { Button } from '@/components/ui/button';
import { Badge, InlineNotice, Skeleton } from '@/components/ui/states';
import {
  IconCheck,
  IconHeart,
  IconRefresh,
  IconSend,
  IconSpinner,
  IconThumbDown,
  IconThumbUp,
} from '@/components/ui/icon';
import type { FeedbackComment, FeedbackReaction, VoteResult } from '@/types/app';

interface ReactionCounts {
  agree: number;
  disagree: number;
  unsure: number;
  mine: FeedbackReaction | null;
}

const KIND_LABEL: Record<VoteResult['kind'], string> = {
  feature: 'Feature',
  content: 'Content',
  design: 'Design',
  settings: 'Setting',
};

/**
 * The fourth crack-menu panel: settle a question.
 *
 * Voting, agreeing and commenting are deliberately three separate controls,
 * because they answer three different questions:
 *
 *  - the vote says **which** option should happen;
 *  - agree/disagree/unsure says whether you think the question is even worth
 *    asking, which is real information and is not the same as a vote;
 *  - comments say **why**.
 *
 * Tallies are shown as real counts and real percentages. A question with no
 * votes says so instead of showing a fake 0%.
 */
export function VotePanel() {
  const [questions, setQuestions] = useState<VoteResult[]>([]);
  const [reactions, setReactions] = useState<Record<string, ReactionCounts>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/feedback', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Could not load the questions (${response.status}).`);
      const body = (await response.json()) as {
        questions: VoteResult[];
        reactions: Record<string, ReactionCounts>;
      };
      setQuestions(body.questions);
      setReactions(body.reactions);
      setOpenId((current) => current ?? body.questions[0]?.id ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load the questions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && questions.length === 0) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    );
  }

  if (error && questions.length === 0) {
    return (
      <div className="p-4">
        <InlineNotice tone="warning">{error}</InlineNotice>
        <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold">Your call</p>
        <button
          type="button"
          onClick={() => void load()}
          aria-label="Refresh questions"
          className="text-faint transition-colors hover:text-fg"
        >
          {loading ? <IconSpinner size={14} /> : <IconRefresh size={14} />}
        </button>
      </div>
      <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
        These are real open decisions, not a poll to flatter anyone. What wins gets built, and
        the result shows up in Updates.
      </p>

      {questions.length === 0 ? (
        <InlineNotice tone="neutral">
          No open questions right now. Signed-in viewers can add one from the Feedback page.
        </InlineNotice>
      ) : null}

      <ul className="space-y-2">
        {questions.map((question) => (
          <li key={question.id}>
            <QuestionCard
              question={question}
              reaction={reactions[question.id] ?? { agree: 0, disagree: 0, unsure: 0, mine: null }}
              expanded={openId === question.id}
              onToggle={() => setOpenId(openId === question.id ? null : question.id)}
              onChanged={load}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuestionCard({
  question,
  reaction,
  expanded,
  onToggle,
  onChanged,
}: {
  question: VoteResult;
  reaction: ReactionCounts;
  expanded: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const total = question.totalVotes;

  /**
   * One key per intent (question + option), kept until the intent succeeds.
   *
   * A double-click therefore sends the same key twice and the server applies
   * the ballot once; a failed request keeps its key, so retrying it is still
   * one intent rather than two.
   */
  const intentKeys = useRef(new Map<string, string>());

  const vote = async (optionId: string) => {
    setBusy(true);
    setLocalError(null);
    const intent = `${question.id}:${optionId}`;
    const existing = intentKeys.current.get(intent);
    const key = existing ?? newIdempotencyKey();
    intentKeys.current.set(intent, key);
    try {
      const response = await fetch('/api/feedback/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({ questionId: question.id, optionId }),
      });
      const body = (await response.json()) as { error?: string; applied?: string | null };
      if (!response.ok) {
        setLocalError(body.error ?? 'That vote did not register.');
        return;
      }
      intentKeys.current.delete(intent);
      if (body.applied) setApplied(body.applied);
      await onChanged();
    } catch {
      setLocalError('Network error while voting.');
    } finally {
      setBusy(false);
    }
  };

  const clearVote = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await fetch('/api/feedback/vote', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: question.id, optionId: question.myVote }),
      });
      await onChanged();
    } catch {
      setLocalError('Network error while clearing your vote.');
    } finally {
      setBusy(false);
    }
  };

  const react = async (value: FeedbackReaction) => {
    setBusy(true);
    setLocalError(null);
    try {
      const response = await fetch('/api/feedback/react', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: question.id, reaction: value }),
      });
      if (response.ok) await onChanged();
    } catch {
      setLocalError('Network error while reacting.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-line bg-ground/40">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-start gap-2 px-3 py-2.5 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge>{KIND_LABEL[question.kind]}</Badge>
            {applied ? <Badge tone="accent">{applied} is being built</Badge> : null}
            {!applied && question.applied ? <Badge tone="positive">Decision recorded</Badge> : null}
          </span>
          <span className="mt-1 block text-[12.5px] font-medium leading-snug">{question.prompt}</span>
          <span className="mt-0.5 block text-[11.5px] text-faint">
            {total === 0
              ? 'No votes yet'
              : `${total} vote${total === 1 ? '' : 's'}${question.myVote ? ' · you have voted' : ''}`}
          </span>
        </span>
        <span aria-hidden="true" className="mt-1 shrink-0 text-faint">
          {expanded ? '▲' : '▼'}
        </span>
      </button>

      {expanded ? (
        <div className="border-t border-line px-3 pb-3 pt-2.5">
          {question.context ? (
            <p className="mb-2.5 text-[11.5px] leading-relaxed text-muted">{question.context}</p>
          ) : null}

          <ul className="space-y-1.5">
            {question.options.map((option) => {
              const tally = question.tallies.find((item) => item.optionId === option.id)?.votes ?? 0;
              const share = total === 0 ? 0 : Math.round((tally / total) * 100);
              const mine = question.myVote === option.id;
              const leading = question.leadingOptionId === option.id && total > 0;

              return (
                <li key={option.id}>
                  <button
                    type="button"
                    onClick={() => void vote(option.id)}
                    disabled={busy}
                    aria-pressed={mine}
                    className={cn(
                      'relative w-full overflow-hidden rounded-md border px-2.5 py-2 text-left transition-colors',
                      'disabled:cursor-wait',
                      mine
                        ? 'border-accent/60 bg-accent/10'
                        : 'border-line hover:border-line-strong hover:bg-white/4',
                    )}
                  >
                    {/* Real share, so the bar always agrees with the numbers. */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 bg-white/6"
                      style={{ width: `${share}%` }}
                    />
                    <span className="relative flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block text-[12.5px] font-medium leading-snug">
                          {option.label}
                        </span>
                        {option.detail ? (
                          <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                            {option.detail}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[12px] font-semibold tabular-nums">
                          {total === 0 ? '—' : `${share}%`}
                        </span>
                        <span className="block text-[10px] text-faint tabular-nums">
                          {tally} vote{tally === 1 ? '' : 's'}
                        </span>
                      </span>
                    </span>
                    {leading ? (
                      <span className="relative mt-1 inline-flex items-center gap-1 text-[10px] text-accent">
                        <IconCheck size={10} />
                        leading
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>

          {localError ? <p className="mt-2 text-[11.5px] text-danger">{localError}</p> : null}

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-faint">Is this worth asking?</span>
            {(
              [
                ['agree', 'Agree', IconThumbUp],
                ['unsure', 'Unsure', IconCheck],
                ['disagree', 'Disagree', IconThumbDown],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                onClick={() => void react(value)}
                disabled={busy}
                aria-pressed={reaction.mine === value}
                className={cn(
                  'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors',
                  reaction.mine === value
                    ? 'border-accent/60 bg-accent/12 text-fg'
                    : 'border-line text-muted hover:border-line-strong hover:text-fg',
                )}
              >
                <Icon size={11} />
                {label}
              </button>
            ))}
            {reaction.mine ? (
              <button
                type="button"
                onClick={() => void react(reaction.mine!)}
                className="text-[11px] text-faint underline-offset-2 hover:underline"
              >
                clear
              </button>
            ) : null}
          </div>

          {question.myVote ? (
            <button
              type="button"
              onClick={() => void clearVote()}
              disabled={busy}
              className="mt-2 text-[11px] text-faint underline-offset-2 hover:text-muted hover:underline disabled:opacity-50"
            >
              Take my vote back
            </button>
          ) : null}

          <Comments questionId={question.id} />
        </div>
      ) : null}
    </div>
  );
}

function Comments({ questionId }: { questionId: string }) {
  const [comments, setComments] = useState<FeedbackComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/feedback/comments?questionId=${encodeURIComponent(questionId)}`, {
        cache: 'no-store',
      });
      if (response.ok) {
        const body_ = (await response.json()) as { comments: FeedbackComment[] };
        setComments(body_.comments);
      }
    } finally {
      setLoading(false);
    }
  }, [questionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    const trimmed = body.trim();
    if (trimmed.length < 2) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/feedback/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, body: trimmed }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? 'Could not post that.');
        return;
      }
      setBody('');
      await load();
    } catch {
      setError('Network error while posting.');
    } finally {
      setBusy(false);
    }
  };

  const like = async (commentId: string) => {
    setComments((current) =>
      current.map((comment) =>
        comment.id === commentId
          ? {
              ...comment,
              likedByViewer: !comment.likedByViewer,
              likes: comment.likedByViewer
                ? comment.likes.slice(0, -1)
                : [...comment.likes, 'me'],
            }
          : comment,
      ),
    );
    await fetch('/api/feedback/comments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId, commentId }),
    }).catch(() => undefined);
  };

  const remove = async (commentId: string) => {
    const previous = comments;
    setComments((current) => current.filter((comment) => comment.id !== commentId));
    const response = await fetch('/api/feedback/comments', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId, commentId }),
    }).catch(() => null);
    if (response && !response.ok) setComments(previous);
  };

  return (
    <section className="mt-3 border-t border-line pt-2.5">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
        Say why
      </p>

      {loading ? (
        <Skeleton className="h-10 w-full rounded-md" />
      ) : comments.length === 0 ? (
        <p className="mb-2 text-[11.5px] text-faint">
          No comments yet. Whoever explains the reasoning first is doing the most useful work here.
        </p>
      ) : (
        <ul className="mb-2.5 space-y-2">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-md border border-line/70 px-2.5 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[11.5px] font-medium">{comment.authorName}</span>
                <span className="shrink-0 text-[10px] text-faint">
                  {formatRelativeTime(comment.createdAt)}
                </span>
              </div>
              <p className="mt-0.5 whitespace-pre-wrap text-[12px] leading-relaxed text-muted">
                {comment.body}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void like(comment.id)}
                  aria-pressed={comment.likedByViewer}
                  className={cn(
                    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors',
                    comment.likedByViewer
                      ? 'border-danger/50 bg-danger/12 text-danger'
                      : 'border-line text-faint hover:text-muted',
                  )}
                >
                  <IconHeart size={10} />
                  {comment.likes.length}
                </button>
                <button
                  type="button"
                  onClick={() => void remove(comment.id)}
                  className="text-[10px] text-faint underline-offset-2 hover:text-muted hover:underline"
                >
                  delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-1.5">
        <input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              void submit();
            }
          }}
          maxLength={1000}
          placeholder="Add your reasoning…"
          aria-label="Write a comment"
          className="min-w-0 flex-1 rounded-md border border-line bg-ground/70 px-2.5 py-1.5 text-[12px] outline-none placeholder:text-faint focus:border-accent/60"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={busy}
          disabled={body.trim().length < 2}
          onClick={() => void submit()}
          aria-label="Post comment"
        >
          <IconSend size={13} />
        </Button>
      </div>
      {error ? <p className="mt-1 text-[11px] text-danger">{error}</p> : null}
    </section>
  );
}