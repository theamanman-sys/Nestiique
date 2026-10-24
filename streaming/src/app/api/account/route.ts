import { getAccount, signOut } from '@/server/auth';
import { deleteAccount } from '@/server/db/repository';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

/**
 * Account deletion.
 *
 * Removes the account and everything scoped to it in one pass. The session is
 * destroyed afterwards so the browser cannot keep a valid token.
 */
export async function DELETE(request: Request) {
  try {
    const account = await getAccount();
    if (!account) return json({ error: 'Sign in first.' }, { status: 401 });

    const limit = rateLimit(`delete-account:${clientIp(request.headers)}`, 3, 60 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    await deleteAccount(account.id);
    // `signOut` clears both cookies and expires the server-side session.
    await signOut();

    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'delete account');
  }
}

