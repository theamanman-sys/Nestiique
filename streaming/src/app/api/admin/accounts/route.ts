import { z } from 'zod';
import { getAdminViewer } from '@/server/auth';
import { countAccountAdmins, listAccounts, setAccountRole } from '@/server/db/repository';
import { handleRouteError, json } from '@/server/http';

const schema = z.object({
  accountId: z.string().min(1),
  role: z.enum(['admin', 'viewer']),
});

/** Account rows safe to send to the browser — never the password hash. */
function publicAccount(account: {
  id: string;
  email: string;
  role: 'admin' | 'viewer';
  createdAt: string;
  lastLoginAt: string | null;
  isDemo: boolean;
  isGuest: boolean;
}) {
  return {
    id: account.id,
    email: account.email,
    role: account.role,
    createdAt: account.createdAt,
    lastLoginAt: account.lastLoginAt,
    isDemo: account.isDemo,
    isGuest: account.isGuest,
  };
}

export async function GET() {
  try {
    const admin = await getAdminViewer();
    if (!admin) return json({ error: 'Admin access required.' }, { status: 403 });
    const [accounts, admins] = await Promise.all([listAccounts(), countAccountAdmins()]);
    return json({ accounts: accounts.map(publicAccount), adminCount: admins });
  } catch (error) {
    return handleRouteError(error, 'admin list accounts');
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await getAdminViewer();
    if (!admin) return json({ error: 'Admin access required.' }, { status: 403 });
    const body = schema.parse(await request.json());
    if (body.accountId === admin.account.id && body.role !== 'admin') {
      const admins = await countAccountAdmins();
      if (admins <= 1) {
        return json({ error: 'You cannot demote the last admin.' }, { status: 400 });
      }
    }
    const account = await setAccountRole(body.accountId, body.role);
    if (!account) return json({ error: 'Account not found.' }, { status: 404 });
    return json({ account: publicAccount(account) });
  } catch (error) {
    return handleRouteError(error, 'admin set account role');
  }
}
