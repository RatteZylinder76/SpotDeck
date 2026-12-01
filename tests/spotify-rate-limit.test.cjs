const assert = require('node:assert/strict');
const test = require('node:test');
const { harness } = require('./spotdeck.test.cjs');

const cooldownKey = 'spotdeck.spotifyRetryUntil';

function spotifyTest({ cooldown, initialStatus = 200, limitHeader = '31002' } = {}) {
  const epoch = Date.now();
  let status = initialStatus;
  let track = 'Erster Titel';
  const h = harness({
    session: true,
    preferences: { season: 'off', ambient: false, surprises: false, tempoLookup: false },
    storage: cooldown ? { [cooldownKey]: epoch + cooldown } : undefined,
    fetcher: async (url, options, response) => {
      const { hostname, pathname } = new URL(url);
      if (hostname === 'accounts.spotify.com' && pathname === '/api/token') {
        return response({ access_token: 'TEST_RENEWED', expires_in: 3600 });
      }
      if (hostname !== 'api.spotify.com') return response(null, 204);
      if (status === 429) {
        return { ...response(null, 429), headers: new Headers(limitHeader === null ? {} : { 'Retry-After': limitHeader }) };
      }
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
  Object.assign(h.context, { Headers, Response, spotifyTestEpoch: epoch });
  h.run(`
    globalThis.Date = class extends Date {
      constructor(...args) { super(...(args.length ? args : [spotifyTestEpoch + performance.now()])); }
      static now() { return spotifyTestEpoch + performance.now(); }
    };
  `);
  const requests = () => h.requests.filter(request => new URL(request.url).hostname.endsWith('.spotify.com'));
  const playerRequests = () => requests().filter(request => new URL(request.url).pathname === '/v1/me/player');
  const advance = async ms => { h.step(ms, ms); await h.flush(); };
  return {
    h, epoch, requests, playerRequests, advance,
    get notice() { return h.nodes.get('spotifySyncNotice'); },
    get deadline() { return Number(h.store.get(cooldownKey)); },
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
  assert.equal(h.nodes.get('title').textContent, 'Erster Titel', 'The last confirmed track stays visible');
  assert.equal(spotify.notice.hidden, false);
  assert.match(spotify.notice.textContent, /Spotify/i);
  assert.match(spotify.notice.textContent, /\d/, 'The notice states when Spotify can be checked again');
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
  const spotify = spotifyTest({ cooldown: 30000 });
  await spotify.h.flush();
  assert.equal(spotify.requests().length, 0, 'Boot respects the stored retry deadline');
  assert.equal(spotify.notice.hidden, false);
  assert.equal(spotify.deadline, spotify.epoch + 30000);
  await spotify.h.run('refreshSpotifyDevices()');
  await spotify.advance(25000);
  assert.equal(spotify.requests().length, 0);
  await spotify.advance(5000);
  await spotify.advance(5000);
  assert(spotify.playerRequests().length > 0);
  assert.equal(spotify.h.nodes.get('title').textContent, 'Erster Titel');
  assert.equal(spotify.notice.hidden, true);
});

test('a Spotify 429 without an exposed Retry-After still prevents repeated requests', async () => {
  const spotify = spotifyTest({ initialStatus: 429, limitHeader: null });
  await spotify.h.flush();
  assert.equal(spotify.requests().length, 1);
  assert(spotify.deadline > spotify.epoch + 2000, 'An unavailable header still leaves a useful cooldown');
  assert.equal(spotify.notice.hidden, false);
  await spotify.h.run('refreshSpotifyDevices()');
  await spotify.advance(2000);
  assert.equal(spotify.requests().length, 1);
});
