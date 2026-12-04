#!/usr/bin/env node
'use strict';

const { randomBytes } = require('node:crypto');
const dgram = require('node:dgram');
const { lookup } = require('node:dns');
const http = require('node:http');
const { isIP } = require('node:net');
const { performance } = require('node:perf_hooks');

const NTP_PORT = 123;
const NTP_PACKET_BYTES = 48;
const NTP_EPOCH_SECONDS = 2_208_988_800;
const NTP_ERA_SECONDS = 2 ** 32;
const NTP_TIMEOUT_MS = 3_000;
const MIN_POLL_MS = 64_000;
const MAX_WAITING_REQUESTS = 32;

function readConfig(env) {
  const host = env.SPOTDECK_NTP_HOST || 'ptbtime1.ptb.de';
  const dnsLabels = host.replace(/\.$/, '').split('.');
  if (!isIP(host) && (host.length > 253 || !dnsLabels.every(label =>
    /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label)
  ))) {
    throw new Error('SPOTDECK_NTP_HOST must be an NTP hostname or IP address.');
  }
  const origin = env.SPOTDECK_NTP_ALLOWED_ORIGIN || 'https://rattezylinder76.github.io';
  const parsedOrigin = new URL(origin);
  if (parsedOrigin.protocol !== 'https:' || origin !== parsedOrigin.origin) {
    throw new Error('SPOTDECK_NTP_ALLOWED_ORIGIN must be an exact HTTPS origin without a trailing slash.');
  }
  const port = Number(env.SPOTDECK_NTP_PORT || '8787');
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('SPOTDECK_NTP_PORT must be a valid TCP port.');
  }
  return { host, origin, port };
}

function readNtpTimestamp(packet, offset, referenceUnixMs) {
  const seconds = packet.readUInt32BE(offset);
  const fraction = packet.readUInt32BE(offset + 4);
  if (seconds === 0 && fraction === 0) return NaN;
  // Select the era nearest the bridge clock, including after the 2036 rollover.
  const referenceSeconds = referenceUnixMs / 1000 + NTP_EPOCH_SECONDS;
  const era = Math.round((referenceSeconds - seconds) / NTP_ERA_SECONDS);
  return (era * NTP_ERA_SECONDS + seconds - NTP_EPOCH_SECONDS + fraction / NTP_ERA_SECONDS) * 1000;
}

function readNtpReply(packet, nonce, sentAt, receivedAt, referenceUnixMs) {
  if (packet.length < NTP_PACKET_BYTES || !packet.subarray(24, 32).equals(nonce)) return null;
  const version = packet[0] >> 3 & 7;
  const mode = packet[0] & 7;
  if (mode !== 4 || (version !== 3 && version !== 4)) return null;
  const pollMs = 1000 * 2 ** Math.min(10, Math.max(6, packet.readInt8(2)));
  const stratum = packet[1];
  if (stratum === 0) {
    const code = packet.toString('ascii', 12, 16);
    if (code === 'RATE') return { retryMs: Math.max(2 * MIN_POLL_MS, pollMs) };
    if (code === 'DENY' || code === 'RSTR') return { retryMs: Infinity };
    return null;
  }
  if ((packet[0] >> 6) === 3 || stratum > 15) return null;

  const receivedByServer = readNtpTimestamp(packet, 32, referenceUnixMs);
  const sentByServer = readNtpTimestamp(packet, 40, referenceUnixMs);
  const serverElapsed = sentByServer - receivedByServer;
  const pathElapsed = receivedAt - sentAt - serverElapsed;
  // Allow 1 ms of clock-resolution disagreement between client and server.
  if (!Number.isFinite(pathElapsed) || serverElapsed < 0 || pathElapsed < -1) return null;
  const halfPath = Math.max(0, pathElapsed) / 2;
  const rootDelay = Math.max(0, packet.readInt32BE(4) * 1000 / 65_536);
  const dispersion = packet.readUInt32BE(8) * 1000 / 65_536;
  return {
    utcAtSample: sentByServer + halfPath,
    sampleTime: receivedAt,
    uncertaintyMs: halfPath + rootDelay / 2 + dispersion + 1,
    pollMs
  };
}

function sampleNtp(host) {
  return new Promise((resolve, reject) => {
    let socket;
    let finished = false;
    const timer = setTimeout(() => finish(new Error('NTP request timed out.')), NTP_TIMEOUT_MS);
    function finish(error, sample) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (socket) socket.close();
      if (error) reject(error);
      else resolve(sample);
    }

    lookup(host, { all: true }, (error, addresses) => {
      if (finished) return;
      if (error || !addresses.length) {
        finish(error || new Error('NTP hostname did not resolve.'));
        return;
      }
      const peer = addresses.find(address => address.family === 4) || addresses[0];
      socket = dgram.createSocket(peer.family === 6 ? 'udp6' : 'udp4');
      socket.on('error', finish);
      socket.connect(NTP_PORT, peer.address, () => {
        if (finished) return;
        const request = Buffer.alloc(NTP_PACKET_BYTES);
        const nonce = randomBytes(8);
        request[0] = 0x23; // NTPv4, client mode, no leap warning.
        request[2] = 6; // Poll interval exponent, at least 64 seconds.
        nonce.copy(request, 40);
        const referenceUnixMs = Date.now();
        const sentAt = performance.now();
        socket.on('message', packet => {
          const sample = readNtpReply(packet, nonce, sentAt, performance.now(), referenceUnixMs);
          if (sample) finish(null, sample);
        });
        socket.send(request, sendError => {
          if (sendError) finish(sendError);
        });
      });
    });
  });
}

function createBridge({ host, origin }) {
  let latest;
  let pending;
  let waiting = 0;
  let nextPoll = 0;

  function write(response, status, result) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(result));
  }

  const server = http.createServer({
    requestTimeout: 5000,
    headersTimeout: 5000,
    keepAliveTimeout: 2000,
    maxHeaderSize: 8192
  }, async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Vary', 'Origin');
    const caller = request.headers.origin;
    if (caller !== undefined && caller !== origin) {
      write(response, 403, { error: 'Origin not allowed.' });
      return;
    }
    if (caller === origin) response.setHeader('Access-Control-Allow-Origin', origin);
    if (request.url !== '/time') {
      write(response, 404, { error: 'Time endpoint not found.' });
      return;
    }
    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      write(response, 405, { error: 'Method not allowed.' });
      return;
    }

    if (performance.now() >= nextPoll && !pending) {
      nextPoll = performance.now() + MIN_POLL_MS;
      pending = sampleNtp(host).then(result => {
        latest = Number.isFinite(result.sampleTime) ? result : undefined;
        nextPoll = performance.now() + (result.pollMs ?? result.retryMs);
      }).catch(() => {
        latest = undefined;
      }).finally(() => {
        pending = undefined;
      });
    }
    if (pending) {
      if (waiting >= MAX_WAITING_REQUESTS) {
        response.setHeader('Retry-After', '5');
        write(response, 503, { error: 'The time bridge is busy.' });
        return;
      }
      waiting += 1;
      await pending;
      waiting -= 1;
    }
    if (response.destroyed) return;
    if (!latest) {
      if (Number.isFinite(nextPoll)) {
        response.setHeader('Retry-After', Math.max(1, Math.ceil((nextPoll - performance.now()) / 1000)));
      }
      write(response, 503, { error: 'The configured time server is unavailable.' });
      return;
    }

    const ageMs = performance.now() - latest.sampleTime;
    write(response, 200, {
      unixMs: Math.round(latest.utcAtSample + ageMs),
      uncertaintyMs: Math.ceil(latest.uncertaintyMs + ageMs * 0.001)
    });
  });

  server.maxConnections = 128;
  server.maxRequestsPerSocket = 100;
  return server;
}

const config = readConfig(process.env);
const server = createBridge(config);
server.listen(config.port, '127.0.0.1', () => {
  console.log(`SpotDeck time bridge listening on 127.0.0.1:${config.port} with upstream ${config.host}.`);
});
