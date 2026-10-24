/**
 * Generate a random `CINEXA_SESSION_SECRET`.
 *
 *   node scripts/gen-secret.mjs
 *
 * 48 random bytes, base64url encoded. Set CINEXA_SESSION_SECRET to the output.
 */

import { randomBytes } from 'node:crypto';

console.log(randomBytes(48).toString('base64url'));
