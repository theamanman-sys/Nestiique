import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { brand } from '@/config/brand';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-accent">{brand.wordmark}</p>
      <h1 className="text-4xl font-black tracking-tight">404</h1>
      <p className="max-w-md text-[13.5px] leading-relaxed text-muted">
        There is nothing at this address. The title may have been removed from the catalog, or the
        link may be from a different deployment.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/home">
          <Button variant="primary" size="sm">
            Back to home
          </Button>
        </Link>
        <Link href="/browse">
          <Button variant="secondary" size="sm">
            Browse the catalog
          </Button>
        </Link>
      </div>
    </div>
  );
}