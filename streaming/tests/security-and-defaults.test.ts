import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashSecret, newId, newToken, sha256, verifySecret } from '@/server/crypto';
import { rateLimit } from '@/server/http';
import { defaultSettings, defaultAppearance, defaultPlayback } from '@/lib/settings-defaults';
import { defaultInstructions } from '@/lib/instructions-defaults';

describe('secret hashing', () => {
  it('verifies the right password', () => {
    const stored = hashSecret('correct horse battery staple');
    expect(verifySecret('correct horse battery staple', stored)).toBe(true);
  });

  it('rejects the wrong password', () => {
    const stored = hashSecret('correct horse battery staple');
    expect(verifySecret('wrong', stored)).toBe(false);
  });

  it('never stores the plaintext', () => {
    const stored = hashSecret('plaintext-secret');
    expect(stored).not.toContain('plaintext-secret');
    expect(stored.startsWith('scrypt$')).toBe(true);
  });

  it('salts, so the same password hashes differently each time', () => {
    expect(hashSecret('same')).not.toBe(hashSecret('same'));
  });

  it('returns false for missing or malformed stored hashes', () => {
    expect(verifySecret('x', null)).toBe(false);
    expect(verifySecret('x', 'garbage')).toBe(false);
    expect(verifySecret('x', 'scrypt$1$2$3')).toBe(false);
  });
});

describe('session tokens', () => {
  it('are url-safe and unique', () => {
    const a = newToken();
    const b = newToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('hash deterministically for storage', () => {
    expect(sha256('abc')).toBe(sha256('abc'));
    expect(sha256('abc')).not.toBe(sha256('abd'));
  });

  it('generate distinct ids', () => {
    expect(newId()).not.toBe(newId());
  });
});

describe('rateLimit', () => {
  const buckets = globalThis as unknown as { __cinexaRate?: Map<string, { count: number; resetAt: number }> };

  beforeEach(() => {
    buckets.__cinexaRate = new Map();
  });

  it('allows up to the limit and then refuses', () => {
    expect(rateLimit('k', 3, 60_000).ok).toBe(true);
    expect(rateLimit('k', 3, 60_000).ok).toBe(true);
    expect(rateLimit('k', 3, 60_000).ok).toBe(true);
    const denied = rateLimit('k', 3, 60_000);
    expect(denied.ok).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('tracks keys independently', () => {
    rateLimit('a', 1, 60_000);
    expect(rateLimit('a', 1, 60_000).ok).toBe(false);
    expect(rateLimit('b', 1, 60_000).ok).toBe(true);
  });

  it('reports remaining allowance', () => {
    rateLimit('c', 5, 60_000);
    expect(rateLimit('c', 5, 60_000).remaining).toBe(3);
  });
});

describe('settings defaults', () => {
  it('returns independent objects per call', () => {
    const a = defaultPlayback();
    const b = defaultPlayback();
    expect(a).not.toBe(b);
    a.autoplayNextEpisode = false;
    expect(b.autoplayNextEpisode).toBe(true);
  });

  it('ships a dark, expanded, full-motion default look', () => {
    const appearance = defaultAppearance();
    expect(appearance.theme).toBe('dark');
    expect(appearance.sidebar).toBe('expanded');
    expect(appearance.animation).toBe('full');
  });

  it('exposes every settings group', () => {
    expect(Object.keys(defaultSettings).sort()).toEqual([
      'appearance',
      'downloads',
      'notifications',
      'playback',
      'privacy',
    ]);
  });
});

describe('default project instructions', () => {
  it('covers every field the Build Assistant edits', () => {
    const defaults = defaultInstructions();
    for (const key of [
      'goals',
      'approach',
      'design',
      'performance',
      'conventions',
      'nextFeatures',
      'constraints',
      'freeform',
    ] as const) {
      expect(typeof defaults[key]).toBe('string');
      expect(defaults[key].length).toBeGreaterThan(10);
    }
  });

  it('states plainly that nothing is invented', () => {
    expect(defaultInstructions().constraints).toMatch(/invent/i);
  });
});

afterEach(() => {
  const buckets = globalThis as unknown as { __cinexaRate?: Map<string, unknown> };
  buckets.__cinexaRate = new Map();
});
