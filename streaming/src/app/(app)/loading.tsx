import { Skeleton } from '@/components/ui/states';

/** Route-level loading state — same rhythm as the data it replaces. */
export default function Loading() {
  return (
    <div className="px-[var(--pad-x)] pb-16 pt-6" aria-busy="true" aria-live="polite">
      <div className="mb-6 space-y-2.5">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-3.5 w-80" />
      </div>
      <div className="mb-10 grid grid-cols-2 gap-3.5 sm:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="aspect-[2/3] w-full rounded-[10px]" />
        ))}
      </div>
      <ul className="grid grid-cols-3 gap-x-3.5 gap-y-6 sm:grid-cols-4 md:grid-cols-6">
        {Array.from({ length: 12 }).map((_, index) => (
          <li key={index}>
            <Skeleton className="aspect-[2/3] w-full rounded-[10px]" />
          </li>
        ))}
      </ul>
      <span className="sr-only">Loading…</span>
    </div>
  );
}