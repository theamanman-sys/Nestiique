import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './button';
import { IconAlert, IconRetry } from './icon';

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-md', className)} aria-hidden="true" />;
}

export function PosterSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-2', className)}>
      <Skeleton className="aspect-[2/3] w-full rounded-[10px]" />
      <Skeleton className="h-3 w-4/5" />
      <Skeleton className="h-2.5 w-2/5" />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-line',
        'px-6 py-14 text-center',
        className,
      )}
    >
      {icon ? (
        <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-elevated text-muted">
          {icon}
        </div>
      ) : null}
      <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted text-pretty">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  description,
  onRetry,
  retryLabel = 'Try again',
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-danger/25 bg-danger/6',
        'px-6 py-12 text-center',
        className,
      )}
    >
      <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-danger/15 text-danger">
        <IconAlert size={22} />
      </div>
      <h3 className="text-[15px] font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-muted text-pretty">
        {description ?? 'The request did not complete. Your place is saved — trying again usually helps.'}
      </p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>
          <IconRetry size={15} />
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function InlineNotice({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'warning';
  className?: string;
}) {
  const tones = {
    neutral: 'border-line bg-elevated/60 text-muted',
    accent: 'border-accent/30 bg-accent/10 text-fg',
    warning: 'border-warning/30 bg-warning/10 text-fg',
  } as const;
  return (
    <p className={cn('rounded-lg border px-3 py-2 text-[12.5px] leading-relaxed', tones[tone], className)}>
      {children}
    </p>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'positive' | 'warning' | 'danger';
  className?: string;
}) {
  const tones = {
    neutral: 'border-line-strong/70 bg-black/45 text-muted',
    accent: 'border-accent/45 bg-accent/18 text-fg',
    positive: 'border-positive/40 bg-positive/12 text-positive',
    warning: 'border-warning/40 bg-warning/12 text-warning',
    danger: 'border-danger/45 bg-danger/15 text-danger',
  } as const;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] backdrop-blur-sm',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}