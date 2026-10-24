'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface PopoverProps {
  trigger: (props: { open: boolean; toggle: () => void; ref: React.Ref<HTMLButtonElement> }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'start' | 'end';
  width?: number;
  label: string;
  className?: string;
}

/**
 * Anchored popover with click-outside and Escape handling.
 *
 * Rendered inline (not portalled) so it inherits the theme and stacking context
 * of the header; the header has no `overflow: hidden`, so anchoring is safe.
 */
export function Popover({
  trigger,
  children,
  align = 'end',
  width = 360,
  label,
  className,
}: PopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      {trigger({ open, toggle: () => setOpen((value) => !value), ref: triggerRef })}
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={label}
          style={{ width }}
          className={cn(
            'absolute z-[70] mt-2 overflow-hidden rounded-xl border border-line',
            'bg-surface shadow-pop animate-fade',
            align === 'end' ? 'right-0' : 'left-0',
            'max-w-[calc(100vw-1.5rem)]',
            className,
          )}
        >
          {typeof children === 'function' ? children(() => setOpen(false)) : children}
        </div>
      ) : null}
    </div>
  );
}