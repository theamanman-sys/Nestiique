import { z } from 'zod';
import { getAdminViewer } from '@/server/auth';
import { getDeploymentSettings, saveDeploymentSettings } from '@/server/db/repository';
import { handleRouteError, json } from '@/server/http';

const schema = z.object({
  downloadsEnabled: z.boolean().optional(),
  assistantEnabled: z.boolean().optional(),
  announcement: z.string().max(500).optional(),
});

export async function GET() {
  try {
    const admin = await getAdminViewer();
    if (!admin) return json({ error: 'Admin access required.' }, { status: 403 });
    return json({ settings: await getDeploymentSettings() });
  } catch (error) {
    return handleRouteError(error, 'admin get deployment settings');
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await getAdminViewer();
    if (!admin) return json({ error: 'Admin access required.' }, { status: 403 });
    const body = schema.parse(await request.json());
    const settings = await saveDeploymentSettings(body, admin.account.email);
    return json({ settings });
  } catch (error) {
    return handleRouteError(error, 'admin save deployment settings');
  }
}
