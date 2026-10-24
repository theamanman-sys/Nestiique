import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { getSettings, saveSettings } from '@/server/db/repository';
import { handleRouteError, json } from '@/server/http';
import type { UserSettings } from '@/types/app';

const partial = <T extends z.ZodRawShape>(schema: z.ZodObject<T>) => schema.partial();

const appearanceSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']),
  accent: z.enum(['netflix', 'rose', 'ember', 'volt', 'azure', 'orchid']),
  density: z.enum(['comfortable', 'compact']),
  sidebar: z.enum(['expanded', 'collapsed', 'hidden']),
  posterSize: z.enum(['small', 'medium', 'large']),
  animation: z.enum(['full', 'reduced', 'off']),
  backgroundIntensity: z.enum(['full', 'dimmed', 'off']),
  highContrast: z.boolean(),
});

const playbackSchema = z.object({
  defaultQuality: z.enum(['auto', '2160', '1080', '720', '480']),
  autoplayNextEpisode: z.boolean(),
  autoplayPreviews: z.boolean(),
  startBehaviour: z.enum(['auto-muted', 'ask']),
  defaultSubtitles: z.enum(['off', 'english', 'original']),
  preferredAudioLanguage: z.string().max(10),
  playbackSpeed: z.number().min(0.25).max(3),
  reduceMotion: z.boolean(),
  dataSaver: z.boolean(),
  routeThroughServer: z.boolean(),
});

const downloadsSchema = z.object({
  defaultQuality: z.enum(['best', '1080', '720', '480']),
  autoStart: z.boolean(),
  wifiOnly: z.boolean(),
  lastDirectoryName: z.string().max(120).nullable(),
  autoCleanup: z.enum(['never', 'keep-5', 'keep-10']),
});

const notificationsSchema = z.object({
  newReleases: z.boolean(),
  watchlistAvailable: z.boolean(),
  continueWatching: z.boolean(),
  productAnnouncements: z.boolean(),
  downloadComplete: z.boolean(),
});

const privacySchema = z.object({
  saveViewingHistory: z.boolean(),
  saveSearchHistory: z.boolean(),
  personalization: z.boolean(),
  reducedMotion: z.boolean(),
  screenReaderHints: z.boolean(),
});

/**
 * Each group is optional as a whole *and* partial inside, so a caller can send
 * `{ appearance: { theme: 'light' } }` without restating every field.
 */
const bodySchema = z
  .object({
    appearance: partial(appearanceSchema),
    playback: partial(playbackSchema),
    downloads: partial(downloadsSchema),
    notifications: partial(notificationsSchema),
    privacy: partial(privacySchema),
  })
  .partial()
  .strict();

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    return json({ settings: await getSettings(user.profileId) });
  } catch (error) {
    return handleRouteError(error, 'read settings');
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    const body = bodySchema.parse(await request.json());
    const patch: Partial<Omit<UserSettings, 'profileId' | 'updatedAt'>> = {};
    if (body.appearance) patch.appearance = body.appearance as UserSettings['appearance'];
    if (body.playback) patch.playback = body.playback as UserSettings['playback'];
    if (body.downloads) patch.downloads = body.downloads as UserSettings['downloads'];
    if (body.notifications) {
      patch.notifications = body.notifications as UserSettings['notifications'];
    }
    if (body.privacy) patch.privacy = body.privacy as UserSettings['privacy'];
    const settings = await saveSettings(user.profileId, patch);
    return json({ settings });
  } catch (error) {
    return handleRouteError(error, 'save settings');
  }
}