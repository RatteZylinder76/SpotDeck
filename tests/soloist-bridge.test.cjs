const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const http = require('node:http');
const { Readable } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { createSoloistBridge } = require('../scripts/soloist-bridge.cjs');

const ORIGIN = 'https://rattezylinder76.github.io';
const SONG_URI = 'spotify:track:2JRo0gjbX4GrCqBYdRohoo';

function sendInMemory(bridge, { method, path, headers, body }) {
  const request = Object.assign(Readable.from(body ? [Buffer.from(body)] : []), { method, url: path, headers });
  const response = Object.assign(new EventEmitter(), {
    headers: {},
    body: '',
    writableLength: 0,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    writeHead(status, headers = {}) {
      this.statusCode = status;
      for (const [name, value] of Object.entries(headers)) this.setHeader(name, value);
      return this;
    },
    flushHeaders() { this.emit('headers'); },
    write(chunk) { this.body += chunk; this.emit('data', chunk); },
    end(chunk) {
      if (chunk) this.write(chunk);
      this.writableEnded = true;
      this.emit('end');
    },
    destroy() {
      this.destroyed = true;
      this.emit('close');
    },
  });
  return { request, response, start: () => bridge.server.emit('request', request, response) };
}

async function setup(t, origin = ORIGIN) {
  const sockets = [];

  class SoloistSocket extends EventTarget {
    constructor(url) {
      super();
      this.url = url;
      this.readyState = 0;
      this.commands = [];
      sockets.push(this);
    }
    open() {
      this.readyState = 1;
      this.dispatchEvent(new Event('open'));
    }
    send(message) {
      this.commands.push(JSON.parse(message));
    }
    receive(event) {
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(event) }));
    }
    close() {
      this.readyState = 3;
      this.dispatchEvent(new Event('close'));
    }
  }

  const bridge = createSoloistBridge({ origin, retryMs: 20, WebSocketClass: SoloistSocket });
  bridge.listen(0);
  let hasSocket = true;
  try {
    await once(bridge.server, 'listening');
  } catch (error) {
    if (!['EPERM', 'EACCES'].includes(error.code)) throw error;
    // Managed workspaces can prohibit even loopback sockets. Exercise the same HTTP handlers in memory there.
    hasSocket = false;
    bridge.server.address = () => ({ address: '127.0.0.1', port: 8898 });
  }
  t.after(() => new Promise(resolve => bridge.close(resolve)));
  const port = bridge.server.address().port;

  function request(path, { method = 'GET', headers = {}, body } = {}) {
    if (!hasSocket) {
      const { response, start } = sendInMemory(bridge, {
        method, path, body,
        headers: Object.fromEntries(Object.entries({ Host: `127.0.0.1:${port}`, Origin: origin, ...headers })
          .map(([name, value]) => [name.toLowerCase(), value])),
      });
      const finished = once(response, 'end').then(() => ({ status: response.statusCode, headers: response.headers, body: response.body }));
      start();
      return finished;
    }
    return new Promise((resolve, reject) => {
      const request = http.request({ hostname: '127.0.0.1', port, path, method, headers: { Origin: origin, ...headers } }, response => {
        response.setEncoding('utf8');
        let body = '';
        response.on('data', chunk => { body += chunk; });
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
      });
      request.on('error', reject);
      request.end(body);
    });
  }

  function subscribe() {
    if (!hasSocket) {
      const { response, start } = sendInMemory(bridge, {
        method: 'GET', path: '/events', headers: { host: `127.0.0.1:${port}`, origin },
      });
      const stream = { response, get text() { return response.body; }, close: () => response.destroy() };
      start();
      return Promise.resolve(stream);
    }
    return new Promise((resolve, reject) => {
      const connection = http.get({ hostname: '127.0.0.1', port, path: '/events', headers: { Origin: origin } }, response => {
        response.setEncoding('utf8');
        const stream = { response, text: '', close: () => response.destroy() };
        response.on('data', chunk => { stream.text += chunk; });
        resolve(stream);
      });
      connection.on('error', reject);
    });
  }

  function command(body, headers = {}) {
    return request('/command', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  }

  return { bridge, sockets, port, request, subscribe, command };
}

async function waitFor(condition) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (condition()) return;
    await delay(10);
  }
  assert.fail('Timed out waiting for a bridge event.');
}

test('only the configured browser origin and loopback host can open the bridge', async t => {
  const { bridge, request, sockets } = await setup(t, 'http://127.0.0.1:8080');
  assert.equal(bridge.server.address().address, '127.0.0.1');
  for (const headers of [{ Origin: ORIGIN }, { Origin: 'null' }, { Host: 'untrusted.example' }]) {
    const response = await request('/events', { headers });
    assert.equal(response.status, 403);
    assert.equal(response.headers['access-control-allow-origin'], undefined);
  }
  assert.equal(sockets.length, 0);
  const preflight = await request('/command', { method: 'OPTIONS', headers: {
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'content-type',
  } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers['access-control-allow-origin'], 'http://127.0.0.1:8080');
  assert.equal(preflight.headers['access-control-allow-headers'], 'Content-Type');
  assert.equal(preflight.headers['access-control-allow-credentials'], undefined);
});

test('one upstream serves multiple tabs, gives late subscribers a fresh state, and reconnects cleanly', async t => {
  const { sockets, subscribe, command } = await setup(t);
  const first = await subscribe();
  assert.equal(first.response.statusCode, 200);
  assert.match(first.response.headers['content-type'], /^text\/event-stream/);
  assert.equal(sockets.length, 1);
  const soloist = sockets[0];
  assert.equal(soloist.url, 'ws://127.0.0.1:9090');
  soloist.open();
  soloist.receive({ type: 'auth_state', logged_in: true, is_active: true, device_name: 'SpotDeck Mac', privateField: 'private' });
  soloist.receive({ type: 'playback_state', status: 'playing', item: { uri: SONG_URI } });
  await waitFor(() => first.text.includes('playback_state'));
  assert.match(first.text, /event: bridge\ndata: {"status":"connecting"}/);
  assert.match(first.text, /event: bridge\ndata: {"status":"connected"}/);
  assert.doesNotMatch(first.text, /privateField/);

  const second = await subscribe();
  assert.equal(sockets.length, 1);
  assert.deepEqual(soloist.commands, [{ type: 'command', command: 'get_state' }]);
  soloist.receive({ type: 'position_sync', position: { position_ms: 123000, speed: 1 } });
  await waitFor(() => second.text.includes('position_sync'));
  assert.match(second.text, /"logged_in":true/);
  first.close();
  await delay(20);
  assert.equal(soloist.readyState, 1);

  soloist.close();
  await waitFor(() => second.text.includes('disconnected') && sockets.length === 2);
  const reconnected = sockets[1];
  reconnected.open();
  assert.equal((await command({ type: 'command', command: 'pause' })).status, 503);
  reconnected.receive({ type: 'auth_state', logged_in: false, is_active: false });
  reconnected.receive({ type: 'auth_state', logged_in: true, is_active: true });
  assert.deepEqual(reconnected.commands, [{ type: 'command', command: 'get_state' }]);
  second.close();
  await waitFor(() => reconnected.readyState === 3);
});

test('only documented, validated controls are accepted by the local bridge', async t => {
  const { sockets, subscribe, command } = await setup(t);
  const stream = await subscribe();
  const soloist = sockets[0];
  soloist.open();
  soloist.receive({ type: 'auth_state', logged_in: true, is_active: false });
  assert.equal((await command({ type: 'command', command: 'pause' }, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await command({ type: 'command', command: 'pause' }, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await command({ type: 'command', command: 'pause', junk: 'x'.repeat(2048) })).status, 413);
  for (const value of [
    { type: 'command', command: 'arbitrary' },
    { type: 'command', command: 'play', uri: 'https://example.test/stream' },
    { type: 'command', command: 'seek', position_ms: -42 },
    { type: 'command', command: 'set_volume', volume: 101 },
    { type: 'command', command: 'set_shuffle', enabled: 1 },
    { type: 'command', command: 'add_to_queue', uri: SONG_URI.replace(':track:', ':album:') },
  ]) assert.equal((await command(value)).status, 400);
  assert.deepEqual(soloist.commands, []);

  const playable = { type: 'command', command: 'play', uri: SONG_URI };
  assert.equal((await command(playable)).status, 503);
  soloist.receive({ type: 'device_changed', is_active: true });
  assert.deepEqual(soloist.commands, [{ type: 'command', command: 'get_state' }]);
  const result = await command({ ...playable, unrelated: 'discarded' });
  assert.equal(result.status, 200);
  assert.deepEqual(JSON.parse(result.body), { ok: true });
  assert.deepEqual(soloist.commands, [{ type: 'command', command: 'get_state' }, playable]);
  stream.close();
});
