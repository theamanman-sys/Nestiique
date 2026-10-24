import { z } from 'zod';
import { getActiveViewer } from '@/server/auth';
import {
  addComment,
  deleteComment,
  listComments,
  toggleCommentLike,
} from '@/server/db/feedback';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const schema = z.object({
  questionId: z.string().min(1),
  body: z.string().trim().min(2, 'Write something first.').max(1000),
});

const commentSchema = z.object({
  questionId: z.string().min(1),
  commentId: z.string().min(1),
});

/** Comments on one question, newest first. */
export async function GET(request: Request) {
  try {
    const viewer = await getActiveViewer();
    const questionId = new URL(request.url).searchParams.get('questionId');
    if (!questionId) return json({ error: 'Which question?' }, { status: 422 });
    const comments = await listComments(questionId, viewer?.profile.id ?? null);
    return json({ comments }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return handleRouteError(error, 'comments');
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) return json({ error: 'Sign in to comment.' }, { status: 401 });

    const limit = rateLimit(`comment:${clientIp(request.headers)}`, 20, 10 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json());
    const comment = await addComment({
      questionId: body.questionId,
      body: body.body,
      profileId: viewer.profile.id,
      authorName: viewer.profile.name,
    });
    if (!comment) return json({ error: 'That question no longer exists.' }, { status: 404 });
    return json({ comment }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return json({ error: 'Comments are between 2 and 1000 characters.' }, { status: 422 });
    }
    return handleRouteError(error, 'comment');
  }
}

/** Like or unlike a comment. */
export async function PATCH(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) return json({ error: 'Sign in to like.' }, { status: 401 });
    const body = commentSchema.parse(await request.json());
    const outcome = await toggleCommentLike(body.questionId, body.commentId, viewer.profile.id);
    if (!outcome) return json({ error: 'That comment is gone.' }, { status: 404 });
    return json(outcome);
  } catch (error) {
    if (error instanceof z.ZodError) return json({ error: 'Unknown comment.' }, { status: 422 });
    return handleRouteError(error, 'like');
  }
}

/** Delete your own comment. */
export async function DELETE(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) return json({ error: 'Sign in to delete a comment.' }, { status: 401 });
    const body = commentSchema.parse(await request.json());
    const removed = await deleteComment(body.questionId, body.commentId, viewer.profile.id);
    if (!removed) return json({ error: 'You can only delete your own comment.' }, { status: 404 });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return json({ error: 'Unknown comment.' }, { status: 422 });
    return handleRouteError(error, 'delete comment');
  }
}