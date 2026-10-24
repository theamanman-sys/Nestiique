/**
 * The development-catalog notice.
 *
 * Rendered inside the content column rather than at the top of `<body>`,
 * because the sidebar is fixed-position: a banner in body flow sits *underneath*
 * it and loses its first few words on wide screens.
 */
export function DevelopmentBanner({ className = '' }: { className?: string }) {
  return (
    <div
      role="status"
      className={`border-b border-warning/25 bg-warning/10 px-4 py-1.5 text-center text-[11.5px] leading-snug text-muted ${className}`}
    >
      Running on the bundled development catalog (no TMDB key configured) — metadata is a labelled
      sample set, and each title plays an in-house generated trailer, not the full feature.
    </div>
  );
}