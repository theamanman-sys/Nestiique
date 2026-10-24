import { signOut } from '@/server/auth';
import { handleRouteError, json } from '@/server/http';

export async function POST() {
  try {
    await signOut();
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'sign out');
  }
}