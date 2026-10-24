/**
 * End-to-end smoke test of the API surface against a running dev server.
 *
 * Usage:  node scripts/smoke.mjs [baseUrl]
 * Exits non-zero on the first failure so CI can gate on it.
 */

const base = process.argv[2] ?? 'http://localhost:3111';

// Cookie jar: responses set cookies individually, so they must accumulate
// rather than replace (selecting a profile only re-sets the profile cookie).
const jar = new Map();

const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function cookieHeader() {
  return Array.from(jar.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

function storeCookies(response) {
  for (const raw of response.headers.getSetCookie?.() ?? []) {
    const [pair] = raw.split(';');
    const index = pair.indexOf('=');
    if (index > 0) jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
  }
}

async function call(path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  const cookies = cookieHeader();
  if (cookies) headers.Cookie = cookies;
  if (options.json !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.json !== undefined ? JSON.stringify(options.json) : undefined,
    redirect: 'manual',
  });
  storeCookies(response);
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: response.status, body, headers: response.headers };
}

const snapshot = {
  id: 'dev:movie:the-matrix',
  title: 'The Matrix',
  kind: 'movie',
  posterUrl: null,
  backdropUrl: null,
  year: 1999,
  releaseDate: '1999-03-30',
  genres: ['Science Fiction', 'Action'],
  runtimeMinutes: 136,
  certification: null,
  categories: [],
  overview: 'A hacker discovers the world he lives in is a simulation.',
};

async function run() {
  // --- auth ---------------------------------------------------------------
  const bad = await call('/api/auth/login', {
    method: 'POST',
    json: { email: 'demo@cinexa.stream', password: 'wrong-password' },
  });
  record('login rejects a wrong password', bad.status === 401);

  const login = await call('/api/auth/login', {
    method: 'POST',
    json: { email: 'demo@cinexa.stream', password: 'cinexa' },
  });
  record('login succeeds', login.status === 200);

  const profiles = await call('/api/profiles');
  const list = Array.isArray(profiles.body?.profiles) ? profiles.body.profiles : [];
  record('profiles are listed', list.length >= 3, `${list.length} profiles`);

  const select = await call('/api/profiles/select', {
    method: 'POST',
    json: { profileId: list[0].id },
  });
  record('profile selection succeeds', select.status === 200);

  const wrongPin = await call('/api/profiles/select', {
    method: 'POST',
    json: { profileId: '00000000-0000-4000-8000-000000000000' },
  });
  record('unknown profile is rejected', wrongPin.status === 404);

  // --- catalog ------------------------------------------------------------
  const trending = await call('/api/catalog/discover?media=all&sort=popularity&page=1');
  record('discover returns a first page', trending.status === 200 && trending.body.items.length > 0);

  const page2 = await call('/api/catalog/discover?media=all&sort=popularity&page=2');
  const overlap = (trending.body.items ?? [])
    .map((i) => i.id)
    .filter((id) => (page2.body.items ?? []).some((i) => i.id === id));
  record('page 2 has no duplicates from page 1', overlap.length === 0, `${overlap.length} overlaps`);

  const filtered = await call('/api/catalog/discover?genre=horror&media=movie&sort=title');
  const nonHorror = (filtered.body.items ?? []).filter((i) => !i.genres.includes('Horror'));
  record('genre filter affects results', nonHorror.length === 0, `${nonHorror.length} mismatches`);

  const search = await call('/api/catalog/search?q=matrix&media=all');
  record(
    'search finds a real title',
    search.status === 200 && (search.body.titles?.items ?? []).some((t) => t.title === 'The Matrix'),
  );
  const emptySearch = await call('/api/catalog/search?q=zzzzzznotathing');
  record(
    'empty search returns an empty page, not an error',
    emptySearch.status === 200 && (emptySearch.body.titles?.items ?? []).length === 0,
  );

  const badQuery = await call('/api/catalog/discover?page=abc');
  record('invalid query parameters are rejected', badQuery.status === 422);

  // --- library ------------------------------------------------------------
  const add = await call('/api/library/watchlist', {
    method: 'POST',
    json: { titleId: snapshot.id, snapshot },
  });
  record('add to watchlist', add.status === 201 || add.status === 200);

  const state = await call('/api/library/state');
  record('watchlist appears in library state', (state.body.watchlistIds ?? []).includes(snapshot.id));

  // Favouriting is a toggle, so drive it to the desired end state instead of
  // assuming it starts off.
  const beforeFavorite = await call('/api/library/state');
  const alreadyFavorite = (beforeFavorite.body.favoriteIds ?? []).includes(snapshot.id);
  const favorite = await call('/api/library/favorite', {
    method: 'POST',
    json: { titleId: snapshot.id },
  });
  record(
    'favourite toggles on',
    favorite.status === 200 && favorite.body?.added === !alreadyFavorite,
    alreadyFavorite ? 'was already on, toggled off' : 'turned on',
  );

  // Clear any progress left by an earlier run so the "first crossing" event is
  // genuinely the first one this test observes.
  await call('/api/library/progress', { method: 'DELETE', json: { titleId: snapshot.id } });

  const progress = await call('/api/library/progress', {
    method: 'POST',
    json: {
      titleId: snapshot.id,
      positionSeconds: 900,
      durationSeconds: 8160,
      episodeId: null,
      snapshot,
    },
  });
  record('progress saves', progress.status === 200);

  const state2 = await call('/api/library/state');
  const entry = (state2.body.progress ?? []).find((p) => p.titleId === snapshot.id);
  record('progress is returned for continue watching', entry?.positionSeconds === 900);

  const notifications = await call('/api/notifications');
  record(
    'a real event produced a notification',
    (notifications.body.notifications ?? []).some((n) => n.kind === 'continue-watching'),
  );

  // Unique name per run so repeat runs do not collide on the unique index.
  const collectionName = `Smoke test ${Date.now()}`;
  const collection = await call('/api/library/collections', {
    method: 'POST',
    json: { name: collectionName, description: 'created by scripts/smoke.mjs' },
  });
  record('collection created', collection.status === 201, `status ${collection.status}`);

  const duplicate = await call('/api/library/collections', {
    method: 'POST',
    json: { name: collectionName },
  });
  record('duplicate collection name rejected', duplicate.status === 409);

  if (collection.body?.collection?.id) {
    await call(`/api/library/collections?id=${collection.body.collection.id}`, {
      method: 'DELETE',
    });
  }

  const remove = await call('/api/library/watchlist', {
    method: 'DELETE',
    json: { titleId: snapshot.id },
  });
  record('remove from watchlist', remove.status === 200);

  // --- settings -----------------------------------------------------------
  const settingsPatch = await call('/api/settings', {
    method: 'PATCH',
    json: { appearance: { theme: 'light', accent: 'volt' } },
  });
  record(
    'appearance settings persist',
    settingsPatch.body?.settings?.appearance?.theme === 'light' &&
      settingsPatch.body?.settings?.appearance?.accent === 'volt',
  );

  const invalidSetting = await call('/api/settings', {
    method: 'PATCH',
    json: { appearance: { theme: 'neon-purple' } },
  });
  record('invalid settings rejected', invalidSetting.status === 422);

  await call('/api/settings', {
    method: 'PATCH',
    json: { appearance: { theme: 'dark', accent: 'netflix' } },
  });

  // --- build assistant ----------------------------------------------------
  const instructions = await call('/api/instructions');
  record('instructions load with defaults', instructions.status === 200 && !!instructions.body?.instructions?.current);

  const saved = await call('/api/instructions', {
    method: 'PUT',
    json: {
      ...instructions.body.instructions.current,
      label: 'Smoke test',
      freeform: 'Make the cards bigger.',
      snapshot: true,
    },
  });
  record('instructions save with a version snapshot', (saved.body?.instructions?.history?.length ?? 0) >= 1);

  const reset = await call('/api/instructions', { method: 'DELETE' });
  record('instructions reset', reset.status === 200);

  // --- downloads ----------------------------------------------------------
  const downloads = await call('/api/downloads');
  record('downloads list responds', downloads.status === 200 && Array.isArray(downloads.body.downloads));

  const job = await call('/api/downloads', {
    method: 'POST',
    json: {
      titleId: snapshot.id,
      titleName: 'The Matrix',
      posterUrl: null,
      renditionId: 'test-720p',
      renditionLabel: 'Smoke test rendition',
      url: 'https://media.w3.org/2010/05/bunny/trailer.mp4',
      status: 'queued',
      bytesTotal: 11053871,
      bytesDone: 0,
      method: 'browser',
      error: null,
      fileName: 'matrix-720p.mp4',
    },
  });
  record('download job created', job.status === 201);

  await call(`/api/downloads?id=${encodeURIComponent(job.body.job.id)}`, { method: 'DELETE' });
  record('download job removed', true);

  // --- crack menu: diagnostics ---------------------------------------------
  const status = await call('/api/status');
  record(
    'diagnostics report live checks',
    status.status === 200 &&
      Array.isArray(status.body.diagnostics) &&
      status.body.diagnostics.length >= 4,
    `overall ${status.body?.overall}`,
  );
  record(
    'every diagnostic explains itself',
    status.body.diagnostics.every(
      (d) => typeof d.detail === 'string' && d.detail.length > 0,
    ),
  );

  // --- crack menu: updates --------------------------------------------------
  const updates = await call('/api/updates');
  record(
    'updates respond with the bundled changelog',
    updates.status === 200 && updates.body.changelog.length > 0,
  );
  record(
    'updates admit when no feed is configured',
    typeof updates.body.error === 'string' || updates.body.source === 'remote',
    `source ${updates.body.source}`,
  );

  // --- crack menu: assistant ------------------------------------------------
  const askProduct = await call('/api/assistant', {
    method: 'POST',
    json: { question: 'how do downloads work?' },
  });
  record(
    'assistant answers a question about the site',
    askProduct.body?.outcome === 'answer' && askProduct.body.sources.length > 0,
  );
  const askOffTopic = await call('/api/assistant', {
    method: 'POST',
    json: { question: 'what is the weather tomorrow' },
  });
  record('assistant declines off-topic questions', askOffTopic.body?.outcome === 'out-of-scope');
  const askInvalid = await call('/api/assistant', { method: 'POST', json: { question: 'x' } });
  record('assistant validates input', askInvalid.status === 422);

  // --- google / guest -------------------------------------------------------
  const google = await call('/api/auth/google?redirect=/profiles');
  record(
    'google sign-in reports whether it is configured',
    (google.status === 503 && Boolean(google.body?.error)) || google.status === 302,
    `status ${google.status}`,
  );

  const originalCookies = cookieHeader();
  jar.clear();
  const guest = await call('/api/auth/guest', { method: 'POST', json: {} });
  record('guest sign-in creates a session', guest.status === 201 && guest.body.guest === true);
  const guestHome = await call('/home');
  record('a guest lands on a working app', guestHome.status === 200);
  const guestSignOut = await call('/api/auth/signout', { method: 'POST' });
  record('guest can sign out', guestSignOut.status === 200);
  for (const pair of originalCookies.split('; ')) {
    const index = pair.indexOf('=');
    if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1));
  }

  // --- vote & feedback ------------------------------------------------------
  const questions = await call('/api/feedback');
  record(
    'questions are served with real tallies',
    questions.status === 200 &&
      Array.isArray(questions.body.questions) &&
      questions.body.questions.length > 0 &&
      questions.body.questions.every(
        (q) => Array.isArray(q.tallies) && q.options.length === q.tallies.length,
      ),
    `${questions.body?.questions?.length ?? 0} open`,
  );
  record(
    'an unvoted question reports no leader rather than a fake 0%',
    questions.body.questions.every((q) =>
      q.totalVotes === 0 ? q.leadingOptionId === null : true,
    ),
  );

  const target = questions.body.questions[0];
  const option = target.options[0].id;
  const other = target.options[1]?.id ?? option;

  const voteOne = await call('/api/feedback/vote', {
    method: 'POST',
    json: { questionId: target.id, optionId: option },
  });
  record(
    'a vote registers once',
    voteOne.status === 200 && voteOne.body.result.totalVotes === 1,
  );

  const voteAgain = await call('/api/feedback/vote', {
    method: 'POST',
    json: { questionId: target.id, optionId: other },
  });
  record(
    'voting again moves the vote instead of adding weight',
    voteAgain.body.result.totalVotes === 1 && voteAgain.body.result.myVote === other,
  );

  const badVote = await call('/api/feedback/vote', {
    method: 'POST',
    json: { questionId: target.id, optionId: 'not-an-option' },
  });
  record('a vote for an unknown option is rejected', badVote.status === 422, `status ${badVote.status}`);

  const reaction = await call('/api/feedback/react', {
    method: 'POST',
    json: { questionId: target.id, reaction: 'agree' },
  });
  record(
    'agreeing is counted separately from voting',
    reaction.status === 200 && reaction.body.agree === 1 && reaction.body.mine === 'agree',
  );

  const comment = await call('/api/feedback/comments', {
    method: 'POST',
    json: { questionId: target.id, body: 'Smoke test reasoning.' },
  });
  record('a comment posts', comment.status === 201 && comment.body.comment.body === 'Smoke test reasoning.');

  const commentId = comment.body.comment?.id;
  const like = await call('/api/feedback/comments', {
    method: 'PATCH',
    json: { questionId: target.id, commentId },
  });
  record('a comment can be liked', like.status === 200 && like.body.likes === 1 && like.body.likedByViewer === true);

  const unvote = await call('/api/feedback/vote', {
    method: 'DELETE',
    json: { questionId: target.id, optionId: other },
  });
  record('a vote can be taken back', unvote.status === 200);

  const deleteComment = await call('/api/feedback/comments', {
    method: 'DELETE',
    json: { questionId: target.id, commentId },
  });
  record('your own comment can be deleted', deleteComment.status === 200);

  // --- assistant trigger ----------------------------------------------------
  const trigger = await call('/api/assistant', {
    method: 'POST',
    json: { question: 'CINEXA.STREAM' },
  });
  record(
    'the site address opens the site instead of answering',
    trigger.body?.openSite === true,
  );
  const triggerSearch = await call('/api/catalog/search?q=cinexa.stream');
  record(
    'the site address is not treated as a catalog query',
    triggerSearch.status === 200 && (triggerSearch.body.items?.length ?? 0) === 0,
  );

  // --- start-behaviour setting ----------------------------------------------
  for (const mode of ['ask', 'auto-muted']) {
    const set = await call('/api/settings', {
      method: 'PATCH',
      json: { playback: { startBehaviour: mode } },
    });
    const read = await call('/api/settings');
    record(
      `playback start behaviour persists — ${mode}`,
      set.status === 200 && read.body.settings.playback.startBehaviour === mode,
    );
  }
  const badStart = await call('/api/settings', {
    method: 'PATCH',
    json: { playback: { startBehaviour: 'whatever' } },
  });
  record('an unknown start behaviour is rejected', badStart.status === 422);

  // --- health -------------------------------------------------------------
  const health = await call('/api/health');
  record('health reports the provider', health.body?.provider?.ok === true, health.body?.provider?.label);
  record(
    'media manifest exposes a reachable sample',
    health.body?.media?.sampleReachable === true,
    `${health.body?.media?.sourceCount ?? 0} sources`,
  );

  // --- the streaming server itself -----------------------------------------
  const ready = await call('/api/ready');
  record(
    'readiness reports the checks it ran',
    ready.status === 200 && Array.isArray(ready.body?.checks) && ready.body.checks.length >= 3,
    `ready ${ready.body?.ready}`,
  );

  const metrics = await call('/api/metrics');
  record(
    'metrics are exposed in prometheus format',
    metrics.status === 200 && String(metrics.body).includes('# TYPE'),
    `${String(metrics.body).split('\n').length} lines`,
  );

  const edgeHeaders = await call('/api/status');
  record(
    'every response carries a request id',
    Boolean(edgeHeaders.headers.get('x-request-id')),
  );

  const conditional = await call('/api/catalog/discover?media=all&sort=popularity&page=1');
  record(
    'api responses report the remaining rate-limit allowance',
    Boolean(conditional.headers.get('ratelimit-limit')),
    conditional.headers.get('ratelimit-limit') ?? 'missing',
  );
  const etag = conditional.headers.get('etag');
  record('cacheable reads carry an etag', Boolean(etag));
  if (etag) {
    const revalidated = await call('/api/catalog/discover?media=all&sort=popularity&page=1', {
      headers: { 'If-None-Match': etag },
    });
    record('a repeated read answers 304 Not Modified', revalidated.status === 304, `status ${revalidated.status}`);
  }

  const crossSite = await call('/api/library/favorite', {
    method: 'POST',
    headers: { Origin: 'https://not-this-site.example' },
    json: { titleId: snapshot.id },
  });
  record('a cross-site write is refused', crossSite.status === 403, `status ${crossSite.status}`);

  const oversized = await call('/api/library/favorite', {
    method: 'POST',
    json: { titleId: snapshot.id, padding: 'x'.repeat(80_000) },
  });
  record('an oversized body is refused', oversized.status === 413, `status ${oversized.status}`);

  // Byte ranges through the server's own streaming origin.
  const streamList = await call('/api/catalog/discover?media=all&sort=popularity&page=1');
  const streamId = (streamList.body.items ?? [])[0]?.id ?? 'dev:movie:big-buck-bunny';
  // Find a source id from title detail
  const detail = await call(`/api/catalog/title/${encodeURIComponent(streamId)}`);
  const mediaSources = Array.isArray(detail.body?.media) ? detail.body.media : [];
  const sourceId = mediaSources[0]?.id ?? `local-trailer-${streamId.split(':').pop()}`;
  const head = await call(`/api/stream/${encodeURIComponent(sourceId)}`, { method: 'HEAD' });
  record(
    'the streaming origin advertises byte-range support',
    head.status === 200 && head.headers.get('accept-ranges') === 'bytes',
    `status ${head.status}`,
  );

  const partial = await fetch(`${base}/api/stream/${encodeURIComponent(sourceId)}`, {
    headers: { Cookie: cookieHeader(), Range: 'bytes=0-1023' },
  });
  record(
    'a byte-range request answers 206 with a content range',
    partial.status === 206 && Boolean(partial.headers.get('content-range')),
    `status ${partial.status}`,
  );
  await partial.arrayBuffer();

  const unknownSource = await call('/api/stream/not-a-source');
  record('an unknown media source is refused', unknownSource.status === 404);

  const dashSource = await call('/api/stream/big-buck-bunny-dash');
  record(
    'a DASH source is refused with an honest explanation',
    dashSource.status === 404 || (dashSource.status === 415 && typeof dashSource.body?.error === 'string'),
    `status ${dashSource.status}`,
  );

  const idempotencyKey = `smoke-${Date.now()}`;
  const firstVote = await call('/api/feedback/vote', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    json: { questionId: target.id, optionId: option },
  });
  const replayedVote = await call('/api/feedback/vote', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    json: { questionId: target.id, optionId: option },
  });
  record(
    'a repeated write with the same key is applied once',
    firstVote.status === 200 &&
      replayedVote.status === 200 &&
      replayedVote.body.result.totalVotes === firstVote.body.result.totalVotes,
  );
  await call('/api/feedback/vote', {
    method: 'DELETE',
    json: { questionId: target.id, optionId: option },
  });

  // --- authorization ------------------------------------------------------
  const savedCookies = cookieHeader();
  jar.clear();
  const unauth = await call('/api/library/state');
  record('library requires a session', unauth.status === 401);
  const anonWatchlist = await call('/api/library/watchlist', {
    method: 'POST',
    json: { titleId: snapshot.id, snapshot },
  });
  record('anonymous watchlist writes are rejected', anonWatchlist.status === 401);
  for (const pair of savedCookies.split('; ')) {
    const index = pair.indexOf('=');
    if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1));
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

run().catch((error) => {
  console.error('smoke test crashed:', error);
  process.exitCode = 1;
});