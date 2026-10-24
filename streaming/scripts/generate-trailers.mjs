#!/usr/bin/env node
/**
 * Trailer generator.
 *
 * Cuts a real, playable trailer for every title in the bundled development
 * catalog — no stock footage, no paid clips, no network access, no licence.
 *
 * The trailer is assembled from the catalog's own generated artwork:
 *
 *   1. six "shots" per title are drawn as SVG (see `generate-art.mjs`) and
 *      rasterised to PNG with resvg;
 *   2. ffmpeg cross-fades the shots together with a slow push (Ken Burns) on
 *      each one, then closes on the title card;
 *   3. a quiet ambient chord, derived from the title's own seed, is laid
 *      underneath so the player has a real audio track to show and mix.
 *
 *   node scripts/generate-trailers.mjs            # write everything
 *   node scripts/generate-trailers.mjs --force    # re-cut even if present
 *   node scripts/generate-trailers.mjs --only 1917
 *
 * Output: public/media/trailers/<slug>.mp4
 */

import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import ffmpegPath from 'ffmpeg-static';
import { SHOT_COUNT, billboard, shot } from './generate-art.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOG_FILE = path.join(ROOT, 'src', 'server', 'catalog', 'dev', 'catalog.json');
const OUT_DIR = path.join(ROOT, 'public', 'media', 'trailers');
const TMP_DIR = path.join(os.tmpdir(), 'cinexa-trailers');

/** Seconds per shot, and the length of the cross-fade between two shots. */
const SHOT_SECONDS = 3.6;
const FADE_SECONDS = 0.6;
const CARD_SECONDS = 4;
/** Frames per second of the finished trailer. */
const FPS = 24;
/** Width of the finished trailer. */
const WIDTH = 1280;
const HEIGHT = 720;

/** How many titles to encode at once. */
const CONCURRENCY = Math.max(1, Math.min(6, os.cpus().length - 1));

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

/** Run a command, capturing stdout/stderr. Rejects on a non-zero exit. */
function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(command)} exited with ${code}\n${stderr.trim()}`));
    });
  });
}

/** A deterministic 32-bit hash — the same one the artwork generator uses. */
function hash32(input) {
  let value = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    value ^= input.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/**
 * A short chord for the title's soundtrack.
 *
 * The root is picked from the slug hash and the chord is built from a minor
 * scale, so every trailer has its own key but all of them sit in the same
 * register.
 */
function chordFor(slug) {
  const scale = [220, 246.94, 261.63, 293.66, 329.63, 349.23, 392];
  const root = scale[hash32(slug) % scale.length];
  return [root, root * 1.5, root * 2, root * 2.5];
}

/* -------------------------------------------------------------------------- */
/*  Rasterising                                                               */
/* -------------------------------------------------------------------------- */

/** Draw an SVG string into a PNG buffer at the trailer's resolution. */
function rasterise(svg) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: WIDTH },
    font: { loadSystemFonts: true },
  });
  return resvg.render().asPng();
}

/* -------------------------------------------------------------------------- */
/*  Encoding                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * The zoom/pan applied to one shot.
 *
 * `zoompan` re-samples the frame on every output frame, so a slow push reads
 * as a camera move rather than a slideshow. Consecutive shots push in
 * different directions so the trailer never feels like one long zoom.
 */
function shotFilter(index) {
  const frames = Math.round(SHOT_SECONDS * FPS);
  const centre = 'iw/2-(iw/zoom/2)';
  // Alternate between "push in" and "drift sideways while pushing in".
  const variant = index % 3;
  let x = centre;
  let zoomStep = 0.00055;
  let zoomTop = 1.14;
  if (variant === 1) {
    x = `(iw-iw/zoom)*(${index}/6)*(on/${frames})`;
    zoomStep = 0.00045;
    zoomTop = 1.1;
  } else if (variant === 2) {
    x = `(iw-iw/zoom)*(1-${index}/6)*(on/${frames})`;
    zoomStep = 0.0005;
    zoomTop = 1.12;
  }
  return (
    `[${index}:v]scale=${WIDTH}:${HEIGHT}:flags=lanczos,setsar=1,` +
    `zoompan=z='if(eq(on,0),1.0,min(zoom+${zoomStep},${zoomTop}))':` +
    `x='${x}':y='ih/2-(ih/zoom/2)':d=1:s=${WIDTH}x${HEIGHT}:fps=${FPS},` +
    `trim=duration=${SHOT_SECONDS},setpts=PTS-STARTPTS,` +
    `format=yuv420p[s${index}]`
  );
}

/** The soundtrack source: a quiet chord built from the title's own seed. */
function audioSource(slug, duration) {
  const chord = chordFor(slug);
  const sum = chord
    .map((frequency, index) => `${(0.05 - index * 0.008).toFixed(3)}*sin(2*PI*${frequency.toFixed(2)}*t)`)
    .join('+');
  return `aevalsrc='${sum}':s=44100:d=${duration.toFixed(3)}`;
}

/** Build the ffmpeg argument list for one trailer. */
function buildArgs(frames, outFile, slug) {
  const shotCount = SHOT_COUNT;
  const cardIndex = shotCount;
  const audioIndex = shotCount + 1;
  const duration = shotCount * SHOT_SECONDS + CARD_SECONDS - shotCount * FADE_SECONDS;

  const inputs = [];
  for (let index = 0; index < shotCount; index += 1) {
    inputs.push('-loop', '1', '-framerate', String(FPS), '-t', String(SHOT_SECONDS), '-i', frames[index]);
  }
  inputs.push(
    '-loop', '1', '-framerate', String(FPS), '-t', String(CARD_SECONDS), '-i', frames[cardIndex],
  );
  inputs.push('-f', 'lavfi', '-i', audioSource(slug, duration));

  const filters = [];
  for (let index = 0; index < shotCount; index += 1) filters.push(shotFilter(index));
  filters.push(
    `[${cardIndex}:v]scale=${WIDTH}:${HEIGHT}:flags=lanczos,setsar=1,` +
      `fade=t=in:st=0:d=0.7,fade=t=out:st=${(CARD_SECONDS - 0.9).toFixed(2)}:d=0.9,` +
      `format=yuv420p,trim=duration=${CARD_SECONDS},setpts=PTS-STARTPTS[card]`,
  );

  // Chain the shots together with cross-fades.
  let previous = 's0';
  for (let index = 1; index < shotCount; index += 1) {
    const offset = (index * SHOT_SECONDS - index * FADE_SECONDS).toFixed(3);
    const label = `x${index}`;
    filters.push(
      `[${previous}][s${index}]xfade=transition=fade:duration=${FADE_SECONDS}:offset=${offset}[${label}]`,
    );
    previous = label;
  }
  // …then the title card.
  const finalOffset = (shotCount * SHOT_SECONDS - shotCount * FADE_SECONDS).toFixed(3);
  filters.push(`[${previous}][card]xfade=transition=fade:duration=${FADE_SECONDS}:offset=${finalOffset}[vout]`);

  // The soundtrack: filtered, echoed and faded. Generated by ffmpeg itself, so
  // nothing is sampled from anywhere.
  const fadeOut = Math.max(0, duration - 2.4).toFixed(2);
  filters.push(
    `[${audioIndex}:a]lowpass=f=1400,aecho=0.8:0.85:70\\|140:0.22\\|0.12,` +
      `afade=t=in:st=0:d=1.6,afade=t=out:st=${fadeOut}:d=2.4,` +
      `volume=2.4,aformat=sample_fmts=fltp:channel_layouts=stereo[aout]`,
  );

  return [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    ...inputs,
    '-filter_complex', filters.join(';'),
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '30',
    '-pix_fmt', 'yuv420p',
    '-r', String(FPS),
    '-g', String(FPS * 2),
    '-movflags', '+faststart',
    '-t', duration.toFixed(3),
    outFile,
  ];
}

/* -------------------------------------------------------------------------- */
/*  One title                                                                  */
/* -------------------------------------------------------------------------- */

async function buildTrailer(entry, workDir) {
  const frames = [];
  const svg = [];

  for (let index = 0; index < SHOT_COUNT; index += 1) {
    svg.push(shot(entry, index));
  }
  svg.push(billboard(entry));

  for (let index = 0; index < svg.length; index += 1) {
    const file = path.join(workDir, `f${index}.png`);
    await writeFile(file, rasterise(svg[index]));
    frames.push(file);
  }

  const outFile = path.join(OUT_DIR, `${entry.slug}.mp4`);
  const args = buildArgs(frames, outFile, entry.slug);

  await run(ffmpegPath, args);

  for (const file of frames) await rm(file, { force: true });
  return outFile;
}

/* -------------------------------------------------------------------------- */
/*  Run                                                                        */
/* -------------------------------------------------------------------------- */

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const onlyIndex = args.indexOf('--only');
  const only = onlyIndex >= 0 ? args[onlyIndex + 1] : null;

  if (!ffmpegPath || !existsSync(ffmpegPath)) {
    console.error('[trailers] ffmpeg-static did not provide a binary. Run `npm install` first.');
    process.exitCode = 1;
    return;
  }

  const catalog = JSON.parse(await readFile(CATALOG_FILE, 'utf8'));
  let entries = catalog.titles ?? [];
  if (only) entries = entries.filter((entry) => entry.slug === only);

  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(TMP_DIR, { recursive: true });

  const todo = [];
  for (const entry of entries) {
    const target = path.join(OUT_DIR, `${entry.slug}.mp4`);
    if (!force && existsSync(target)) {
      const info = await stat(target);
      if (info.size > 1024) continue;
    }
    todo.push(entry);
  }

  console.log(
    `[trailers] ${entries.length} titles · ${todo.length} to cut · ${CONCURRENCY} at a time`,
  );
  if (todo.length === 0) {
    await rm(TMP_DIR, { recursive: true, force: true });
    return;
  }

  let done = 0;
  let failed = 0;
  let bytes = 0;
  const queue = [...todo];

  async function worker(workerIndex) {
    const workDir = path.join(TMP_DIR, `w${workerIndex}`);
    await mkdir(workDir, { recursive: true });
    for (;;) {
      const entry = queue.shift();
      if (!entry) break;
      try {
        const file = await buildTrailer(entry, workDir);
        const info = await stat(file);
        bytes += info.size;
        done += 1;
        if (done % 10 === 0 || done === todo.length) {
          console.log(
            `[trailers] ${done}/${todo.length} · ${(bytes / 1024 / 1024).toFixed(1)} MB` +
              (failed ? ` · ${failed} failed` : ''),
          );
        }
      } catch (error) {
        failed += 1;
        console.error(`[trailers] ${entry.slug} failed: ${error.message}`);
      }
    }
    await rm(workDir, { recursive: true, force: true });
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, todo.length) }, (_, index) => worker(index)),
  );

  await rm(TMP_DIR, { recursive: true, force: true });

  const files = (await readdir(OUT_DIR)).filter((name) => name.endsWith('.mp4'));
  console.log(
    `[trailers] done · ${files.length} trailers · ${(bytes / 1024 / 1024).toFixed(1)} MB written`,
  );
  if (failed > 0) {
    console.error(`[trailers] ${failed} title(s) failed.`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('[trailers] failed:', error);
  process.exitCode = 1;
});
