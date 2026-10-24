import { cn } from '@/lib/cn';

const PALETTES: Record<string, [string, string]> = {
  cinexa: ['#FF2E4D', '#7A0B22'],
  ember: ['#FF8A3D', '#B03A00'],
  azure: ['#4FB3FF', '#0B4E8A'],
  orchid: ['#C08BFF', '#5B2AA8'],
  volt: ['#D6FF4F', '#4E6B00'],
  lime: ['#7CF29B', '#14663A'],
  coral: ['#FF7A8F', '#8C1636'],
  mono: ['#C9CBD6', '#3A3D49'],
};

export const AVATAR_OPTIONS = Object.keys(PALETTES);

export function ProfileAvatar({
  avatarId,
  colorSeed,
  name,
  size = 96,
  className,
}: {
  avatarId: string;
  colorSeed?: string;
  name: string;
  size?: number;
  className?: string;
}) {
  const [from, to] = PALETTES[avatarId] ?? PALETTES.cinexa!;
  const seed = colorSeed ?? from;
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] font-bold text-white',
        className,
      )}
      style={{ width: size, height: size, background: `linear-gradient(150deg, ${from}, ${to})` }}
      aria-hidden="true"
    >
      <span
        className="absolute inset-0 opacity-35 mix-blend-overlay"
        style={{ background: `radial-gradient(70% 60% at 25% 15%, ${seed}, transparent 70%)` }}
      />
      <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full opacity-90">
        {avatarPattern(avatarId)}
      </svg>
      <span
        className="relative text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
        style={{ fontSize: size * 0.3 }}
      >
        {initials || '?'}
      </span>
    </span>
  );
}

function avatarPattern(id: string) {
  switch (id) {
    case 'ember':
      return <path d="M24 4 44 40H4z" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.6" />;
    case 'azure':
      return (
        <path
          d="M2 28c6-6 12-6 18 0s12 6 18 0 8-4 8-4"
          fill="none"
          stroke="rgba(255,255,255,0.5)"
          strokeWidth="1.6"
        />
      );
    case 'orchid':
      return (
        <g fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5">
          <circle cx="24" cy="24" r="15" />
          <circle cx="24" cy="24" r="9" />
        </g>
      );
    case 'volt':
      return <path d="M27 3 14 27h9l-3 18 14-25h-9z" fill="rgba(255,255,255,0.42)" />;
    case 'lime':
      return (
        <path
          d="M24 5 41 14.5v19L24 43 7 33.5v-19z"
          fill="none"
          stroke="rgba(255,255,255,0.5)"
          strokeWidth="1.6"
        />
      );
    case 'coral':
      return (
        <g fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5">
          <circle cx="24" cy="24" r="7" />
          <circle cx="24" cy="24" r="14" />
          <circle cx="24" cy="24" r="20" />
        </g>
      );
    case 'mono':
      return (
        <g stroke="rgba(255,255,255,0.35)" strokeWidth="1.2">
          <path d="M0 16h48M0 24h48M0 32h48M16 0v48M24 0v48M32 0v48" />
        </g>
      );
    case 'cinexa':
    default:
      return (
        <g fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1.8">
          <path d="M6 34c6-14 30-14 36 0" />
          <path d="M11 38c5-9 21-9 26 0" />
          <circle cx="24" cy="14" r="4.5" />
        </g>
      );
  }
}