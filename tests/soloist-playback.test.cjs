const assert = require('node:assert/strict');
const test = require('node:test');
const { createPlaybackSource } = require('../soloist-playback.js');

const epoch = 1796142000000;
const validCover = 'https://i.scdn.co/image/ab67616d00001e02';
const track = (id = 'FirstTrack') => ({
  uri: `spotify:track:${id}`,
  entity_type: 'track',
  decorations: {
    identity: { name: `Song ${id}` },
    visual_identity: { cover: [
      { url: 'https://i.scdn.co/image/small', size: 'small' },
      { url: 'https://example.test/cover', size: 'xlarge' },
      { url: 'https://user:password@i.scdn.co/image/private', size: 'xlarge' },
      { url: validCover, size: 'large' },
    ] },
    parent: { entity: { decorations: { identity: { name: 'Album' } } } },
    creators: [null, { entity: { decorations: { identity: { name: 'Artist' } } } }],
    playback: { duration_ms: 210000 },
  },
});

function controller() {
  let wall = epoch;
  let tick = 0;
  const source = createPlaybackSource({ now: () => wall, monotonicNow: () => tick });
  const receive = (type, fields) => source.receive(JSON.stringify({ type, ...fields }));
  const advance = ms => { tick += ms; wall += ms; };
  const position = (ms, speed = 1, stamp = wall) => ({ position_ms: ms, timestamp_ms: stamp, speed });
  receive('auth_state', { logged_in: true, is_active: true, device_name: 'SpotDeck Wohnzimmer' });
  return { source, receive, advance, position, shiftWall: ms => { wall += ms; } };
}

test('Soloist maps playback, optional metadata, trusted artwork and upcoming tracks', () => {
  const { receive, position, source } = controller();
  const ctx = { uri: 'spotify:playlist:Playlist123', entity_type: 'playlist', decorations: { identity: { name: 'Party' } } };
  const initial = receive('playback_state', {
    status: 'playing', item: track(), context: ctx, is_active: true, volume: 74,
    position: position(45000, 1, epoch - 5000), options: { shuffle: true, repeat: 'context' },
    available_actions: { pause: {}, seek: {} },
  });
  const player = initial.player;
  assert.equal(player.spotdeck_source, 'soloist');
  assert.equal(player.device.id, 'soloist');
  assert.equal(player.device.name, 'SpotDeck Wohnzimmer');
  assert.equal(player.device.volume_percent, 74);
  assert.equal(player.progress_ms, 50000);
  assert.equal(player.is_playing, true);
  assert.equal(player.shuffle_state, true);
  assert.equal(player.repeat_state, 'context');
  assert.equal(player.context.name, 'Party');
  assert.equal(player.item.duration_ms, 210000);
  assert.equal(player.item.album.name, 'Album');
  assert.deepEqual(player.item.artists, [{ name: 'Artist' }]);
  assert.deepEqual(player.item.album.images.map(image => image.url), [validCover, 'https://i.scdn.co/image/small']);
  assert.deepEqual(initial.availableActions, ['pause', 'seek']);
  const partial = receive('track_changed', { item: { uri: player.item.uri, entity_type: 'track' } });
  assert.deepEqual(partial.player.item, player.item, 'A partial refresh preserves known metadata for the same title');
  receive('volume_changed', { volume: 26 });
  receive('options_changed', { options: { shuffle: false } });
  receive('context_changed', { context: { ...ctx, decorations: { identity: { name: 'New Party' } } } });
  const updated = receive('queue_changed', { upcoming: [{ item: track('NextSong') }, null, { item: track('AfterThat') }] });
  assert.equal(updated.player.device.volume_percent, 26);
  assert.equal(updated.player.shuffle_state, false);
  assert.equal(updated.player.context.name, 'New Party');
  assert.deepEqual(updated.queue.map(item => item.id), ['NextSong', 'AfterThat']);
  assert.deepEqual(source.receive('not valid JSON'), updated);
});

test('Soloist handles pause, buffering, seek, track changes and inconsistent timestamps', () => {
  const { receive, position, advance, source, shiftWall } = controller();
  receive('playback_state', { status: 'playing', item: track(), is_active: true, position: position(10000) });
  advance(1000);
  assert.equal(source.snapshot().player.progress_ms, 11000);
  receive('playback_changed', { status: 'paused' });
  advance(1000);
  assert.equal(source.snapshot().player.progress_ms, 11000);
  receive('position_sync', { position: position(60000, 0) });
  receive('playback_changed', { status: 'playing' });
  advance(500);
  assert.equal(source.snapshot().player.progress_ms, 60500);
  receive('playback_changed', { status: 'buffering' });
  advance(500);
  assert.equal(source.snapshot().player.progress_ms, 60500);
  receive('playback_changed', { status: 'playing' });
  receive('position_sync', { position: position(3000, 1) });
  receive('position_sync', { position: position(70000, 1, epoch + 2000) });
  assert.equal(source.snapshot().player.progress_ms, 3000, 'Older position packets cannot rewind a committed seek');
  const switched = receive('track_changed', { item: track('SecondTrack') });
  assert.equal(switched.player.item.id, 'SecondTrack');
  assert.equal(switched.player.progress_ms, 0);
  advance(200);
  receive('position_sync', { position: position(400, 1.5) });
  shiftWall(86400000);
  assert.equal(source.snapshot().player.progress_ms, 400, 'A wall-clock correction does not change the live timeline');
  advance(1000);
  assert.equal(source.snapshot().player.progress_ms, 1900);
  receive('position_sync', { position: position(50000, 1.5, epoch) });
  assert.equal(source.snapshot().player.progress_ms, 1900, 'Very old packets still cannot overwrite the current anchor');
  receive('position_sync', { position: position(2000, 1.5, epoch + 2 * 86400000) });
  assert.equal(source.snapshot().player.progress_ms, 2000, 'An implausible remote timestamp cannot jump to the end of the track');
  receive('position_sync', { position: position(209900, 1.5) });
  advance(200);
  assert.equal(source.snapshot().player.progress_ms, 210000);
});

test('Soloist relinquishes inactive playback, clears state on logout, and can reconnect', () => {
  const { receive, position, source } = controller();
  receive('playback_state', { status: 'playing', item: track(), is_active: true, position: position(10000) });
  assert.equal(receive('device_changed', { is_active: false }).player, null);
  assert.equal(receive('device_changed', { is_active: true }).player, null, 'Reactivation cannot resurrect the previous item');
  const item = { ...track('Episode123'), uri: 'spotify:episode:Episode123', entity_type: 'episode' };
  const update = receive('playback_state', { status: 'paused', item, is_active: true, position: position(2000, 0) });
  assert.equal(update.player.item.show.publisher, 'Artist');
  const pause = receive('auth_state', { logged_in: false, is_active: true });
  assert.equal(pause.player, null);
  assert.equal(pause.isActive, false);
  assert.equal(receive('playback_state', { status: 'playing', item: track(), is_active: true }).player, null);
  assert.equal(source.reset().loggedIn, false);
  assert.equal(receive('playback_state', { status: 'playing', item: track(), is_active: true }).loggedIn, true);
});
