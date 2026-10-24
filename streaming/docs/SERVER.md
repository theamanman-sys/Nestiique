# The streaming server

Everything in this document is about the **server half** of CINEXA: the layer
that sits between a browser and the media origins, and the parts of the
application that make it safe to put on a network.

It is written for an operator who has to run this thing, and for the person who
has to explain to somebody else what it does and does not do.

---

## 1. The shape of a request

```
browser
  │
  ▼
┌──────────────────────────────────────────────┐
│ src/proxy.ts   (Next 16 "Proxy", Node runtime)│
│  · assigns a request id                       │
│  · refuses cross-site writes                  │
│  · refuses oversized bodies                   │
│  · applies the rate-limit policy              │
│  · adds Server-Timing                         │
└──────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────┐
│ route handler  (src/app/api/**/route.ts)      │
│  · session check                              │
│  · zod validation                             │
│  · idempotency (when the client sends a key)  │
│  · the actual work                            │
└──────────────────────────────────────────────┘
  │
  ▼
┌──────────────────────────────────────────────┐
│ outbound                                      │
│  · catalog provider (TMDB / development)      │
│  · media origin (this server's streaming origin)│
└──────────────────────────────────────────────┘
```

The proxy runs before anything else, so a request that should never reach the
application never does. The static assets are excluded from it by the matcher
in `src/proxy.ts`, so images and scripts do not pay for it.

**Every response that passes through the edge carries `x-request-id`.** The same
id appears in the structured logs, so a user can quote it and you can find
their request. Static assets are excluded from the edge by its matcher, so they
do not pay for it.

---

## 2. Refusing cross-site writes

A `POST`, `PUT`, `PATCH` or `DELETE` to any `/api/` route is refused with
`403` when the browser says it came from another site.

The check uses `Sec-Fetch-Site` when the browser sends it (all current
browsers do), and falls back to comparing the `Origin` header with the host
the request arrived on. A request with neither header — a `curl` call, a
server-to-server call — is treated as *unknown* and allowed, because refusing
it would break every legitimate non-browser client.

The rules live in `src/server/security.ts` and are unit tested.

---

## 3. Body limits

`Content-Length` over 64 KiB on a state-changing API request is refused with
`413` before the body is buffered. The application only ever accepts small
JSON documents, so nothing legitimate is lost, and the memory a single request
can take is bounded.

`next.config.ts` additionally caps the body the proxy buffers
(`experimental.proxyClientMaxBodySize: '1mb'`) so a request that does not
declare its length cannot grow without limit either.

---

## 4. Rate limiting

A sliding-window limiter with named policies. A route asks for `"auth"` or
`"write"` instead of inventing numbers at the call site.

| Policy | Limit | Window | Applies to |
| --- | --- | --- | --- |
| `auth` | 60 | 10 min | sign-in, registration, guest sessions, OAuth |
| `write` | 120 | 1 min | anything that changes stored state |
| `read` | 300 | 1 min | read-only API traffic |
| `search` | 120 | 1 min | search, suggestions, catalog discovery |
| `assistant` | 30 | 1 min | the site assistant |
| `stream` | 900 | 1 min | media byte-range requests |

Every limited response carries the standard headers:

```
RateLimit-Limit: 120
RateLimit-Remaining: 117
RateLimit-Reset: 42
Retry-After: 42        (only when the request was refused)
```

`/api/health`, `/api/ready` and `/api/metrics` are never limited — a monitor
must not be locked out by the traffic it is monitoring.

> **Honest limitation.** The counters live in this process's memory. That is
> correct for one server. It is **not** shared between instances, so a
> multi-instance deployment needs a shared limiter in front (nginx
> `limit_req`, a CDN rule, or Redis). `db/schema.sql` ships a
> `rate_limit_buckets` table for that hand-off.

---

## 5. Caching

Catalogue and search responses are the same for every viewer, so they may sit
in a shared cache:

| Response | `Cache-Control` |
| --- | --- |
| `/api/catalog/discover` | `public, max-age=30, s-maxage=60, stale-while-revalidate=300` |
| `/api/catalog/search` | `public, max-age=15, s-maxage=30, stale-while-revalidate=120` |
| `/api/search/suggest` | `public, max-age=10, s-maxage=15, stale-while-revalidate=60` |

Each of them also carries a strong `ETag` (a SHA-256 of the body). A repeat
request with `If-None-Match` gets `304 Not Modified` and no body.

**Nothing personal is ever cached in public.** Library state, settings,
progress, notifications and the session endpoints are `private, no-store`.

---

## 6. Idempotency

A double-clicked button, a retried request or a flaky network can send the
same write twice. The server should apply it once.

A client sends `Idempotency-Key: <value>`. The first request runs and the
answer is remembered; a repeat of the same key replays the stored answer
instead of doing the work again. Keys are scoped per route **and per viewer**,
so two people can use the same key without colliding. Entries expire after 24
hours.

Without a key, nothing changes — the handler simply runs. The client decides
what is worth protecting. The Vote panel is the one that does: a double-click
sends the same key twice and counts once.

> **Honest limitation.** The store is in memory, so it is per instance and it
> disappears on restart. That is the right trade for a self-hosted server; a
> cluster would need a shared table.

---

## 7. Outbound resilience

Every call to a third party (the catalog provider, an HLS playlist) goes
through `src/server/fetch-resilient.ts`:

- a **timeout**, so a hanging origin cannot hang the request;
- **one or more retries** with exponential backoff and *full jitter*, so a
  thundering herd does not become one;
- retries happen **only** on `408`, `425`, `429` and `5xx` — a `404` is an
  answer and is not retried;
- `Retry-After` is honoured when the origin sends it.

---

## 8. The streaming origin

`/api/stream/[id]` is this server's own media endpoint. Playback can be routed
through it — **Settings › Playback › "Play through this server"** — and when it
is, the browser only ever talks to one origin.

### What it does

- **Byte ranges.** `Range: bytes=0-1023` is answered with `206 Partial Content`
  and a correct `Content-Range`. `Accept-Ranges: bytes` is always advertised.
  `bytes=1024-` and `bytes=-500` (a suffix range) are understood too.
- **Origins that ignore `Range`.** If the origin answers `200` to a range
  request, a file small enough to hold in memory (32 MiB) is sliced here
  instead of pretending the range was honoured.
- **HLS rewriting.** Every playlist that passes through the server is
  rewritten so its URIs point back here. That includes the *nested* variant
  playlists inside a master playlist — otherwise the browser would follow them
  back to the media origin halfway through and half the stream would leave the
  server.
- **Streaming, not buffering.** Media bytes are piped through. A slow origin
  must not make the server hold a whole segment in memory, and the player sees
  the first bytes as soon as they arrive.
- **An idle guard.** If the origin sends nothing for 30 seconds the transfer is
  abandoned and the socket is released, instead of hanging forever.

### What keeps it honest

- A **signed-in profile is required**. An anonymous request gets `401`.
- The target is **always resolved from the media manifest**. A client can never
  name a URL for the server to fetch.
- A segment URL that arrives from a rewritten playlist is only fetched when its
  origin is one the manifest already allows (`isAllowedMediaUrl`). Anything
  else is refused with `403` — without this the endpoint would be an open proxy
  for the whole internet.
- The origin's address **never reaches the client**.

### What it does not do

- **No DASH.** A DASH source is refused with `415` and an explanation.
- **No transcoding.** The bytes are the origin's bytes.
- **No DRM.** Nothing here decrypts, circumvents or impersonates a licence.

---

## 9. Observability

### Logs

`src/server/observability.ts` writes one JSON object per line:

```json
{"ts":"2026-10-21T17:16:06.440Z","level":"info","event":"process.lifecycle_ready","housekeepingMs":1800000}
```

Levels are `debug`, `info`, `warn`, `error`. Every line has a timestamp, a
level and an event name.

### Metrics

`/api/metrics` returns Prometheus text format:

```
# TYPE http_requests_total counter
http_requests_total{route="/api/catalog/discover"} 42
```

Counters, histograms and the edge timings are exported. Set
`CINEXA_METRICS_TOKEN` to require a bearer token — leave it unset only on a
private network.

### Readiness

`/api/ready` answers the question a load balancer asks: *should this instance
receive traffic?* It returns `503` only when the instance genuinely cannot
serve — the datastore cannot be read, or there is no playable media. A slow
catalog provider is reported as degraded, not as a failure, because the
bundled catalogue still works.

It also reports the **transport**: whether the request arrived over TLS, which
decides how strong the session cookie can be.

### The Problems panel

The crack menu's Problems tab shows the same live checks, plus what this
process has done since it started: uptime, requests served, media served,
requests refused, upstream errors and the busiest routes.

---

## 10. Lifecycle

`src/instrumentation.ts` registers:

- the start-up log line, and a housekeeping sweep every 30 minutes that removes
  expired sessions;
- `onRequestError`, so a failed request is logged with its request id instead
  of vanishing.

`src/server/lifecycle.ts` installs the handlers for `uncaughtException` and
`unhandledRejection`: the process logs them and exits, rather than continuing
in a state nobody has checked.

---

## 11. Security headers and cookies

`next.config.ts` sets, for every response:

| Header | Value |
| --- | --- |
| `Content-Security-Policy` | see below |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `SAMEORIGIN` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-DNS-Prefetch-Control` | `off` |
| `Permissions-Policy` | camera, microphone, geolocation, payment, usb all off |
| `Strict-Transport-Security` | production builds only |

```
default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none';
form-action 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://image.tmdb.org; media-src 'self' data: blob: https:;
connect-src 'self' https:; font-src 'self' data:; manifest-src 'self'; worker-src 'self' blob:
```

Two parts of that policy are deliberate:

- `script-src` allows `'unsafe-inline'` because Next.js ships its hydration
  payload as inline scripts. A nonce-based policy would force every page to be
  rendered dynamically. If you need the stricter version, generate a nonce in
  `src/proxy.ts`, put it in the header, and pass it to the pages.
- `media-src` and `connect-src` allow `https:` because the media manifest points
  at licensed origins that change per deployment, and **hls.js loads segments
  with `XMLHttpRequest`**, which is `connect-src`, not `media-src`.

### Session cookies

The session cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, and:

- over **HTTPS** it is `Secure` and uses the `__Host-` prefix, which a browser
  only accepts for a `Secure`, `Path=/` cookie with no `Domain`. Another site —
  or a subdomain that has been taken over — then cannot write a session cookie
  for this one;
- over **plain HTTP** the prefix is dropped, because a browser would simply
  refuse the cookie and nobody could sign in.

The choice is made per request from the forwarding headers, so the same build
works behind a TLS-terminating reverse proxy and on a bare LAN address. Put
TLS in front of this server before you put it on the internet.

---

## 12. Configuration

| Variable | Effect |
| --- | --- |
| `CINEXA_SESSION_SECRET` | Signs sessions. Without it the secret is ephemeral and a restart signs everyone out. |
| `CINEXA_DATA_DIR` | Where the development datastore keeps its JSON file. |
| `CINEXA_MEDIA_MANIFEST` | Path to the media manifest. See [`MEDIA_MANIFEST.md`](MEDIA_MANIFEST.md). |
| `CINEXA_MEDIA_PROXY_ORIGINS` | Extra origins the streaming origin may fetch from, comma separated. |
| `CINEXA_METRICS_TOKEN` | Bearer token required by `/api/metrics`. |
| `CINEXA_TRUST_PROXY` | Trust `X-Forwarded-For` for the client address. |
| `CINEXA_PUBLIC_URL` | The public address of this deployment. |
| `CINEXA_ALLOWED_ORIGINS` | Origins allowed to receive the OAuth callback. |
| `TMDB_API_KEY` / `TMDB_API_TOKEN` | Live catalogue metadata. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Enables Google sign-in. |
| `CINEXA_UPDATE_FEED_URL` | Update panel checks this channel. |
| `CINEXA_ASSISTANT_API_KEY` | Lets a hosted model reword the retrieved answer. |

Everything is optional. The defaults run the whole application.

---

## 13. Behind a reverse proxy

```nginx
server {
  listen 443 ssl http2;
  server_name cinexa.example.com;

  ssl_certificate     /etc/letsencrypt/live/cinexa.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/cinexa.example.com/privkey.pem;

  # The proxy reads the client address and the scheme from these.
  proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-Host  $host;

  # Media is proxied byte for byte; do not buffer it.
  proxy_buffering off;
  proxy_request_buffering off;
  client_max_body_size 1m;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
  }
}
```

`X-Forwarded-Proto` is what makes the session cookie `Secure` and
`__Host-`-prefixed. `CINEXA_TRUST_PROXY=true` makes the rate limiter count the
real client address instead of the proxy's.

---

## 14. Honest limitations

- **Rate limiting and idempotency are per process.** One server: correct.
  Several: you need a shared backend.
- **The limiter counts by address.** A whole office behind one NAT shares one
  bucket.
- **No transcoding, no adaptive bitrate generation.** The player adapts among
  the renditions the origin already publishes.
- **No DRM, and nothing that pretends otherwise.**
- **The streaming origin does not cache media bytes** beyond the origin's own
  caching headers. A CDN in front of the origin does that job better.
- **The playlist cache is 30 seconds and private.** A shared cache would need
  the playlists to be keyed per viewer.
- **The idle guard is 30 seconds of silence.** A pathologically slow origin
  that sends one byte every 29 seconds will keep the connection open.
- **`Server-Timing` describes this server, not the origin.** The upstream
  timings are separate counters.
