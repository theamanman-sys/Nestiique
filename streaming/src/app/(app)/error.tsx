'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { IconAlert, IconRetry } from '@/components/ui/icon';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[cinexa] route error:', error);
  }, [error]);

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-6">
      <EmptyState
        icon={<IconAlert size={22} />}
        title="This page hit an error"
        description={
          error.message
            ? `The page could not be rendered: ${error.message}`
            : 'The page could not be rendered.'
        }
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" size="sm" onClick={reset}>
              <IconRetry size={15} />
              Try again
            </Button>
            <Link href="/home">
              <Button variant="ghost" size="sm">
                Go home
              </Button>
            </Link>
          </div>
        }
      />
      {error.digest ? (
        <p className="sr-only">Error reference: {error.digest}</p>
      ) : null}
    </div>
  );
}