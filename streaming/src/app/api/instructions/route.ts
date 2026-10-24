import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { getInstructions, resetInstructions, saveInstructions } from '@/server/db/repository';
import { handleRouteError, json } from '@/server/http';

const payloadSchema = z.object({
  label: z.string().trim().max(80),
  goals: z.string().max(8000),
  approach: z.string().max(8000),
  design: z.string().max(8000),
  performance: z.string().max(8000),
  conventions: z.string().max(8000),
  nextFeatures: z.string().max(8000),
  constraints: z.string().max(8000),
  freeform: z.string().max(20000),
});

const putSchema = payloadSchema.extend({
  /** Store the previous version in history before overwriting. */
  snapshot: z.boolean().optional(),
});

/**
 * Build Assistant / Project Instructions.
 *
 * IMPORTANT: this stores project notes for a human or a coding agent to read.
 * It does NOT execute anything and it cannot rewrite the deployed source code.
 * A deployed website has no safe way to modify its own source from a viewer
 * browser; see docs/PROJECT_INSTRUCTIONS.md for the developer-only path.
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    return json({ instructions: await getInstructions(user.profileId) });
  } catch (error) {
    return handleRouteError(error, 'read project instructions');
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    const body = putSchema.parse(await request.json());
    const { snapshot, ...payload } = body;
    const instructions = await saveInstructions(user.profileId, payload, {
      snapshot: snapshot ?? true,
    });
    return json({ instructions });
  } catch (error) {
    return handleRouteError(error, 'save project instructions');
  }
}

export async function DELETE() {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    return json({ instructions: await resetInstructions(user.profileId) });
  } catch (error) {
    return handleRouteError(error, 'reset project instructions');
  }
}