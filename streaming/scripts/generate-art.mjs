#!/usr/bin/env node
/**
 * Artwork generator.
 *
 * Draws every poster, backdrop, billboard and episode still in the bundled
 * development catalog as an SVG, using nothing but Node. No image library, no
 * network, no API key, no licence, no cost — the artwork is generated from the
 * catalog's own metadata (title, year, genres, language) and a deterministic
 * seed, so the same catalog always produces the same art.
 *
 *   node scripts/generate-art.mjs            # write everything
 *   node scripts/generate-art.mjs --check    # report drift without writing
 *
 * Output: public/art/{posters,backdrops,billboards,stills}/*.svg
 *
 * The drawing functions are exported so the trailer generator can cut a
 * trailer out of the same art without duplicating any of this.
 */

import { mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ART_DIR = path.join(ROOT, 'public', 'art');
const CATALOG_FILE = path.join(ROOT, 'src', 'server', 'catalog', 'dev', 'catalog.json');

/* -------------------------------------------------------------------------- */
/*  Deterministic randomness                                                   */
/* -------------------------------------------------------------------------- */

/** FNV-1a — a stable 32-bit hash of a string. */
export function hash(input) {
  let value = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    value ^= input.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/** A seeded PRNG so every title draws the same art on every machine. */
function rng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

/* -------------------------------------------------------------------------- */
/*  Palette                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * One palette per genre family. Each is a duotone: a deep ink for the ground
 * and a light for the key light, with a mid tone for the motif.
 */
const PALETTES = {
  'Science Fiction': { ink: '#050b1a', deep: '#0b1f45', mid: '#2f6bd8', light: '#8fd4ff' },
  Action: { ink: '#170404', deep: '#4a0d0d', mid: '#c92a1e', light: '#ffb36b' },
  Adventure: { ink: '#0d1408', deep: '#22400f', mid: '#5f9c2a', light: '#d6f07a' },
  Comedy: { ink: '#1a1204', deep: '#5c3a06', mid: '#e08a1e', light: '#ffd88a' },
  Horror: { ink: '#0a0407', deep: '#2a0710', mid: '#8c1027', light: '#ff6b7f' },
  Thriller: { ink: '#04090c', deep: '#0d2b33', mid: '#1f7a80', light: '#8ff0f0' },
  Crime: { ink: '#0a0a0c', deep: '#26262c', mid: '#8a6f34', light: '#e6c98a' },
  Drama: { ink: '#07090d', deep: '#1b2431', mid: '#43617f', light: '#c3d7e8' },
  Romance: { ink: '#15060f', deep: '#46122f', mid: '#b23a72', light: '#ffb6d5' },
  Fantasy: { ink: '#0d0618', deep: '#331059', mid: '#7d3fd1', light: '#e3c2ff' },
  Documentary: { ink: '#0b0b07', deep: '#2d3018', mid: '#7d8434', light: '#e2ecab' },
  Family: { ink: '#04120f', deep: '#0d3b32', mid: '#28a08a', light: '#a6f2e0' },
  Music: { ink: '#12041a', deep: '#3b0a5c', mid: '#9c2fd0', light: '#f0a8ff' },
  War: { ink: '#0c0b06', deep: '#332d13', mid: '#8a7a2c', light: '#ded394' },
  History: { ink: '#100c07', deep: '#3a2a16', mid: '#9a6a2f', light: '#f0d6a0' },
  Sports: { ink: '#04100a', deep: '#0d3a25', mid: '#2b9e5f', light: '#a8f2c4' },
  Animation: { ink: '#12062a', deep: '#3d1a7a', mid: '#8b4ae0', light: '#f0c8ff' },
  Reality: { ink: '#1a0a04', deep: '#5a1f08', mid: '#e06a1c', light: '#ffd2a0' },
  'TV Drama': { ink: '#07090d', deep: '#1b2431', mid: '#43617f', light: '#c3d7e8' },
};

const FALLBACK_PALETTE = { ink: '#08080b', deep: '#1d1d27', mid: '#4a4a60', light: '#c9c9e0' };

function paletteFor(entry) {
  const genres = entry.genres ?? [];
  for (const genre of genres) {
    if (PALETTES[genre]) return PALETTES[genre];
  }
  if (genres.includes('Animation')) return PALETTES.Animation;
  if (genres.includes('Documentary')) return PALETTES.Documentary;
  return FALLBACK_PALETTE;
}

/* -------------------------------------------------------------------------- */
/*  Typography                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Advance widths for Arial Bold, in em. Used to lay out poster titles without
 * a font engine: the estimate is deliberately slightly generous so a title
 * never overflows the plate.
 */
const WIDTHS = {
  A: 0.72, B: 0.72, C: 0.72, D: 0.72, E: 0.67, F: 0.61, G: 0.78, H: 0.72,
  I: 0.28, J: 0.5, K: 0.72, L: 0.61, M: 0.83, N: 0.72, O: 0.78, P: 0.67,
  Q: 0.78, R: 0.72, S: 0.67, T: 0.61, U: 0.72, V: 0.72, W: 0.94, X: 0.72,
  Y: 0.72, Z: 0.61,
};

function charWidth(char) {
  if (char === ' ') return 0.28;
  if (/[0-9]/.test(char)) return 0.56;
  if (/[.,:;!'"|]/.test(char)) return 0.26;
  if (/[-–—]/.test(char)) return 0.36;
  if (/[&]/.test(char)) return 0.72;
  if (/[()]/.test(char)) return 0.34;
  if (/[À-ɏ]/.test(char)) return 0.7;
  return WIDTHS[char] ?? 0.7;
}

function measure(text, size) {
  let total = 0;
  for (const char of text) total += charWidth(char);
  return total * size;
}

/**
 * Break a title into lines that fit `maxWidth` at `size`.
 *
 * The width estimate is deliberately 7% conservative: the real renderer may
 * differ slightly from the metric table above, and a title that overruns the
 * plate is worse than a title that is a shade smaller.
 */
function wrap(text, size, maxWidth, maxLines) {
  const limit = maxWidth * 0.93;
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate, size) <= limit || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/**
 * Choose the largest type size at which the title fits the plate.
 * Returns the size and the wrapped lines.
 */
function layoutTitle(title, maxWidth, { max = 4, min = 22, weightScale = 1 } = {}) {
  for (let size = 64; size >= min; size -= 1) {
    const lines = wrap(title.toUpperCase(), size, maxWidth, max);
    const overflow = lines.length > max || lines.some((line) => measure(line, size) > maxWidth);
    if (!overflow) return { size, lines, width: maxWidth * weightScale };
  }
  return { size: min, lines: wrap(title.toUpperCase(), min, maxWidth, max), width: maxWidth * weightScale };
}

/** Escape the five XML metacharacters. */
function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/* -------------------------------------------------------------------------- */
/*  Motifs                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Each motif draws a distinct silhouette. They are the thing that makes two
 * posters from the same genre look different.
 */
export const MOTIFS = ['horizon', 'rings', 'slats', 'orbit', 'peaks', 'beams', 'grid', 'waves'];

function motif(kind, rand, palette, w, h) {
  const { ink, deep, mid, light } = palette;
  switch (kind) {
    case 'horizon': {
      const sunX = w * (0.25 + rand() * 0.5);
      const sunY = h * (0.22 + rand() * 0.16);
      const sunR = w * (0.11 + rand() * 0.08);
      const layers = 4;
      let out = `<circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${sunR.toFixed(1)}" fill="url(#glow)"/>`;
      for (let layer = 0; layer < layers; layer += 1) {
        const base = h * (0.52 + layer * 0.11);
        const amp = h * (0.06 + rand() * 0.09);
        const points = [];
        const steps = 9;
        for (let step = 0; step <= steps; step += 1) {
          const x = (w * step) / steps;
          const y = base - Math.abs(Math.sin(step * 1.3 + layer * 2.1 + rand() * 0.4)) * amp;
          points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        const shade = layer === 0 ? deep : ink;
        const opacity = 0.95 - layer * 0.12;
        out += `<path d="M${points.join(' L')} L${w},${h} L0,${h} Z" fill="${shade}" opacity="${opacity.toFixed(2)}"/>`;
      }
      return out;
    }
    case 'rings': {
      const cx = w * (0.3 + rand() * 0.4);
      const cy = h * (0.3 + rand() * 0.25);
      let out = '';
      const count = 7;
      for (let i = 0; i < count; i += 1) {
        const r = (w * 0.12) + i * (w * 0.075) + rand() * 8;
        out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="none" stroke="${i % 2 ? light : mid}" stroke-width="${(2 + rand() * 5).toFixed(1)}" opacity="${(0.16 + rand() * 0.4).toFixed(2)}"/>`;
      }
      out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(w * 0.07).toFixed(1)}" fill="url(#glow)"/>`;
      return out;
    }
    case 'slats': {
      let out = '';
      const count = 9 + Math.floor(rand() * 6);
      for (let i = 0; i < count; i += 1) {
        const x = (w * i) / count;
        const barW = (w / count) * (0.22 + rand() * 0.42);
        const top = h * (rand() * 0.16);
        const bottom = h * (0.72 + rand() * 0.28);
        out += `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${(bottom - top).toFixed(1)}" fill="${i % 3 === 0 ? light : mid}" opacity="${(0.08 + rand() * 0.24).toFixed(2)}"/>`;
      }
      return out;
    }
    case 'orbit': {
      const cx = w * (0.38 + rand() * 0.24);
      const cy = h * (0.36 + rand() * 0.16);
      let out = `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(w * 0.13).toFixed(1)}" fill="url(#glow)"/>`;
      for (let i = 0; i < 3; i += 1) {
        const rx = w * (0.2 + i * 0.13);
        const ry = rx * (0.22 + rand() * 0.2);
        out += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="${light}" stroke-width="1.6" opacity="${(0.22 + rand() * 0.24).toFixed(2)}" transform="rotate(${(-18 + rand() * 36).toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`;
      }
      for (let i = 0; i < 6; i += 1) {
        const a = rand() * Math.PI * 2;
        const r = w * (0.2 + rand() * 0.3);
        out += `<circle cx="${(cx + Math.cos(a) * r).toFixed(1)}" cy="${(cy + Math.sin(a) * r * 0.4).toFixed(1)}" r="${(1.5 + rand() * 3.5).toFixed(1)}" fill="${light}" opacity="${(0.3 + rand() * 0.5).toFixed(2)}"/>`;
      }
      return out;
    }
    case 'peaks': {
      let out = `<circle cx="${(w * (0.62 + rand() * 0.2)).toFixed(1)}" cy="${(h * 0.2).toFixed(1)}" r="${(w * 0.07).toFixed(1)}" fill="url(#glow)"/>`;
      for (let layer = 0; layer < 3; layer += 1) {
        const base = h * (0.58 + layer * 0.14);
        const peaks = 2 + Math.floor(rand() * 3);
        let d = `M0,${h} L0,${base.toFixed(1)}`;
        for (let p = 0; p < peaks; p += 1) {
          const x = (w * (p + 0.5)) / peaks + (rand() - 0.5) * w * 0.12;
          const peakY = base - h * (0.12 + rand() * 0.26);
          d += ` L${x.toFixed(1)},${peakY.toFixed(1)} L${((x + w / (peaks * 2)).toFixed(1))},${base.toFixed(1)}`;
        }
        d += ` L${w},${h} Z`;
        out += `<path d="${d}" fill="${layer === 0 ? deep : ink}" opacity="${(0.96 - layer * 0.08).toFixed(2)}"/>`;
      }
      return out;
    }
    case 'beams': {
      let out = '';
      const angle = -35 + rand() * 70;
      out += `<g transform="rotate(${angle.toFixed(1)} ${w / 2} 0)">`;
      for (let i = 0; i < 4; i += 1) {
        const x = w * (0.1 + i * 0.24);
        out += `<rect x="${x.toFixed(1)}" y="-${(h * 0.2).toFixed(1)}" width="${(w * (0.04 + rand() * 0.07)).toFixed(1)}" height="${(h * 1.4).toFixed(1)}" fill="${i % 2 ? light : mid}" opacity="${(0.06 + rand() * 0.16).toFixed(2)}"/>`;
      }
      out += '</g>';
      for (let i = 0; i < 14; i += 1) {
        out += `<circle cx="${(rand() * w).toFixed(1)}" cy="${(rand() * h * 0.7).toFixed(1)}" r="${(0.8 + rand() * 2.6).toFixed(1)}" fill="${light}" opacity="${(0.15 + rand() * 0.45).toFixed(2)}"/>`;
      }
      return out;
    }
    case 'grid': {
      let out = '';
      const cols = 7;
      const rows = 9;
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const size = (w / cols) * (0.16 + rand() * 0.5);
          const x = (w / cols) * c + (w / cols - size) / 2;
          const y = (h / rows) * r + (h / rows - size) / 2;
          const fade = 1 - r / rows;
          out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${size.toFixed(1)}" height="${size.toFixed(1)}" fill="${rand() > 0.55 ? light : mid}" opacity="${(0.05 + fade * 0.3 * rand()).toFixed(2)}" rx="${(size * 0.08).toFixed(1)}"/>`;
        }
      }
      return out;
    }
    case 'waves':
    default: {
      let out = '';
      for (let i = 0; i < 9; i += 1) {
        const y = h * (0.2 + i * 0.075);
        const amp = h * (0.012 + rand() * 0.03);
        let d = `M0,${y.toFixed(1)}`;
        for (let step = 1; step <= 10; step += 1) {
          const x = (w * step) / 10;
          const yy = y + Math.sin(step * 0.9 + i * 0.7) * amp;
          d += ` L${x.toFixed(1)},${yy.toFixed(1)}`;
        }
        out += `<path d="${d}" fill="none" stroke="${i % 3 === 0 ? light : mid}" stroke-width="${(1 + rand() * 2.4).toFixed(1)}" opacity="${(0.14 + rand() * 0.34).toFixed(2)}"/>`;
      }
      return out;
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Drawing                                                                    */
/* -------------------------------------------------------------------------- */

function defs(palette, seed) {
  return `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0.25" y2="1">
      <stop offset="0" stop-color="${palette.deep}"/>
      <stop offset="0.55" stop-color="${palette.ink}"/>
      <stop offset="1" stop-color="${palette.ink}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${palette.light}" stop-opacity="0.95"/>
      <stop offset="0.45" stop-color="${palette.mid}" stop-opacity="0.42"/>
      <stop offset="1" stop-color="${palette.mid}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vignette" cx="0.5" cy="0.42" r="0.78">
      <stop offset="0.45" stop-color="#000000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.72"/>
    </radialGradient>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.3" stop-color="#000000" stop-opacity="0"/>
      <stop offset="0.72" stop-color="#000000" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.92"/>
    </linearGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="${seed % 1000}" result="noise"/>
      <feColorMatrix type="saturate" values="0" in="noise" result="mono"/>
      <feComponentTransfer in="mono">
        <feFuncA type="linear" slope="0.5"/>
      </feComponentTransfer>
    </filter>
  </defs>`;
}

/**
 * The shared art body: gradient ground, key light, motif, grain, vignette.
 *
 * `motifKind` forces a specific motif — the trailer generator uses that to
 * give every shot in a trailer a different silhouette.
 */
export function artBody(entry, { w, h, seed, withText, motifKind }) {
  const rand = rng(seed);
  const palette = paletteFor(entry);
  const kind = motifKind ?? MOTIFS[Math.floor(rand() * MOTIFS.length) % MOTIFS.length];
  const lightX = w * (0.18 + rand() * 0.64);
  const lightY = h * (0.1 + rand() * 0.34);
  const lightR = w * (0.45 + rand() * 0.4);

  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(entry.title)}">`;
  out += defs(palette, seed);
  out += `<rect width="${w}" height="${h}" fill="url(#sky)"/>`;
  out += `<ellipse cx="${lightX.toFixed(1)}" cy="${lightY.toFixed(1)}" rx="${lightR.toFixed(1)}" ry="${(lightR * 0.9).toFixed(1)}" fill="url(#glow)" opacity="0.75"/>`;
  out += `<g>${motif(kind, rand, palette, w, h)}</g>`;
  out += `<rect width="${w}" height="${h}" fill="url(#vignette)"/>`;
  if (withText) out += `<rect width="${w}" height="${h}" fill="url(#scrim)"/>`;
  out += `<rect width="${w}" height="${h}" filter="url(#grain)" opacity="0.1" style="mix-blend-mode:overlay"/>`;
  return { out, palette, kind };
}

/** Poster — 2:3, with the title set into the plate. */
export function poster(entry) {
  const w = 500;
  const h = 750;
  const seed = hash(entry.slug);
  const { out, palette } = artBody(entry, { w, h, seed, withText: true });

  const pad = 44;
  const maxWidth = w - pad * 2;
  const { size, lines } = layoutTitle(entry.title, maxWidth, { max: 4 });
  const lineHeight = size * 1.06;
  const blockHeight = lines.length * lineHeight;
  const baseY = h - pad;

  let svg = out;
  svg += `<g font-family="Arial, Helvetica, sans-serif" fill="#ffffff">`;
  lines.forEach((line, index) => {
    const y = baseY - blockHeight + lineHeight * index + size * 0.82;
    svg += `<text x="${pad}" y="${y.toFixed(1)}" font-size="${size}" font-weight="800" letter-spacing="-0.5">${esc(line)}</text>`;
  });
  svg += `</g>`;

  // Eyebrow: the year's mark and the first genre.
  const eyebrow = `${entry.year}  ·  ${(entry.genres?.[0] ?? 'Film').toUpperCase()}`;
  svg += `<text x="${pad}" y="${(baseY - blockHeight - 26).toFixed(1)}" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="700" letter-spacing="4.2" fill="${palette.light}" opacity="0.92">${esc(eyebrow)}</text>`;
  svg += `<rect x="${pad}" y="${(baseY - blockHeight - 46).toFixed(1)}" width="58" height="3" fill="${palette.light}" opacity="0.9"/>`;

  // Series marker.
  if (entry.kind === 'series') {
    svg += `<g transform="translate(${pad} ${h - pad + 6})"><rect width="72" height="26" rx="4" fill="#ffffff" opacity="0.14"/><text x="12" y="18" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" letter-spacing="2.4" fill="#ffffff" opacity="0.92">SERIES</text></g>`;
  }

  svg += '</svg>';
  return svg;
}

/** Backdrop — 16:9, no type, so it can sit behind any overlay. */
export function backdrop(entry) {
  const w = 1600;
  const h = 900;
  const seed = hash(entry.slug);
  const { out } = artBody(entry, { w, h, seed, withText: false });
  return `${out}</svg>`;
}

/**
 * Billboard — 16:9 with the title lockup, used behind the homepage hero.
 * The lockup is stacked, centred on the left third, like a film title card.
 */
export function billboard(entry) {
  const w = 1920;
  const h = 1080;
  const seed = hash(entry.slug);
  const { out, palette } = artBody(entry, { w, h, seed, withText: true });

  const maxWidth = w * 0.52;
  const { size, lines } = layoutTitle(entry.title, maxWidth, { max: 3, min: 46 });
  const lineHeight = size * 1.04;
  const blockHeight = lines.length * lineHeight;
  const x = w * 0.075;
  const baseY = h * 0.62;

  let svg = out;
  svg += `<g font-family="Arial, Helvetica, sans-serif" fill="#ffffff" text-anchor="middle">`;
  lines.forEach((line, index) => {
    const y = baseY - blockHeight + lineHeight * index + size * 0.8;
    svg += `<text x="${(x + maxWidth / 2).toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="800" letter-spacing="-1">${esc(line)}</text>`;
  });
  svg += `</g>`;
  svg += `<text x="${(x + maxWidth / 2).toFixed(1)}" y="${(baseY + 34).toFixed(1)}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="700" letter-spacing="7" fill="${palette.light}" opacity="0.9">${esc(`${entry.year}  ·  ${(entry.genres?.[0] ?? 'Film').toUpperCase()}`)}</text>`;
  svg += '</svg>';
  return svg;
}

/** Episode still — 16:9, used by the episode list on a series page. */
export function still(entry, episode) {
  const w = 640;
  const h = 360;
  const seed = hash(`${entry.slug}:${episode.seasonNumber}:${episode.episodeNumber}`);
  const { out, palette } = artBody(entry, { w, h, seed, withText: false });
  let svg = out;
  svg += `<rect x="0" y="${h - 86}" width="${w}" height="86" fill="#000000" opacity="0.55"/>`;
  svg += `<text x="22" y="${h - 34}" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="800" fill="#ffffff">${esc(`S${episode.seasonNumber}E${episode.episodeNumber}`)}</text>`;
  svg += `<text x="22" y="${h - 14}" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="600" fill="${palette.light}" opacity="0.9">${esc(episode.name)}</text>`;
  svg += '</svg>';
  return svg;
}

/* -------------------------------------------------------------------------- */
/*  Trailer shots                                                             */
/* -------------------------------------------------------------------------- */

/**
 * A single trailer frame — 16:9, no type, a different motif from the title's
 * other art.
 *
 * The trailer generator cuts six of these per title and cross-fades them, so
 * each trailer has real visual variety instead of one image on loop.
 */
export function shot(entry, index) {
  const w = 1280;
  const h = 720;
  const seed = hash(`${entry.slug}:shot:${index}`);
  const kind = MOTIFS[(hash(entry.slug) + index * 3) % MOTIFS.length];
  const { out } = artBody(entry, { w, h, seed, withText: false, motifKind: kind });
  return `${out}</svg>`;
}

/** How many shots a trailer is cut from. */
export const SHOT_COUNT = 6;

/* -------------------------------------------------------------------------- */
/*  Run                                                                        */
/* -------------------------------------------------------------------------- */

async function main() {
  const check = process.argv.includes('--check');
  if (!existsSync(CATALOG_FILE)) {
    console.error(`[art] catalog not found: ${path.relative(ROOT, CATALOG_FILE)}`);
    process.exitCode = 1;
    return;
  }
  const catalog = JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(CATALOG_FILE, 'utf8')));
  const entries = catalog.titles ?? [];

  const folders = ['posters', 'backdrops', 'billboards', 'stills'];
  for (const folder of folders) {
    const dir = path.join(ART_DIR, folder);
    if (!check) {
      await rm(dir, { recursive: true, force: true });
      await mkdir(dir, { recursive: true });
    }
  }

  let written = 0;
  let bytes = 0;

  for (const entry of entries) {
    const files = [
      [`posters/${entry.slug}.svg`, poster(entry)],
      [`backdrops/${entry.slug}.svg`, backdrop(entry)],
      [`billboards/${entry.slug}.svg`, billboard(entry)],
    ];
    for (const episode of entry.episodes ?? []) {
      files.push([`stills/${entry.slug}-s${episode.seasonNumber}e${episode.episodeNumber}.svg`, still(entry, episode)]);
    }
    for (const [relative, content] of files) {
      const target = path.join(ART_DIR, relative);
      if (!check) {
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, content, 'utf8');
      }
      written += 1;
      bytes += Buffer.byteLength(content, 'utf8');
    }
  }

  if (!check) {
    const foldersOnDisk = await readdir(ART_DIR);
    console.log(`[art] ${entries.length} titles → ${written} files in ${foldersOnDisk.join(', ')} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
  } else {
    console.log(`[art] would write ${written} files (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
  }
}

// Only generate when this file is run directly — the trailer generator imports
// the drawing functions above and must not trigger a rewrite.
const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch((error) => {
    console.error('[art] failed:', error);
    process.exitCode = 1;
  });
}
