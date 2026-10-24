import { z } from 'zod';
import { askAboutSite } from '@/server/assistant';
import { getSessionUser } from '@/server/auth';
import { getDeploymentSettings } from '@/server/db/repository';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const schema = z.object({
  question: z.string().trim().min(2, 'Ask something.').max(500),
});

/**
 * Website-scoped assistant.
 *
 * Read-only by construction: it receives a question and returns text. It has no
 * access to the database, the session beyond "is there one", or any action.
 */
export async function POST(request: Request) {
  try {
    const ip = clientIp(request.headers);
    const limit = rateLimit(`assistant:${ip}`, 30, 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json());

    const deployment = await getDeploymentSettings();
    if (!deployment.assistantEnabled) {
      return json({ error: 'The assistant is disabled for this deployment.' }, { status: 403 });
    }

    const user = await getSessionUser();
    const answer = await askAboutSite(body.question);

    return json(
      {
        ...answer,
        signedIn: Boolean(user),
        scope:
          'This assistant answers questions about this website only. It cannot change settings, delete data or run anything.',
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return json({ error: 'Ask a slightly longer question.' }, { status: 422 });
    }
    return handleRouteError(error, 'assistant');
  }
}
