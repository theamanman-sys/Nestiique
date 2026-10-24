import type {
  AppearanceSettings,
  DownloadSettings,
  NotificationSettings,
  PlaybackSettings,
  PrivacySettings,
} from '@/types/app';

/** Factory functions — never share a mutable object between profiles. */
export const defaultPlayback = (): PlaybackSettings => ({
  defaultQuality: 'auto',
  autoplayNextEpisode: true,
  autoplayPreviews: true,
  startBehaviour: 'auto-muted',
  defaultSubtitles: 'off',
  preferredAudioLanguage: 'en',
  playbackSpeed: 1,
  reduceMotion: false,
  dataSaver: false,
  routeThroughServer: true,
});

export const defaultAppearance = (): AppearanceSettings => ({
  theme: 'dark',
  accent: 'netflix',
  density: 'comfortable',
  sidebar: 'expanded',
  posterSize: 'medium',
  animation: 'full',
  backgroundIntensity: 'full',
  highContrast: false,
});

export const defaultDownloads = (): DownloadSettings => ({
  defaultQuality: 'best',
  autoStart: false,
  wifiOnly: false,
  lastDirectoryName: null,
  autoCleanup: 'never',
});

export const defaultNotifications = (): NotificationSettings => ({
  newReleases: true,
  watchlistAvailable: true,
  continueWatching: true,
  productAnnouncements: false,
  downloadComplete: true,
});

export const defaultPrivacy = (): PrivacySettings => ({
  saveViewingHistory: true,
  saveSearchHistory: true,
  personalization: true,
  reducedMotion: false,
  screenReaderHints: true,
});

export const defaultSettings = {
  playback: defaultPlayback(),
  appearance: defaultAppearance(),
  downloads: defaultDownloads(),
  notifications: defaultNotifications(),
  privacy: defaultPrivacy(),
} as const;