const assert = require('node:assert/strict');
const test = require('node:test');
const { harness } = require('./spotdeck.test.cjs');

const cooldownKey = 'spotdeck.spotifyRetryUntil';
const delayKey = 'spotdeck.spotifyRetryDelay';
const sourceKey = 'spotdeck.spotifyRetrySource';
const incidentEnd = Date.parse('2026-12-01T20:06:44Z');
const duringIncident = Date.parse('2026-12-01T12:00:00Z');
const later = Date.parse('2026-12-02T03:00:00Z');

function limitedResponse(response, header) {
  return { ...response(null, 429), headers: new Headers(header === null ? {} : { 'Retry-After': header }) };
}

function spotifyTest({ epoch = later, savedUntil, savedDelay, savedSource, initialStatus = 200, limitHeader = '31002', intercept } = {}) {
  let status = initialStatus;
  let track = 'Erster Titel';
  let h;
  const NativeDate = Date;
  class TestDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [TestDate.now()])); }
    static now() { return epoch + (h?.context.performance.now() ?? 0); }
  }
  const storage = {};
  if (savedUntil !== undefined) storage[cooldownKey] = savedUntil;
  if (savedDelay !== undefined) storage[delayKey] = savedDelay;
  if (savedSource !== undefined) storage[sourceKey] = savedSource;
  // The harness captures Date as it boots its own JavaScript context.
  try {
    globalThis.Date = TestDate;
    h = harness({
      session: true,
      preferences: { season: 'off', ambient: false, surprises: false, tempoLookup: false },
      storage,
      fetcher: async (url, options, response) => {
        const { hostname, pathname } = new URL(url);
        if (hostname === 'accounts.spotify.com' && pathname === '/api/token') {
          return response({ access_token: 'TEST_RENEWED', expires_in: 3600 });
        }
        if (hostname !== 'api.spotify.com') return response(null, 204);
        const intercepted = intercept?.(response);
        if (intercepted) return intercepted;
        if (status === 429) return limitedResponse(response, limitHeader);
        if (pathname === '/v1/me/player' && (!options.method || options.method === 'GET')) {
          return response({
            is_playing: true, progress_ms: 10000,
            device: { id: 'speaker', name: 'Testlautsprecher' },
            item: { id: track === 'Erster Titel' ? 'first-song' : 'next-song', type: 'track', name: track, duration_ms: 90000, album: { images: [] }, artists: [] },
          });
        }
        if (pathname === '/v1/me/player/devices') return response({ devices: [] });
        if (pathname === '/v1/me/library/contains') return response([false]);
        return response(null, 204);
      },
    });
  } finally {
    globalThis.Date = NativeDate;
  }
  Object.assign(h.context, { Headers, Response });
  const requests = () => h.requests.filter(request => new URL(request.url).hostname.endsWith('.spotify.com'));
  const playerRequests = () => requests().filter(request => new URL(request.url).pathname === '/v1/me/player');
  const advance = async ms => { h.step(ms, ms); await h.flush(); };
  return {
    h, epoch, requests, playerRequests, advance,
    get notice() { return h.nodes.get('spotifySyncNotice'); },
    get deadline() { return Number(h.store.get(cooldownKey)); },
    get delay() { return Number(h.store.get(delayKey)); },
    get source() { return h.store.get(sourceKey); },
    changeResponse(nextStatus, name = track) { status = nextStatus; track = name; },
  };
}

test('Spotify Retry-After is respected across endpoints and polling recovers automatically', async () => {
  const spotify = spotifyTest();
  const { h, epoch } = spotify;
  await h.flush();
  assert.equal(h.nodes.get('title').textContent, 'Erster Titel');

  spotify.changeResponse(429);
  await h.run('poll()');
  const delay = 31002 * 1000;
  assert.equal(spotify.deadline, epoch + delay, 'An hours-long Retry-After is retained in milliseconds');
  assert.equal(spotify.source, 'server');
  assert.equal(h.nodes.get('title').textContent, 'Erster Titel', 'The last confirmed track stays visible');
  assert.equal(spotify.notice.hidden, false);
  assert.match(spotify.notice.textContent, /Spotify meldet eine Wartezeit/);
  assert.match(spotify.notice.textContent, /\d{1,2}:\d{2}/, 'The notice shows the next attempt as a time of day');
  assert(h.store.has('spotdeck.session'), 'Throttling preserves the Spotify session');

  const limitedRequests = spotify.requests().length;
  await h.run('refreshSpotifyDevices()');
  assert.equal((await h.run('api("/me/player/next", {method:"POST"})')).status, 429);
  await spotify.advance(delay - 1);
  await h.run('refreshSpotifyDevices()');
  assert.equal(spotify.requests().length, limitedRequests, 'Polls, device refresh and controls send no Spotify requests during cooldown');

  spotify.changeResponse(200, 'Nächster Titel');
  await spotify.advance(1);
  await spotify.advance(5000);
  assert.equal(h.nodes.get('title').textContent, 'Nächster Titel', 'Playback sync resumes automatically after expiration');
  assert.equal(spotify.notice.hidden, true, 'A successful update clears the notice');
  assert(spotify.requests().length > limitedRequests);
});

test('a saved Spotify cooldown survives reload and blocks the initial request', async () => {
  const spotify = spotifyTest({ savedUntil: later + 30000 });
  await spotify.h.flush();
  assert.equal(spotify.requests().length, 0, 'Boot respects the stored retry deadline');
  assert.equal(spotify.notice.hidden, false);
  assert.equal(spotify.deadline, spotify.epoch + 30000);
  assert.match(spotify.notice.textContent, /Spotifys Sperrdauer ist unbekannt/);
  await spotify.h.run('refreshSpotifyDevices()');
  await spotify.advance(25000);
  assert.equal(spotify.requests().length, 0);
  await spotify.advance(5000);
  await spotify.advance(5000);
  assert(spotify.playerRequests().length > 0);
  assert.equal(spotify.h.nodes.get('title').textContent, 'Erster Titel');
  assert.equal(spotify.notice.hidden, true);
});

test('a saved short fallback inside the observed incident waits until the known deadline', async () => {
  const spotify = spotifyTest({ epoch: duringIncident, savedUntil: duringIncident + 240000, savedDelay: 240000 });
  await spotify.h.flush();
  assert.equal(spotify.deadline, incidentEnd);
  assert.equal(spotify.source, 'incident');
  assert.equal(spotify.requests().length, 0, 'Migrating an active fallback needs no Spotify request');
  assert.match(spotify.notice.textContent, /Bekannte Wartefrist/);
  assert.match(spotify.notice.textContent, /\d{1,2}:\d{2}/);
  await spotify.advance(240000);
  await spotify.h.run('refreshSpotifyDevices()');
  assert.equal(spotify.requests().length, 0, 'The old four-minute deadline does not trigger a retry');
});

test('an opaque 429 can use the incident deadline on playback and device requests', async () => {
  for (const endpoint of ['playback', 'devices']) {
    const spotify = spotifyTest({ epoch: duringIncident, initialStatus: endpoint === 'playback' ? 429 : 200, limitHeader: null });
    await spotify.h.flush();
    if (endpoint === 'devices') {
      spotify.changeResponse(429);
      await spotify.h.run('refreshSpotifyDevices()');
    }
    assert.equal(spotify.deadline, incidentEnd, endpoint);
    assert.equal(spotify.source, 'incident', endpoint);
    assert.match(spotify.notice.textContent, /Bekannte Wartefrist/);
  }
});

test('an exposed Spotify deadline takes precedence during the incident', async () => {
  const spotify = spotifyTest({ epoch: duringIncident, initialStatus: 429, limitHeader: '125' });
  await spotify.h.flush();
  assert.equal(spotify.requests().length, 1);
  assert.equal(spotify.deadline, duringIncident + 125000);
  assert.equal(spotify.source, 'server');
  assert.match(spotify.notice.textContent, /Spotify meldet eine Wartezeit/);
});

test('a late exposed header replaces an incident estimate, preserving the longest genuine wait', async () => {
  let holdResponses = false;
  const pending = [];
  const spotify = spotifyTest({ epoch: duringIncident, intercept: response => {
    if (holdResponses) return new Promise(resolve => pending.push(header => resolve(limitedResponse(response, header))));
  } });
  await spotify.h.flush();
  holdResponses = true;
  const player = spotify.h.run('api("/me/player")');
  const devices = spotify.h.run('api("/me/player/devices")');
  const deviceRefresh = spotify.h.run('api("/me/player/devices")');
  await spotify.h.flush();
  assert.equal(pending.length, 3, 'All requests are already in flight before Spotify responds');

  pending[0](null);
  await player;
  assert.equal(spotify.source, 'incident');
  assert.equal(spotify.deadline, incidentEnd);
  pending[1]('125');
  await devices;
  assert.equal(spotify.source, 'server');
  assert.equal(spotify.deadline, duringIncident + 125000);
  pending[2]('45');
  await deviceRefresh;
  assert.equal(spotify.source, 'server');
  assert.equal(spotify.deadline, duringIncident + 125000, 'A shorter genuine wait cannot undo a longer one');
});

test('outside the incident an opaque 429 identifies unknown duration and spaces later probes out', async () => {
  const first = spotifyTest({ epoch: incidentEnd, initialStatus: 429, limitHeader: null });
  await first.h.flush();
  assert.equal(first.requests().length, 1);
  assert.equal(first.deadline, incidentEnd + 60000);
  assert.equal(first.delay, 60000);
  assert.equal(first.source, 'fallback');
  assert.match(first.notice.textContent, /Spotifys Sperrdauer ist unbekannt/);
  assert.match(first.notice.textContent, /\d{1,2}:\d{2}/);
  await first.h.run('refreshSpotifyDevices()');
  await first.advance(2000);
  assert.equal(first.requests().length, 1);

  const reload = spotifyTest({
    epoch: incidentEnd + 2000, savedUntil: first.deadline, savedDelay: first.delay, savedSource: first.source,
    initialStatus: 429, limitHeader: null,
  });
  await reload.h.flush();
  assert.equal(reload.requests().length, 0);
  assert.equal(reload.deadline, first.deadline);
  assert.match(reload.notice.textContent, /Spotifys Sperrdauer ist unbekannt/);
  for (const [index, nextDelay] of [1800000, 3600000, 7200000, 7200000].entries()) {
    await reload.advance(reload.deadline - reload.h.context.Date.now());
    assert.equal(reload.playerRequests().length, index + 1, 'Only one probe at each deadline');
    assert.equal(reload.delay, nextDelay);
    assert.equal(reload.deadline, reload.h.context.Date.now() + nextDelay);
    assert.equal(reload.source, 'fallback');
  }
});
