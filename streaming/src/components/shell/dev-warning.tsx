'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { IconAlert } from '@/components/ui/icon';

/**
 * Shown only in development when CINEXA_SESSION_SECRET is missing.
 *
 * Without it the app falls back to an ephemeral per-process secret, which means
 * every restart signs everybody out. Saying so is better than a silent surprise.
 */
export function DevSecretWarning() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="mx-4 mt-4 flex flex-wrap items-start gap-3 rounded-xl border border-warning/30 bg-warning/8 px-4 py-3 md:mx-6">
      <IconAlert size={18} className="mt-0.5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-muted">
        <span className="font-semibold text-fg">Development mode.</span> No{' '}
        <code className="rounded bg-black/30 px-1 py-0.5 text-[11.5px]">CINEXA_SESSION_SECRET</code> is
        set, so sessions use an ephemeral in-memory secret and everyone is signed out when the server
        restarts. Set the variable before deploying — see{' '}
        <code className="rounded bg-black/30 px-1 py-0.5 text-[11.5px]">.env.example</code>.
      </div>
      <Button variant="ghost" size="sm" onClick={() => setDismissed(true)}>
        Dismiss
      </Button>
    </div>
  );
}