import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import {
  clearNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/server/db/repository';
import { handleRouteError, json } from '@/server/http';

const patchSchema = z.object({ id: z.string().min(1).max(200) });

export async function GET(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ notifications: [], unread: 0 });
    const notifications = await listNotifications(user.profileId, 40);
    const unread = notifications.filter((item) => !item.readAt).length;

    if (new URL(request.url).searchParams.get('unread') === '1') {
      return json({ unread }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    return json(
      { notifications, unread },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return handleRouteError(error, 'list notifications');
  }
}

export async function POST() {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    const updated = await markAllNotificationsRead(user.profileId);
    return json({ ok: true, updated });
  } catch (error) {
    return handleRouteError(error, 'mark notifications read');
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    const body = patchSchema.parse(await request.json());
    await markNotificationRead(user.profileId, body.id);
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'mark notification read');
  }
}

export async function DELETE() {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    const removed = await clearNotifications(user.profileId);
    return json({ ok: true, removed });
  } catch (error) {
    return handleRouteError(error, 'clear notifications');
  }
}