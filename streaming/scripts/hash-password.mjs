/**
 * Hash a password for CINEXA_BOOTSTRAP_PASSWORD_HASH.
 *
 * Uses the exact same scrypt parameters as the running application, so a value
 * produced here is verifiable by the login form.
 *
 *   node scripts/hash-password.mjs "my secret password"
 */

import { randomBytes, scryptSync } from 'node:crypto';

const secret = process.argv[2];

if (!secret) {
  console.error('Usage: node scripts/hash-password.mjs "your password"');
  process.exit(1);
}

const N = 16384;
const r = 8;
const p = 1;
const salt = randomBytes(16);
const derived = scryptSync(secret.normalize('NFKC'), salt, 64, {
  N,
  r,
  p,
  maxmem: 64 * 1024 * 1024,
});

console.log(['scrypt', N, r, p, salt.toString('base64url'), derived.toString('base64url')].join('$'));
