import '@testing-library/jest-dom/vitest';

/**
 * `server-only` throws when imported from a client bundle. Several modules under
 * test are intentionally server-only, so the marker is neutralised here and the
 * real behaviour is covered by the route-level smoke test instead.
 */
vi.mock('server-only', () => ({}));

if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
  }
}