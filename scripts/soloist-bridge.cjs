const http = require('node:http');
const { parseArgs } = require('node:util');

const LOOPBACK = '127.0.0.1';
const DEFAULT_ORIGIN = 'https://rattezylinder76.github.io';
const DEFAULT_PORT = 8898;
const DEFAULT_UPSTREAM_PORT = 9090;
const MAX_STREAMS = 16;
const MAX_COMMAND_BYTES = 1024;
const MAX_EVENT_BYTES = 512 * 1024;
const MAX_BUFFER_BYTES = MAX_EVENT_BYTES * 2;
const ROUTES = new Map([['/events', 'GET'], ['/health', 'GET'], ['/command', 'POST']]);
const EVENT_TYPES = new Set([
  'auth_state', 'playback_state', 'track_changed', 'playback_changed', 'position_sync',
  'volume_changed', 'device_changed', 'context_changed', 'options_changed', 'queue_changed',
  'command_result', 'error',
]);

function approvedOrigin(value) {
  const url = new URL(value);
  if (url.origin === value && (url.protocol === 'https:' || (
    url.protocol === 'http:' && ['localhost', LOOPBACK, '[::1]'].includes(url.hostname)
  ))) return value;
  throw new Error('Specify an exact HTTPS origin or a loopback HTTP origin, without a path.');
}

function validPort(value, allowAutomatic = false) {
  const port = Number(value);
  if (Number.isInteger(port) && port >= (allowAutomatic ? 0 : 1) && port <= 65535) return port;
  throw new Error('Specify a valid port number.');
}

function validateCommand(value) {
  if (!value || value.type !== 'command' || typeof value.command !== 'string') return null;
  const command = { type: 'command', command: value.command };
  switch (value.command) {
    case 'play':
      if (value.uri === undefined) return command;
      return typeof value.uri === 'string' && /^spotify:(track|album|playlist|episode):[A-Za-z0-9]{22}$/.test(value.uri)
        ? { ...command, uri: value.uri } : null;
    case 'pause':
    case 'skip_next':
    case 'skip_prev':
    case 'activate':
      return command;
    case 'seek':
      return Number.isInteger(value.position_ms) && value.position_ms >= 0 && value.position_ms <= 2147483647
        ? { ...command, position_ms: value.position_ms } : null;
    case 'set_volume':
      return Number.isInteger(value.volume) && value.volume >= 0 && value.volume <= 100
        ? { ...command, volume: value.volume } : null;
    case 'set_shuffle':
      return typeof value.enabled === 'boolean' ? { ...command, enabled: value.enabled } : null;
    case 'add_to_queue':
      return typeof value.uri === 'string' && /^spotify:track:[A-Za-z0-9]{22}$/.test(value.uri)
        ? { ...command, uri: value.uri } : null;
    case 'get_queue':
      if (value.limit === undefined) return command;
      return Number.isInteger(value.limit) && value.limit >= 0 && value.limit <= 80
        ? { ...command, limit: value.limit } : null;
    default:
      return null;
  }
}

function jsonResponse(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

function createSoloistBridge({
  origin = DEFAULT_ORIGIN,
  upstreamPort = DEFAULT_UPSTREAM_PORT,
  WebSocketClass = globalThis.WebSocket,
  retryMs = 1000,
} = {}) {
  origin = approvedOrigin(origin);
  upstreamPort = validPort(upstreamPort);
  if (typeof WebSocketClass !== 'function') throw new Error('The Soloist bridge requires Node.js 22 or newer.');

  const streams = new Set();
  let upstream = null;
  let connectionTimer = null;
  let reconnectTimer = null;
  let currentRetryMs = retryMs;
  let status = 'disconnected';
  let auth = null;
  let lastMessageAt = 0;
  let pingedAt = 0;

  function writeStream(stream, data) {
    if (stream.writableEnded || stream.destroyed) return;
    if (stream.writableLength + Buffer.byteLength(data) > MAX_BUFFER_BYTES) {
      stream.destroy();
      return;
    }
    stream.write(data);
  }

  function broadcast(data) {
    for (const stream of streams) writeStream(stream, data);
  }

  function statusFrame() {
    return `event: bridge\ndata: ${JSON.stringify({ status })}\n\n`;
  }

  function send(command) {
    if (upstream?.readyState !== 1 || upstream.bufferedAmount > MAX_BUFFER_BYTES) return false;
    try {
      upstream.send(JSON.stringify(command));
      return true;
    } catch {
      disconnect(upstream);
      return false;
    }
  }

  function query(command) {
    return send({ type: 'command', command });
  }

  function disconnect(socket) {
    if (socket !== upstream) return;
    clearTimeout(connectionTimer);
    connectionTimer = null;
    upstream = null;
    auth = null;
    pingedAt = 0;
    status = 'disconnected';
    if (socket?.readyState < 2) socket.close();
    broadcast(statusFrame());
    if (!streams.size) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, currentRetryMs);
    currentRetryMs = Math.min(15000, currentRetryMs * 2);
  }

  function connect() {
    if (upstream || !streams.size) return;
    status = 'connecting';
    broadcast(statusFrame());

    let socket;
    try {
      socket = new WebSocketClass(`ws://${LOOPBACK}:${upstreamPort}`);
    } catch {
      disconnect(null);
      return;
    }
    upstream = socket;
    connectionTimer = setTimeout(() => disconnect(socket), 5000);
    socket.addEventListener('open', () => {
      if (socket !== upstream) return;
      clearTimeout(connectionTimer);
      connectionTimer = null;
      lastMessageAt = Date.now();
      status = 'connected';
      broadcast(statusFrame());
    });
    socket.addEventListener('message', ({ data }) => {
      if (socket !== upstream || typeof data !== 'string' || Buffer.byteLength(data) > MAX_EVENT_BYTES) return;
      let event;
      try {
        event = JSON.parse(data);
      } catch {
        return;
      }
      if (!EVENT_TYPES.has(event?.type)) return;
      lastMessageAt = Date.now();
      pingedAt = 0;
      currentRetryMs = retryMs;

      if (event.type === 'auth_state') {
        if (typeof event.logged_in !== 'boolean') return;
        const signedIn = auth?.logged_in === false && event.logged_in;
        auth = {
          type: 'auth_state',
          logged_in: event.logged_in,
          is_active: event.is_active === true,
          device_name: typeof event.device_name === 'string' ? event.device_name : '',
        };
        broadcast(`data: ${JSON.stringify(auth)}\n\n`);
        if (signedIn) query('get_state');
        return;
      }

      if (event.type === 'device_changed' && auth) {
        const becameActive = !auth.is_active && event.is_active === true;
        auth.is_active = event.is_active === true;
        if (typeof event.device_name === 'string') auth.device_name = event.device_name;
        if (becameActive && auth.logged_in) query('get_state');
      }
      if (event.type === 'playback_state' && auth && typeof event.is_active === 'boolean') {
        auth.is_active = event.is_active;
      }
      broadcast(`data: ${JSON.stringify(event)}\n\n`);
    });
    socket.addEventListener('error', () => disconnect(socket));
    socket.addEventListener('close', () => disconnect(socket));
  }

  const heartbeat = setInterval(() => {
    if (!streams.size) return;
    broadcast(': keepalive\n\n');
    const now = Date.now();
    if (status !== 'connected' || now - lastMessageAt < 45000) return;
    if (pingedAt) {
      disconnect(upstream);
    } else if (query('get_auth_state')) {
      pingedAt = now;
    }
  }, 15000);
  heartbeat.unref();

  function openStream(response) {
    if (streams.size >= MAX_STREAMS) {
      jsonResponse(response, 503, { ok: false });
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
    response.flushHeaders();
    streams.add(response);
    response.on('close', () => {
      streams.delete(response);
      if (streams.size) return;
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
      currentRetryMs = retryMs;
      disconnect(upstream);
    });
    writeStream(response, 'retry: 3000\n\n');
    if (upstream || reconnectTimer) {
      writeStream(response, statusFrame());
      if (auth) {
        writeStream(response, `data: ${JSON.stringify(auth)}\n\n`);
        if (auth.logged_in) query('get_state');
      }
    } else {
      connect();
    }
  }

  async function acceptCommand(request, response) {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
      jsonResponse(response, 415, { ok: false });
      return;
    }
    const chunks = [];
    let total = 0;
    let command;
    try {
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        total += chunk.length;
        if (total > MAX_COMMAND_BYTES) {
          response.setHeader('Connection', 'close');
          jsonResponse(response, 413, { ok: false });
          request.resume();
          return;
        }
        chunks.push(chunk);
      }
      command = validateCommand(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    } catch {
      command = null;
    }
    if (!command) {
      jsonResponse(response, 400, { ok: false });
      return;
    }
    if (!auth?.logged_in || (!auth.is_active && command.command !== 'activate') || !send(command)) {
      jsonResponse(response, 503, { ok: false });
      return;
    }
    jsonResponse(response, 200, { ok: true });
  }

  const server = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const host = `${LOOPBACK}:${server.address()?.port}`;
    if (request.headers.host !== host || request.headers.origin !== origin) {
      jsonResponse(response, 403, { ok: false });
      return;
    }

    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers');
    const method = ROUTES.get(request.url);
    if (method && request.method === 'OPTIONS' && request.headers['access-control-request-method'] === method) {
      response.setHeader('Access-Control-Allow-Methods', method);
      if (method === 'POST') response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      response.writeHead(204).end();
    } else if (request.method === method && request.url === '/events') {
      openStream(response);
    } else if (request.method === method && request.url === '/health') {
      jsonResponse(response, 200, { ok: true, status });
    } else if (request.method === method && request.url === '/command') {
      void acceptCommand(request, response);
    } else {
      jsonResponse(response, method ? 405 : 404, { ok: false });
    }
  });

  return {
    server,
    listen(port = DEFAULT_PORT) {
      return server.listen(validPort(port, true), LOOPBACK);
    },
    close(callback) {
      clearInterval(heartbeat);
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
      for (const stream of streams) stream.end();
      streams.clear();
      disconnect(upstream);
      server.close(callback);
      server.closeAllConnections();
    },
  };
}

function main() {
  const { values } = parseArgs({ options: {
    origin: { type: 'string', default: DEFAULT_ORIGIN },
    port: { type: 'string', default: String(DEFAULT_PORT) },
    'upstream-port': { type: 'string', default: String(DEFAULT_UPSTREAM_PORT) },
    help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('Usage: node scripts/soloist-bridge.cjs [--origin ORIGIN] [--port 8898] [--upstream-port 9090]');
    return;
  }
  const bridge = createSoloistBridge({ origin: values.origin, upstreamPort: values['upstream-port'] });
  bridge.server.on('listening', () => {
    console.log(`SpotDeck Soloist bridge listening at http://${LOOPBACK}:${bridge.server.address().port}`);
    console.log(`Allowed browser origin: ${values.origin}`);
  });
  bridge.server.on('error', error => {
    console.error(error.message);
    bridge.close();
    process.exitCode = 1;
  });
  process.once('SIGINT', () => bridge.close());
  process.once('SIGTERM', () => bridge.close());
  bridge.listen(values.port);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { createSoloistBridge };
