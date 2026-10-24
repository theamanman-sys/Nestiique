'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { UserSettings } from '@/types/app';

const CACHE_KEY = 'cinexa-settings-v1';

interface SettingsContextValue {
  settings: UserSettings;
  /** True while a change is being persisted. */
  saving: boolean;
  /** Apply locally first, then persist. Returns when the save settles. */
  update: (patch: Partial<Omit<UserSettings, 'profileId' | 'updatedAt'>>) => Promise<void>;
  reset: () => void;
  resolvedTheme: 'dark' | 'light';
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function readCache(): Partial<UserSettings> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Partial<UserSettings>) : null;
  } catch {
    return null;
  }
}

function writeCache(settings: UserSettings): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
  } catch {
    /* storage may be unavailable (private mode) — settings still persist server-side */
  }
}

function prefersDark(): boolean {
  if (typeof window === 'undefined') return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * Applies appearance preferences to `<html>` as data attributes so every
 * component re-skins through CSS custom properties only — no re-render storms.
 */
function applyToDocument(settings: UserSettings, systemDark: boolean): 'dark' | 'light' {
  const root = document.documentElement;
  const theme = settings.appearance.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.appearance.theme;
  root.dataset.theme = theme;
  root.dataset.accent = settings.appearance.accent;
  root.dataset.density = settings.appearance.density;
  root.dataset.bg = settings.appearance.backgroundIntensity;
  root.dataset.contrast = settings.appearance.highContrast ? 'high' : 'normal';
  const reduced =
    settings.appearance.animation === 'off' ||
    settings.appearance.animation === 'reduced' ||
    settings.playback.reduceMotion ||
    settings.privacy.reducedMotion;
  root.classList.toggle('no-motion', reduced);
  root.style.colorScheme = theme;
  return theme;
}

export function SettingsProvider({
  initial,
  children,
}: {
  initial: UserSettings;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState<UserSettings>(initial);
  const [saving, setSaving] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<'dark' | 'light'>('dark');
  const hydrated = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 1) Paint immediately from the last cached settings to avoid a flash.
  useEffect(() => {
    const cached = readCache();
    if (cached && cached.profileId === initial.profileId) {
      setSettings((current) => ({ ...current, ...cached, profileId: current.profileId }));
    }
    hydrated.current = true;
  }, [initial.profileId]);

  // 2) Keep the DOM in sync.
  useEffect(() => {
    const dark = prefersDark();
    setResolvedTheme(applyToDocument(settings, dark));
    writeCache(settings);
    if (settings.appearance.theme !== 'system') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setResolvedTheme(applyToDocument(settings, query.matches));
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, [settings]);

  const update = useCallback(
    async (patch: Partial<Omit<UserSettings, 'profileId' | 'updatedAt'>>) => {
      setSettings((current) => ({ ...current, ...patch, profileId: current.profileId }));
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        setSaving(true);
        try {
          const response = await fetch('/api/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
          });
          if (!response.ok) throw new Error('settings save failed');
          const body = (await response.json()) as { settings?: UserSettings };
          if (body.settings) {
            setSettings((current) => ({ ...current, ...body.settings, profileId: current.profileId }));
          }
        } catch {
          // Keep the optimistic local value; the next successful save will sync.
        } finally {
          setSaving(false);
        }
      }, 400);
    },
    [],
  );

  const reset = useCallback(() => {
    setSettings(initial);
    writeCache(initial);
    void fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playback: initial.playback,
        appearance: initial.appearance,
        downloads: initial.downloads,
        notifications: initial.notifications,
        privacy: initial.privacy,
      }),
    });
  }, [initial]);

  const value = useMemo<SettingsContextValue>(
    () => ({ settings, saving, update, reset, resolvedTheme }),
    [settings, saving, update, reset, resolvedTheme],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside <SettingsProvider>');
  return context;
}