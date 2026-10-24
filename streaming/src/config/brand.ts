/**
 * Brand identity — change everything here in one place.
 *
 * The wordmark, logo mark, colours, tagline and the site trigger are all data,
 * not markup, so re-skinning the product never requires component edits.
 */

export const brand = {
  /** Primary product name. Rendered in the logo, header, sidebar and metadata. */
  name: 'CINEXA',
  /** Uppercase lockup used in the wordmark (letterspaced at the component). */
  wordmark: 'CINEXA',
  /** The address this site answers to. */
  domain: 'CINEXA.STREAM',
  tagline: 'Cinematic worlds. Boundless stories.',
  /** Short label used on the profile screen. */
  eyebrow: 'Now Streaming',
  supportEmail: 'support@cinexa.stream',

  /**
   * The phrase that opens the site.
   *
   * Typed into the search box or the assistant, opens the site directly.
   */
  trigger: 'cinexa.stream',

  /**
   * Optional photographic logo.
   *
   * `null` renders the drawn CINEXA monogram. To swap in a photo: put the file at
   * `public/brand/logo.png` and change this to `'/brand/logo.png'`. Nothing
   * else needs editing — every logo slot goes through `<BrandLogo />`.
   */
  logoImage: null as string | null,

  links: {
    help: '#',
    terms: '#',
    privacy: '#',
    status: '#',
  },
} as const;

/** True when `input` is the site trigger, ignoring case and surrounding space. */
export function isSiteTrigger(input: string): boolean {
  return input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '') === brand.trigger;
}

/**
 * Accent presets surfaced in Settings › Appearance. `netflix` is the default.
 * Each entry only overrides the accent ramp; the neutral ramp stays constant.
 */
export const accentPresets = [
  { id: 'netflix', label: 'Crimson', swatch: '#E50914', ramp: ['#FF1E1E', '#E50914', '#B20710'] },
  { id: 'rose', label: 'Rose', swatch: '#FF2E4D', ramp: ['#FF6B80', '#FF2E4D', '#C40F2B'] },
  { id: 'ember', label: 'Amber', swatch: '#FF6A2B', ramp: ['#FFA05C', '#FF6A2B', '#C63F08'] },
  { id: 'volt', label: 'Neon', swatch: '#C6F432', ramp: ['#E2FF8A', '#C6F432', '#7F9E00'] },
  { id: 'azure', label: 'Azure', swatch: '#3DA5FF', ramp: ['#8FCBFF', '#3DA5FF', '#0A5FB4'] },
  { id: 'orchid', label: 'Violet', swatch: '#B47CFF', ramp: ['#D6B8FF', '#B47CFF', '#5B32C4'] },
] as const;

export type AccentId = (typeof accentPresets)[number]['id'];
