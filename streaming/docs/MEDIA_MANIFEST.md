# Media manifest

The manifest is the list of media **this deployment is licensed to play or
download**. A title is only playable when its id appears here.

This separation is deliberate and is the single most important architectural
idea in the project:

> A metadata API describes films. It does not grant the right to stream them.

TMDB (or the development catalog) can list ten thousand films. If playback
resolved against that list, the product would be claiming to stream films it has
no rights to. So `TitleDetails.availability` is computed from the manifest, and
titles with no entry render a **disabled** Play button with the reason.

---

## Format

```jsonc
{
  "version": 1,
  "sources": [
    {
      "id": "bbb-hls",                    // unique within the manifest
      "titleId": "tmdb:movie:603",        // <provider>:<movie|series>:<externalId>
      "kind": "movie",
      "label": "Streaming (HLS)",         // shown to the viewer
      "url": "https://example/master.m3u8",
      "mimeType": "application/vnd.apple.mpegurl",
      "container": "hls",                 // hls | dash | mp4 | webm
      "license": "Licensed to you until 2027-01-01",
      "licenseUrl": "https://example.com/rights",
      "downloadable": false,
      "durationSeconds": null,            // null = the player reads it

      // Optional, for series.
      "seasonNumber": null,
      "episodeNumber": null,
      "episodeName": null,

      // Optional muted preview for the homepage hero.
      "preview": {
        "url": "https://example/preview.mp4",
        "mimeType": "video/mp4",
        "license": "Trailer rights note",
        "licenseUrl": null
      },

      // Optional credits/intro window for the Skip Intro button.
      "intro": { "start": 0, "end": 8 },

      // Optional downloadable files.
      "renditions": [
        {
          "id": "bbb-1080",
          "label": "Feature · 1080p",
          "url": "https://example/feature-1080.mp4",
          "mimeType": "video/mp4",
          "height": 1080
        }
      ],

      "subtitles": [
        { "lang": "en", "label": "English", "url": "https://example/en.vtt", "kind": "vtt" }
      ],
      "audioTracks": [
        { "lang": "ja", "label": "Japanese", "groupId": "ja", "name": "Original" }
      ]
    }
  ]
}
```

Point the app at it with `CINEXA_MEDIA_MANIFEST=/absolute/path/to/manifest.json`.
It is validated with zod at startup; a malformed file is logged and the bundled
defaults are used rather than crashing the app.

## Matching titles to ids

Every title id in the app is `<provider>:<kind>:<externalId>`:

- TMDB movie → `tmdb:movie:603`
- TMDB series → `tmdb:series:1396`
- development catalog → `dev:movie:big-buck-bunny`

The id is visible in the URL of any title page, so you can copy it straight from
the address bar.

## Multiple sources for one title

Supply several entries with the same `titleId`. The player shows a source
switcher; the first playable entry becomes the default.

```jsonc
{ "titleId": "tmdb:movie:603", "container": "hls",  "downloadable": false, "renditions": [] },
{ "titleId": "tmdb:movie:603", "container": "mp4",  "downloadable": true,
  "renditions": [{ "id": "r-1080", "label": "1080p", "url": "…", "height": 1080 }] }
```

This is how the bundled sample works: an HLS stream for playback and a
progressive file for downloads, from the same title.

## What the UI derives from this file

Nothing in the download dialog is invented:

| UI element | Source of truth |
| --- | --- |
| Quality labels | `renditions[].label` and `.height` |
| File size | a `HEAD` request; shown as "Size not reported by the server" when the origin withholds `Content-Length` |
| Destination | `showSaveFilePicker` support, else OPFS, else the browser |
| Download button state | `renditions.length > 0` — otherwise disabled with the reason |
| Licence line | `license` / `licenseUrl`, always shown |
| Skip Intro button | `intro` — the button does not exist without it |

## Container support

| Container | Playback | Download |
| --- | --- | --- |
| `hls` | hls.js, or native HLS on Safari | No — a playlist is not a single file |
| `mp4` / `webm` | native | Yes |
| `dash` | **Not supported in this build** — the player says so explicitly | No |

MPEG-DASH support would mean adding `dash.js`. It is not wired up, and the player
reports that rather than showing a broken screen. Add an HLS rendition for any
title you want playable today.

## What a manifest must not do

- List media you do not hold the rights to.
- Promise DRM or FairPlay protection this application does not implement.
- Mark an HLS stream `downloadable: true` — the bytes are segments, and a web
  page cannot turn them into one file you keep.

## Bundled defaults

With no `CINEXA_MEDIA_MANIFEST` set, the app ships in-house generated trailers
for every title in the bundled development catalog, cut from each title's own
artwork and served from `public/media/trailers`. They are labelled as trailers
and are used strictly for development; the product only claims what is present.
