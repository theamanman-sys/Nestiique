import { beforeEach, describe, expect, it } from 'vitest';
import {
  addComment,
  applyDecision,
  castVote,
  createVoteQuestion,
  getVoteResult,
  listComments,
  reactionCounts,
  reactToQuestion,
  retractVote,
  toggleCommentLike,
} from '@/server/db/feedback';
import { __resetStoreForTests, db } from '@/server/db/store';
import { isSiteTrigger, brand } from '@/config/brand';
import { askAboutSite } from '@/server/assistant';

const ALICE = 'profile-alice';
const BOB = 'profile-bob';
const CAROL = 'profile-carol';

async function makeQuestion() {
  return createVoteQuestion({
    kind: 'design',
    prompt: 'Which shade of red?',
    options: [{ label: 'Crimson' }, { label: 'Ember' }],
  });
}

beforeEach(async () => {
  __resetStoreForTests();
  await db();
});

describe('voting integrity', () => {
  it('records a ballot and counts it once', async () => {
    const question = await makeQuestion();
    const first = question.options[0]!.id;
    const second = question.options[1]!.id;

    await castVote({ questionId: question.id, optionId: first, profileId: ALICE });
    const afterFirst = await getVoteResult(question.id, ALICE);
    expect(afterFirst?.totalVotes).toBe(1);
    expect(afterFirst?.myVote).toBe(first);

    // Voting again moves the vote rather than adding weight.
    await castVote({ questionId: question.id, optionId: second, profileId: ALICE });
    const afterSecond = await getVoteResult(question.id, ALICE);
    expect(afterSecond?.totalVotes).toBe(1);
    expect(afterSecond?.myVote).toBe(second);
    expect(afterSecond?.tallies.find((t) => t.optionId === first)?.votes).toBe(0);
    expect(afterSecond?.tallies.find((t) => t.optionId === second)?.votes).toBe(1);
  });

  it('counts distinct profiles separately', async () => {
    const question = await makeQuestion();
    const option = question.options[0]!.id;
    for (const profileId of [ALICE, BOB, CAROL]) {
      await castVote({ questionId: question.id, optionId: option, profileId });
    }
    const result = await getVoteResult(question.id, null);
    expect(result?.totalVotes).toBe(3);
    expect(result?.leadingOptionId).toBe(option);
  });

  it('reports no leading option before anyone votes', async () => {
    const question = await makeQuestion();
    const result = await getVoteResult(question.id, null);
    expect(result?.totalVotes).toBe(0);
    expect(result?.leadingOptionId).toBeNull();
  });

  it('rejects a vote for an option that is not on the ballot', async () => {
    const question = await makeQuestion();
    const outcome = await castVote({
      questionId: question.id,
      optionId: 'made-up',
      profileId: ALICE,
    });
    expect(outcome.ok).toBe(false);
    const result = await getVoteResult(question.id, null);
    expect(result?.totalVotes).toBe(0);
  });

  it('rejects a vote on a question that does not exist', async () => {
    const outcome = await castVote({ questionId: 'nope', optionId: 'nope', profileId: ALICE });
    expect(outcome.ok).toBe(false);
    expect(outcome).toMatchObject({ status: 404 });
  });

  it('lets a voter take their ballot back', async () => {
    const question = await makeQuestion();
    await castVote({ questionId: question.id, optionId: question.options[0]!.id, profileId: ALICE });
    expect(await retractVote(question.id, ALICE)).toBe(true);
    const result = await getVoteResult(question.id, ALICE);
    expect(result?.totalVotes).toBe(0);
    expect(result?.myVote).toBeNull();
    // A second retraction has nothing to remove.
    expect(await retractVote(question.id, ALICE)).toBe(false);
  });

  it('records the leading option as a decision exactly once', async () => {
    const question = await makeQuestion();
    expect((await applyDecision(question.id)).ok).toBe(false); // nobody voted yet

    await castVote({ questionId: question.id, optionId: question.options[1]!.id, profileId: ALICE });
    await castVote({ questionId: question.id, optionId: question.options[1]!.id, profileId: BOB });

    const first = await applyDecision(question.id);
    expect(first.ok).toBe(true);
    expect(first.optionId).toBe('Ember');

    // Idempotent: a second press does not overwrite the recorded decision.
    const second = await applyDecision(question.id);
    expect(second.ok).toBe(false);
    expect((await getVoteResult(question.id, null))?.applied).toBe(true);
  });
});

describe('feedback reactions', () => {
  it('counts each stance and clears a repeated click', async () => {
    const question = await makeQuestion();
    await reactToQuestion({ questionId: question.id, profileId: ALICE, reaction: 'agree' });
    await reactToQuestion({ questionId: question.id, profileId: BOB, reaction: 'unsure' });

    let counts = await reactionCounts(question.id, ALICE);
    expect(counts.agree).toBe(1);
    expect(counts.unsure).toBe(1);
    expect(counts.mine).toBe('agree');

    // Clicking the same stance twice takes it back.
    await reactToQuestion({ questionId: question.id, profileId: ALICE, reaction: 'agree' });
    counts = await reactionCounts(question.id, ALICE);
    expect(counts.agree).toBe(0);
    expect(counts.mine).toBeNull();
  });

  it('swaps a stance rather than adding one', async () => {
    const question = await makeQuestion();
    await reactToQuestion({ questionId: question.id, profileId: ALICE, reaction: 'agree' });
    await reactToQuestion({ questionId: question.id, profileId: ALICE, reaction: 'disagree' });
    const counts = await reactionCounts(question.id, ALICE);
    expect(counts).toMatchObject({ agree: 0, disagree: 1, mine: 'disagree' });
  });
});

describe('feedback comments', () => {
  it('adds a comment and marks the author as not having liked it', async () => {
    const question = await makeQuestion();
    const comment = await addComment({
      questionId: question.id,
      profileId: ALICE,
      authorName: 'Alex',
      body: 'Crimson is the one.',
    });
    expect(comment?.body).toBe('Crimson is the one.');

    const listed = await listComments(question.id, ALICE);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.likedByViewer).toBe(false);
  });

  it('refuses a comment on a question that does not exist', async () => {
    const comment = await addComment({
      questionId: 'nope',
      profileId: ALICE,
      authorName: 'Alex',
      body: 'hello',
    });
    expect(comment).toBeNull();
  });

  it('likes and unlikes a comment', async () => {
    const question = await makeQuestion();
    const comment = await addComment({
      questionId: question.id,
      profileId: ALICE,
      authorName: 'Alex',
      body: 'Readable at small sizes.',
    });

    const liked = await toggleCommentLike(question.id, comment!.id, BOB);
    expect(liked).toEqual({ likes: 1, likedByViewer: true });
    expect((await listComments(question.id, BOB))[0]?.likedByViewer).toBe(true);

    const unliked = await toggleCommentLike(question.id, comment!.id, BOB);
    expect(unliked).toEqual({ likes: 0, likedByViewer: false });
  });
});

describe('the site trigger', () => {
  it('matches the site address regardless of case or a scheme prefix', () => {
    expect(isSiteTrigger(brand.trigger)).toBe(true);
    expect(isSiteTrigger('CINEXA.STREAM')).toBe(true);
    expect(isSiteTrigger('  cinexa.stream  ')).toBe(true);
    expect(isSiteTrigger('https://cinexa.stream')).toBe(true);
    expect(isSiteTrigger('cinexa.stream/')).toBe(true);
  });

  it('does not match ordinary search terms', () => {
    for (const term of ['cinema', 'cinexa stream', 'cinexa:stream', 'cinexa.stream.net', '']) {
      expect(isSiteTrigger(term), term).toBe(false);
    }
  });

  it('tells the assistant to open the site', async () => {
    const answer = await askAboutSite('CINEXA.STREAM');
    expect(answer.outcome).toBe('answer');
    expect(answer.openSite).toBe(true);
  });
});

describe('the assistant explains the four crack panels', () => {
  it('documents voting', async () => {
    const answer = await askAboutSite('how do I vote and comment on feedback?');
    expect(answer.outcome).toBe('answer');
    expect(answer.answer.toLowerCase()).toMatch(/vote/);
  });

  it('documents autoplay and the muted prompt', async () => {
    const answer = await askAboutSite('why is it playing muted?');
    expect(answer.outcome).toBe('answer');
    expect(answer.answer.toLowerCase()).toMatch(/muted/);
  });

  it('documents the trigger honestly, including that it cannot hear you', async () => {
    const answer = await askAboutSite('what happens when I say cinexa.stream');
    expect(answer.answer.toLowerCase()).toMatch(/microphone|cannot hear/);
  });
});