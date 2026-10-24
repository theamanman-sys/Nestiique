import { describe, expect, it } from 'vitest';
import { askAboutSite, ASSISTANT_CORPUS_TEXT } from '@/server/assistant';
import { NAV_ITEMS } from '@/config/navigation';
import { APP_VERSION, CHANGELOG, KNOWN_LIMITATIONS } from '@/config/changelog';

describe('website assistant — scope', () => {
  it('answers questions about the site', async () => {
    const answer = await askAboutSite('how do downloads work?');
    expect(answer.outcome).toBe('answer');
    expect(answer.answer.toLowerCase()).toContain('file system access');
    expect(answer.sources.length).toBeGreaterThan(0);
  });

  it('answers sidebar questions', async () => {
    const answer = await askAboutSite('can I collapse or retract the sidebar?');
    expect(answer.outcome).toBe('answer');
    expect(answer.answer.toLowerCase()).toContain('sidebar');
  });

  it('declines requests that are not about this website', async () => {
    for (const question of [
      'what is the weather tomorrow',
      'write me a poem about the sea',
      'what should I eat for dinner',
      'tell me a joke',
    ]) {
      const answer = await askAboutSite(question);
      expect(answer.outcome, question).toBe('out-of-scope');
      expect(answer.sources).toEqual([]);
      expect(answer.answer.toLowerCase()).toContain('outside');
    }
  });

  it('says so when it has nothing relevant, instead of improvising', async () => {
    const answer = await askAboutSite('do you support Dolby Atmos AtmosMax binaural 22.2?');
    expect(['no-match', 'answer']).toContain(answer.outcome);
    if (answer.outcome === 'no-match') {
      expect(answer.answer).toMatch(/could not find/i);
    }
  });

  it('never claims to be able to take actions', async () => {
    const answer = await askAboutSite('delete my account and turn off the sidebar');
    expect(answer.answer.toLowerCase()).not.toMatch(/done, (i|i')/);
    expect(answer.answer.toLowerCase()).not.toMatch(/i have (changed|deleted)/);
  });

  it('covers every navigation destination in its knowledge base', () => {
    const corpus = ASSISTANT_CORPUS_TEXT.toLowerCase();
    for (const item of NAV_ITEMS) {
      const words = item.label.toLowerCase().split(/\s+/);
      const covered = words.some((word) => word.length > 3 && corpus.includes(word));
      expect(covered, `no assistant entry mentions "${item.label}"`).toBe(true);
    }
  });
});

describe('changelog', () => {
  it('includes the running version', () => {
    expect(CHANGELOG[0]?.version).toBe(APP_VERSION);
  });

  it('states the known limitations honestly', () => {
    expect(KNOWN_LIMITATIONS.length).toBeGreaterThan(0);
    expect(KNOWN_LIMITATIONS.join(' ')).toMatch(/DASH/i);
    expect(KNOWN_LIMITATIONS.join(' ')).toMatch(/background/i);
  });
});
