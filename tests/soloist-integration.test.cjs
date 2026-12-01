'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { harness } = require('./spotdeck.test.cjs');
const SpotDeckSoloist = require('../soloist-playback.js');

const song = {
  uri: 'spotify:track:2JRo0gjbX4GrCqBYdRohoo',
  entity_type: 'track',
  decorations: {
    identity: { name: 'Lokaler Song' },
    creators: [{ entity: { decorations: { identity: { name: 'Lokale Band' } } } }],
    playback: { duration_ms: 180000 },
  },
};

function setup(storage = {}) {
  let stream;
  let h;
  const copy = new TextEncoder();
  h = harness({
    session: true,
    storage,
    preferences: { season: 'off', ambient: false, surprises: false, tempoLookup: false },
    setupBrowser({ window, location, navigator }) {
      window.SpotDeckSoloist = {
        createPlaybackSource() {
          return SpotDeckSoloist.createPlaybackSource({ monotonicNow: () => h?.context.performance.now() ?? 0 });
        },
      };
      Object.assign(location, {
        origin: 'https://rattezylinder76.github.io',
        pathname: '/SpotDeck/',
        protocol: 'https:',
      });
      navigator.permissions = { async query() { return { state: 'prompt' }; } };
    },
    async fetcher(url, options, response) {
      const { hostname, pathname, searchParams } = new URL(url);
      if (hostname === '127.0.0.1' && pathname === '/events') {
        const body = new ReadableStream({
          start(controller) {
            stream = controller;
            options.signal?.addEventListener('abort', () => controller.error(options.signal.reason), { once: true });
          },
        });
        return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
      }
      if (hostname === '127.0.0.1' && pathname === '/command') return Response.json({ ok: true });
      if (hostname === 'api.spotify.com' && pathname === '/v1/me/player') {
        return response({
          is_playing: true,
          progress_ms: 2000,
          device: { id: 'remote-device', name: 'Spotify Connect' },
          item: { id: 'remote-track', type: 'track', name: 'Song aus der Web-API', duration_ms: 180000 },
        });
      }
      if (hostname === 'api.spotify.com' && pathname === '/v1/me/player/devices') return response({ devices: [] });
      if (hostname === 'api.spotify.com' && pathname === '/v1/me/library/contains') return response([false]);
      if (hostname === 'lrclib.net' && pathname === '/api/get' && searchParams.get('track_name') === 'Lokaler Song') {
        return response({
          id: 21,
          trackName: 'Lokaler Song',
          artistName: 'Lokale Band',
          duration: 180,
          plainLyrics: 'First test line\nSecond test line\nThird test line',
          syncedLyrics: '[00:32.00]First test line\n[00:36.00]Second test line\n[00:39.00]Third test line',
          instrumental: false,
        });
      }
      return response(null, 204);
    },
  });
  return {
    h,
    spotifyRequests() { return h.requests.filter(request => new URL(request.url).hostname === 'api.spotify.com'); },
    localRequests() { return h.requests.filter(request => new URL(request.url).hostname === '127.0.0.1'); },
    emit(value, event) {
      const frame = (event ? `event: ${event}\n` : '') + `data: ${JSON.stringify(value)}\n\n`;
      // Transport chunk boundaries need not match frame boundaries.
      stream.enqueue(copy.encode(frame.slice(0, 17)));
      stream.enqueue(copy.encode(frame.slice(17)));
    },
  };
}

test('Soloist replaces playback polling, moves the clock, routes controls and can return to Web API', async () => {
  const { h, emit, spotifyRequests, localRequests } = setup();
  await h.flush();
  assert.equal(h.nodes.get('title').textContent, 'Song aus der Web-API');
  assert(spotifyRequests().some(request => new URL(request.url).pathname === '/v1/me/player'));
  const normalRequests = spotifyRequests().length;

  h.run('setPlaybackMode("soloist")');
  assert.equal(h.run('usingSoloist()'), true);
  await h.run('poll()');
  await h.run('refreshSpotifyDevices()');
  assert.equal(spotifyRequests().length, normalRequests, 'Selection alone stops Web API playback and device polling');
  assert.equal(localRequests().length, 0, 'Selecting an option does not silently request local network access');

  h.event(h.nodes.get('soloistConnect'), 'click');
  await h.flush();
  const [connection] = localRequests();
  assert.equal(connection?.url, 'http://127.0.0.1:8898/events');
  assert.equal(connection.options.targetAddressSpace, 'loopback');
  assert.equal(connection.options.credentials, 'omit');
  emit({ status: 'connected' }, 'bridge');
  emit({ type: 'auth_state', logged_in: true, is_active: true, device_name: 'Party-Mac' });
  emit({
    type: 'playback_state',
    is_active: true,
    status: 'playing',
    item: song,
    available_actions: { pause: {} },
    position: { position_ms: 33000, timestamp_ms: Date.now(), speed: 1 },
  });
  await h.flush();
  assert.equal(h.nodes.get('title').textContent, 'Lokaler Song');
  assert.equal(h.nodes.get('artists').textContent, 'Lokale Band');
  assert.equal(h.run('playback.spotdeck_source'), 'soloist');
  assert(h.run('getCurrentPositionMs()') >= 32000);
  const start = h.run('getCurrentPositionMs()');
  h.step(4500, 250);
  await h.flush();
  assert(h.run('getCurrentPositionMs()') > start + 3500, 'The same playback clock drives progress between Soloist events');
  assert.equal(h.run('syncedLyrics.length'), 3, 'Soloist metadata still loads timed lyrics');
  assert.equal(h.run('getSyncedLyricIndex(getCurrentPositionMs())'), 1, 'Lyrics use the Soloist position');
  assert.equal(spotifyRequests().length, normalRequests, 'A Soloist track does not trigger a Web API liked lookup or timer poll');

  await h.run('playUris(["spotify:track:2JRo0gjbX4GrCqBYdRohoo","spotify:track:6rqhFgbbKwnb9MLmUQDhG6"])');
  assert.equal(spotifyRequests().length, normalRequests, 'A library selection cannot target an unrelated device through the Web API');
  await h.run('playPause()');
  const command = localRequests().findLast(request => new URL(request.url).pathname === '/command');
  assert.equal(command?.options.method, 'POST');
  assert.equal(command.options.credentials, 'omit');
  assert.equal(JSON.parse(command.options.body).command, 'pause');
  assert.equal(spotifyRequests().length, normalRequests, 'Pause goes only to Soloist');
  const beforePause = h.run('getCurrentPositionMs()');
  emit({ type: 'playback_changed', status: 'paused' });
  await h.flush();
  assert.equal(h.run('playback.is_playing'), false);
  const paused = h.run('getCurrentPositionMs()');
  assert(Math.abs(paused - beforePause) <= 100, 'A pause without a new position holds the current anchor');
  h.step(1000);
  assert.equal(h.run('getCurrentPositionMs()'), paused);

  emit({ status: 'disconnected' }, 'bridge');
  await h.flush();
  assert(!h.run('playback?.is_playing'), 'Losing the helper stops extrapolating stale playback');
  assert.equal(spotifyRequests().length, normalRequests, 'Connection loss never resumes hidden polling');
  h.run('setPlaybackMode("controller")');
  await h.flush();
  assert.equal(connection.options.signal.aborted, true, 'Leaving Soloist releases its stream');
  assert.equal(h.run('usingSoloist()'), false);
  assert.equal(h.nodes.get('title').textContent, 'Song aus der Web-API');
  assert(spotifyRequests().length > normalRequests, 'Normal playback polling resumes on explicit switch');
});

test('a saved Soloist selection waits for a user gesture when browser permission is still pending', async () => {
  const { h, spotifyRequests, localRequests } = setup({ 'spotdeck.soloistMode': 'true' });
  await h.flush();
  h.step(6000, 250);
  await h.flush();
  assert.equal(h.run('usingSoloist()'), true);
  assert.equal(localRequests().length, 0, 'Reload does not trigger an unsolicited permission prompt');
  assert.equal(spotifyRequests().length, 0, 'Reload in Soloist mode does not start Web API polling');
});
