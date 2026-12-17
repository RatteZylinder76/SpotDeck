const {test} = require('node:test');
const assert = require('node:assert/strict');
const {harness} = require('./spotdeck.test.cjs');
const preferencesKey = 'spotdeck.facePreferences';

function change(player, id, value, event = 'change') {
  const element = player.nodes.get(id);
  element.value = value;
  player.event(element, event);
}
function stored(player) {
  return JSON.parse(player.store.get(preferencesKey));
}

test('Randlicht remembers live view and color controls; Lyrics view does not change the global lyric preference', () => {
  const player = harness({preferences:{season:'off', homeLyrics:false, motion:'reduced'}});
  const get = id => player.nodes.get(id);
  change(player, 'seasonSetting', 'edge');
  assert.equal(get('app').dataset.edgeView, 'sleeve');
  assert.equal(get('edgePreferences').hidden, false);
  assert.equal(get('edgeViewSleeve').getAttribute('aria-pressed'), 'true');
  assert.equal(get('homeLyrics').hidden, true);

  player.event(get('edgeViewLyrics'), 'click');
  assert.equal(get('edgeView').value, 'lyrics');
  assert.equal(get('edgeViewLyrics').getAttribute('aria-pressed'), 'true');
  assert.equal(get('homeLyrics').hidden, false);
  assert.equal(stored(player).homeLyrics, false);
  player.run('syncedLyrics=[{time:1000,text:"Erste Zeile"},{time:3000,text:"Zweite Zeile"}]; updateHomeLyrics(2000)');
  assert.equal(get('homeLyricCurrent').textContent, 'Erste Zeile');
  change(player, 'edgeView', 'immersive');
  assert.equal(get('edgeViewImmersive').getAttribute('aria-pressed'), 'true');
  assert.equal(get('homeLyrics').hidden, true);
  change(player, 'edgePalette', 'custom');
  assert.equal(get('edgeColors').hidden, false);
  change(player, 'edgeColorB', '#217adb');
  change(player, 'edgeMotion', 'orbit');
  change(player, 'edgeWidth', '78', 'input');
  assert.equal(get('edgeWidthValue').textContent, '78 %');
  change(player, 'edgeWidth', '78');
  change(player, 'edgeGlow', '0');
  change(player, 'seasonSetting', 'winter');
  assert.equal(get('edgePreferences').hidden, true);
  assert.equal(get('app').dataset.edgeView, undefined);
  assert.equal(get('homeLyrics').hidden, true);
  change(player, 'seasonSetting', 'edge');
  const next = harness({storage:Object.fromEntries(player.store)});
  assert.equal(next.nodes.get('edgeWidth').value, '78');
  assert.equal(next.nodes.get('edgeColorB').value, '#217adb');
  assert.equal(next.nodes.get('edgeMotion').value, 'orbit');
  assert.equal(next.nodes.get('edgeGlow').value, '0');
  assert.equal(next.nodes.get('app').dataset.edgeView, 'immersive');
});

test('Randlicht validates persisted options while keeping usable entries', () => {
  const player = harness({preferences:{season:'edge', motion:'reduced', edge:{view:'unknown', motion:'tide', palette:'unknown', colorA:'url(x)', colorB:'#99aaff', width:-10, glow:200}}});
  const options = stored(player).edge;
  assert.deepEqual(options, {view:'sleeve', motion:'tide', palette:'artwork', colorA:'#ff935e', colorB:'#99aaff', width:1, glow:100});
});
