import 'server-only';

/**
 * Feedback & voting repository.
 *
 * Split out from `repository.ts` because it is the only area that is *shared*
 * between profiles: questions, tallies and comments belong to the deployment,
 * while ballots and likes are scoped to the profile that cast them.
 *
 * Integrity rules enforced here rather than in the routes:
 *
 *  - one ballot per (question, profile). Re-voting moves the vote, it never
 *    adds weight, so a tally cannot be inflated by clicking repeatedly.
 *  - the "leading option" is only reported once at least one vote exists.
 *  - tallies are counted from ballots on read. Nothing is stored pre-aggregated,
 *    so they cannot drift out of sync with the ballots.
 *  - a comment can only reference a question that exists.
 */

import { newId } from '@/server/crypto';
import type {
  FeedbackComment,
  FeedbackReaction,
  VoteOption,
  VoteQuestion,
  VoteQuestionKind,
  VoteResult,
} from '@/types/app';
import { db, mutate } from './store';
import type { FeedbackCommentRecord } from './store-types';

// --- Questions -------------------------------------------------------------

export async function listVoteQuestions(): Promise<VoteQuestion[]> {
  const data = await db();
  return [...data.voteQuestions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createVoteQuestion(input: {
  kind: VoteQuestionKind;
  prompt: string;
  context?: string | null;
  options: Array<{ label: string; detail?: string | null }>;
  autoApply?: boolean;
  closesAt?: string | null;
}): Promise<VoteQuestion> {
  return mutate((data) => {
    const question: VoteQuestion = {
      id: newId(),
      kind: input.kind,
      prompt: input.prompt.trim(),
      context: input.context?.trim() || null,
      autoApply: input.autoApply ?? true,
      options: input.options.map<VoteOption>((option) => ({
        id: newId(),
        label: option.label.trim(),
        detail: option.detail?.trim() || null,
      })),
      createdAt: new Date().toISOString(),
      closesAt: input.closesAt ?? null,
    };
    data.voteQuestions.push(question);
    return question;
  });
}

/** Assemble a question with its tallies and the viewer's own ballot. */
export async function getVoteResult(
  questionId: string,
  profileId: string | null,
): Promise<VoteResult | null> {
  const data = await db();
  const question = data.voteQuestions.find((item) => item.id === questionId);
  if (!question) return null;

  const counts = new Map<string, number>();
  let totalVotes = 0;
  for (const ballot of data.voteBallots) {
    if (ballot.questionId !== questionId) continue;
    // Ignore ballots for options that no longer exist.
    if (!question.options.some((option) => option.id === ballot.optionId)) continue;
    counts.set(ballot.optionId, (counts.get(ballot.optionId) ?? 0) + 1);
    totalVotes += 1;
  }

  const tallies = question.options.map((option) => ({
    optionId: option.id,
    votes: counts.get(option.id) ?? 0,
  }));

  let leadingOptionId: string | null = null;
  let best = 0;
  for (const tally of tallies) {
    if (tally.votes > best) {
      best = tally.votes;
      leadingOptionId = tally.optionId;
    }
  }

  const myVote =
    profileId === null
      ? null
      : (data.voteBallots.find(
          (ballot) => ballot.questionId === questionId && ballot.profileId === profileId,
        )?.optionId ?? null);

  return {
    ...question,
    tallies,
    totalVotes,
    leadingOptionId,
    myVote,
    applied: data.appliedDecisions[questionId] !== undefined,
  };
}

export async function listVoteResults(profileId: string | null): Promise<VoteResult[]> {
  const questions = await listVoteQuestions();
  const results: VoteResult[] = [];
  for (const question of questions) {
    const result = await getVoteResult(question.id, profileId);
    if (result) results.push(result);
  }
  return results;
}

// --- Ballots ---------------------------------------------------------------

export async function castVote(input: {
  questionId: string;
  optionId: string;
  profileId: string;
}): Promise<{ ok: true; result: VoteResult } | { ok: false; error: string; status: number }> {
  const question = (await db()).voteQuestions.find((item) => item.id === input.questionId);
  if (!question) return { ok: false, error: 'That question no longer exists.', status: 404 };
  if (question.closesAt && new Date(question.closesAt).getTime() <= Date.now()) {
    return { ok: false, error: 'Voting on that question has closed.', status: 409 };
  }
  if (!question.options.some((option) => option.id === input.optionId)) {
    return { ok: false, error: 'Pick one of the listed options.', status: 422 };
  }

  await mutate((data) => {
    const existing = data.voteBallots.find(
      (ballot) => ballot.questionId === input.questionId && ballot.profileId === input.profileId,
    );
    if (existing) {
      existing.optionId = input.optionId;
      existing.at = new Date().toISOString();
    } else {
      data.voteBallots.push({
        questionId: input.questionId,
        optionId: input.optionId,
        profileId: input.profileId,
        at: new Date().toISOString(),
      });
    }
  });

  const result = await getVoteResult(input.questionId, input.profileId);
  return { ok: true, result: result! };
}

export async function retractVote(questionId: string, profileId: string): Promise<boolean> {
  return mutate((data) => {
    const before = data.voteBallots.length;
    data.voteBallots = data.voteBallots.filter(
      (ballot) => !(ballot.questionId === questionId && ballot.profileId === profileId),
    );
    return data.voteBallots.length !== before;
  });
}

/**
 * Record the leading option as the decision, once votes exist.
 *
 * Only meaningful for questions flagged `autoApply`; the call is idempotent, so
 * a second press reports "already recorded" instead of overwriting the decision.
 */
export async function applyDecision(questionId: string): Promise<{
  ok: boolean;
  error?: string;
  optionId?: string;
}> {
  const data = await db();
  if (data.appliedDecisions[questionId]) {
    return {
      ok: false,
      error: `Already recorded: ${data.appliedDecisions[questionId]}`,
      optionId: data.appliedDecisions[questionId],
    };
  }
  const result = await getVoteResult(questionId, null);
  if (!result) return { ok: false, error: 'That question no longer exists.' };
  if (!result.leadingOptionId) return { ok: false, error: 'Nobody has voted yet.' };

  const option = result.options.find((item) => item.id === result.leadingOptionId);
  await mutate((store) => {
    store.appliedDecisions[questionId] = result.leadingOptionId!;
  });
  return { ok: true, optionId: option?.label };
}

// --- Reactions -------------------------------------------------------------

export async function reactToQuestion(input: {
  questionId: string;
  profileId: string;
  reaction: FeedbackReaction;
}): Promise<{ agree: number; disagree: number; unsure: number; mine: FeedbackReaction | null }> {
  const exists = (await db()).voteQuestions.some((item) => item.id === input.questionId);
  if (!exists) return { agree: 0, disagree: 0, unsure: 0, mine: null };

  await mutate((data) => {
    const existing = data.feedbackReactions.find(
      (item) => item.questionId === input.questionId && item.profileId === input.profileId,
    );
    if (existing) {
      if (existing.reaction === input.reaction) {
        // Clicking the same reaction twice clears it.
        data.feedbackReactions = data.feedbackReactions.filter(
          (item) => !(item.questionId === input.questionId && item.profileId === input.profileId),
        );
        return;
      }
      existing.reaction = input.reaction;
      existing.at = new Date().toISOString();
    } else {
      data.feedbackReactions.push({
        questionId: input.questionId,
        profileId: input.profileId,
        reaction: input.reaction,
        at: new Date().toISOString(),
      });
    }
  });

  return reactionCounts(input.questionId, input.profileId);
}

export async function reactionCounts(
  questionId: string,
  profileId: string | null,
): Promise<{ agree: number; disagree: number; unsure: number; mine: FeedbackReaction | null }> {
  const data = await db();
  let agree = 0;
  let disagree = 0;
  let unsure = 0;
  let mine: FeedbackReaction | null = null;
  for (const item of data.feedbackReactions) {
    if (item.questionId !== questionId) continue;
    if (item.reaction === 'agree') agree += 1;
    else if (item.reaction === 'disagree') disagree += 1;
    else unsure += 1;
    if (profileId && item.profileId === profileId) mine = item.reaction;
  }
  return { agree, disagree, unsure, mine };
}

// --- Comments --------------------------------------------------------------

export async function listComments(
  questionId: string,
  profileId: string | null,
): Promise<FeedbackComment[]> {
  const data = await db();
  return data.feedbackComments
    .filter((comment) => comment.questionId === questionId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map<FeedbackComment>((comment) => ({
      ...comment,
      likedByViewer: profileId ? comment.likes.includes(profileId) : false,
    }));
}

export async function addComment(input: {
  questionId: string;
  profileId: string;
  authorName: string;
  body: string;
}): Promise<FeedbackComment | null> {
  const exists = (await db()).voteQuestions.some((item) => item.id === input.questionId);
  if (!exists) return null;

  return mutate((data) => {
    const comment: FeedbackCommentRecord = {
      id: newId(),
      questionId: input.questionId,
      profileId: input.profileId,
      authorName: input.authorName.trim().slice(0, 40) || 'Viewer',
      body: input.body.trim(),
      createdAt: new Date().toISOString(),
      likes: [],
      replies: [],
    };
    data.feedbackComments.push(comment);
    return { ...comment, likedByViewer: false };
  });
}

export async function toggleCommentLike(
  questionId: string,
  commentId: string,
  profileId: string,
): Promise<{ likes: number; likedByViewer: boolean } | null> {
  return mutate((data) => {
    const comment = data.feedbackComments.find(
      (item) => item.questionId === questionId && item.id === commentId,
    );
    if (!comment) return null;
    const index = comment.likes.indexOf(profileId);
    if (index >= 0) comment.likes.splice(index, 1);
    else comment.likes.push(profileId);
    return { likes: comment.likes.length, likedByViewer: index < 0 };
  });
}

export async function deleteComment(questionId: string, commentId: string, profileId: string): Promise<boolean> {
  return mutate((data) => {
    const before = data.feedbackComments.length;
    data.feedbackComments = data.feedbackComments.filter(
      (comment) =>
        !(comment.questionId === questionId && comment.id === commentId && comment.profileId === profileId),
    );
    return data.feedbackComments.length !== before;
  });
}

/** Remove a profile's votes, reactions and comments when it is deleted. */
export async function purgeProfile(profileId: string): Promise<void> {
  await mutate((data) => {
    data.voteBallots = data.voteBallots.filter((ballot) => ballot.profileId !== profileId);
    data.feedbackReactions = data.feedbackReactions.filter((item) => item.profileId !== profileId);
    data.feedbackComments = data.feedbackComments.filter((comment) => {
      if (comment.profileId !== profileId) return true;
      // Keep the comment but drop this profile's like so the thread stays.
      comment.likes = comment.likes.filter((id) => id !== profileId);
      return false;
    });
  });
}