export { GET } from '@/server/auth-google';

/**
 * Start Google sign-in.
 *
 * Redirects to Google's consent screen. Answers 503 with setup instructions
 * when Google credentials are not configured on this deployment.
 */
export const dynamic = 'force-dynamic';
