import { describe, expect, it } from 'vitest';
import { formatBytes, formatClock, formatRuntime, isFamilyCertification, languageName, titleCase } from '@/lib/format';
import { clamp, unique } from '@/lib/cn';
import { mediaManifestSchema } from '@/server/media/manifest';
import { defaultMediaManifest } from '@/server/media/manifest';

describe('formatRuntime', () => {
  it('renders hours and minutes', () => {
    expect(formatRuntime(136)).toBe('2h 16m');
    expect(formatRuntime(60)).toBe('1h');
    expect(formatRuntime(45)).toBe('45m');
  });

  it('returns an empty string rather than "0m" when unknown', () => {
    expect(formatRuntime(null)).toBe('');
    expect(formatRuntime(0)).toBe('');
    expect(formatRuntime(undefined)).toBe('');
  });
});

describe('formatClock', () => {
  it('formats short and long media times', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(3725)).toBe('1:02:05');
  });

  it('degrades to 0:00 for unknown durations', () => {
    expect(formatClock(null)).toBe('0:00');
    expect(formatClock(Number.NaN)).toBe('0:00');
    expect(formatClock(-10)).toBe('0:00');
  });
});

describe('formatBytes', () => {
  it('scales to readable units', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(11_053_871)).toBe('10.5 MB');
    // The threshold at which the rounded value switches from one decimal to none.
    expect(formatBytes(249_224_577)).toBe('238 MB');
  });

  it('says so when the size is unknown instead of inventing one', () => {
    expect(formatBytes(null)).toBe('Unknown size');
    expect(formatBytes(-1)).toBe('Unknown size');
  });
});

describe('languageName', () => {
  it('expands known codes and degrades safely', () => {
    expect(languageName('en')).toBe('English');
    expect(languageName('ja')).toBe('Japanese');
    expect(languageName(null)).toBe('Unknown');
  });
});

describe('isFamilyCertification', () => {
  it('accepts only family-rated certificates', () => {
    for (const value of ['G', 'PG', 'TV-Y', 'TV-G', 'TV-PG', 'tv-pg']) {
      expect(isFamilyCertification(value)).toBe(true);
    }
    for (const value of ['PG-13', 'R', 'TV-14', 'TV-MA', null, '']) {
      expect(isFamilyCertification(value)).toBe(false);
    }
  });
});

describe('titleCase', () => {
  it('turns slugs into labels', () => {
    expect(titleCase('science-fiction')).toBe('Science Fiction');
    expect(titleCase('kids_and_family')).toBe('Kids And Family');
  });
});

describe('clamp', () => {
  it('bounds values', () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0.5, 0, 1)).toBe(0.5);
  });
});

describe('unique', () => {
  it('preserves order and drops repeats', () => {
    expect(unique([{ a: 1 }, { a: 1 }, { a: 2 }], (item) => String(item.a))).toEqual([
      { a: 1 },
      { a: 2 },
    ]);
  });
});

describe('media manifest', () => {
  it('ships a schema-valid default manifest', async () => {
    const parsed = mediaManifestSchema.parse(await defaultMediaManifest());
    expect(parsed.sources.length).toBeGreaterThan(0);
    for (const source of parsed.sources) {
      expect(source.license.length).toBeGreaterThan(0);
      expect(source.url).toMatch(/^(https?:\/\/|\/)/);
    }
  });

  it('only marks sources downloadable when they really have renditions', async () => {
    for (const source of (await defaultMediaManifest()).sources) {
      expect(source.downloadable).toBe(source.renditions.length > 0);
    }
  });

  it('rejects a source without licence text', () => {
    const result = mediaManifestSchema.safeParse({
      version: 1,
      sources: [
        {
          id: 'x',
          titleId: 'dev:movie:x',
          kind: 'movie',
          label: 'x',
          url: 'https://example.com/a.m3u8',
          mimeType: 'application/vnd.apple.mpegurl',
          container: 'hls',
        },
      ],
    });
    expect(result.success).toBe(false);
  });
});
