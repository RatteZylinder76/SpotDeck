const assert = require('node:assert/strict');
const {harness} = require('./spotdeck.test.cjs');

const winter = {season: 'winter', ambient: true, surprises: false, tempoLookup: false};

function rect(left, top, width, height) {
  return {left, top, width, height, right: left + width, bottom: top + height};
}

function close(actual, expected, message) {
  assert(Math.abs(actual - expected) < 1e-6, message);
}

function stormPreference() {
  const h = harness({preferences: winter});
  const storm = h.nodes.get('winterStormSetting');
  const ambient = h.nodes.get('ambientSetting');
  assert(storm, 'Winter settings offer an opt-in storm');
  assert.equal(storm.checked, false, 'Migrated winter settings begin with calm snowfall');
  assert.equal(storm.disabled, false);

  storm.checked = true;
  h.event(storm, 'change');
  const saved = () => JSON.parse(h.store.get('spotdeck.facePreferences'));
  assert.equal(saved().winterStorm, true, 'An explicit storm choice persists');

  ambient.checked = false;
  h.event(ambient, 'change');
  assert.equal(storm.disabled, true, 'Storm has no effect when ambient effects are off');
  assert.equal(h.nodes.get('winterSnow').hidden, true);
  assert.equal(saved().winterStorm, true, 'Turning off the backdrop keeps the storm choice');

  const restored = harness({preferences: saved()});
  const restoredStorm = restored.nodes.get('winterStormSetting');
  assert.equal(restoredStorm.checked, true);
  assert.equal(restoredStorm.disabled, true);
  restored.nodes.get('ambientSetting').checked = true;
  restored.event(restored.nodes.get('ambientSetting'), 'change');
  assert.equal(restoredStorm.checked, true);
  assert.equal(restoredStorm.disabled, false);
  assert.equal(restored.nodes.get('winterSnow').hidden, false);
}

function visibleGroundAndRotation() {
  const h = harness({width: 390, height: 844, dpr: 3, preferences: {...winter, homeLyrics: true}});
  const boxes = {
    '.art-wrap': rect(112, 100, 160, 160),
    '.meta': rect(36, 282, 318, 100),
    '.home-lyrics': rect(58, 555, 270, 114),
    '.timeline': rect(30, 705, 330, 18),
    '.controls': rect(44, 755, 302, 44),
    '.mini-actions': rect(245, 40, 112, 44)
  };
  const nodes = h.nodes;
  nodes.get('sceneSafeArea').getBoundingClientRect = () => rect(8, 39, 374, 770);
  nodes.get('vibeFace').getBoundingClientRect = () => rect(110, 388, 174, 174);
  h.window.getComputedStyle = () => ({});
  const playerNodes = Object.fromEntries(Object.keys(boxes).map(selector => [selector, {
    getBoundingClientRect: () => boxes[selector], setAttribute() {}
  }]));
  h.document.querySelector = selector => playerNodes[selector] || null;
  h.run(`refreshSceneGeometry();winterSnow.floor.fill(40);winterSnow.measure();
    winterSnow.flakes.forEach((flake,index) => {
      flake.x = 34 + (index * 47) % 103;
      flake.y = 450 + (index * 13) % 101;
    });`);
  const collected = h.run('winterSnow.totalMass()');
  assert(h.run('winterSnow.floorBase()') <= h.run('festiveWorld.groundY()'), 'The simulated snow reaches the visible ledge');

  // Rotate a still-running instance and keep the compact browser controls visible.
  h.window.innerWidth = 844;
  h.window.innerHeight = 390;
  h.window.visualViewport = {offsetLeft: 0, offsetTop: 0, width: 844, height: 390};
  nodes.get('sceneSafeArea').getBoundingClientRect = () => rect(44, 8, 756, 360);
  nodes.get('vibeFace').getBoundingClientRect = () => rect(517, 70, 260, 182);
  Object.assign(boxes, {
    '.art-wrap': rect(60, 97, 165, 165),
    '.meta': rect(245, 121, 215, 91),
    '.home-lyrics': rect(511, 233, 185, 49),
    '.timeline': rect(101, 280, 642, 22),
    '.controls': rect(280, 320, 284, 43),
    '.mini-actions': rect(660, 18, 123, 32)
  });
  h.event(h.window, 'resize');
  h.run('refreshSceneGeometry();winterSnow.measure()');
  close(h.run('winterSnow.totalMass()'), collected, 'Rotation does not discard or instantly deposit snow');
  assert.equal(h.run('festiveWorld.groundY()'), 272, 'The timeline is above the dock and reserves the winter ledge');
  assert(h.run('winterSnow.floorBase()') > 263 && h.run('winterSnow.floorBase()') <= 272);
  assert(h.run('winterSnow.flakes.length') <= 68, 'Short landscape reuses the compact particle budget');
  const beforeFirstFrame = h.run('winterSnow.totalMass()');
  h.run('winterSnow.step(.016,100)');
  close(h.run('winterSnow.totalMass()'), beforeFirstFrame, 'The first short frame does not dump airborne portrait flakes onto the new floor');

  const getMask = () => Array.from(h.run('winterSnow.floorMask(winterSnow.floorBase())'));
  const mask = getMask();
  const cell = x => Math.floor(x / 844 * mask.length);
  assert.equal(mask[cell(18)], 0, 'Landscape safety inset stays clear');
  assert.equal(mask[cell(590)], 0, 'The lyrics panel interrupts the visible snowbank');
  assert.equal(mask[cell(430)], 1, 'There is a clear band where the snow can collect');

  const drawing = h.run(`(() => {
    const ctx = winterSnow.ctx;
    const original = {quadraticCurveTo: ctx.quadraticCurveTo, arc: ctx.arc};
    const curves = [], dots = [];
    const flakes = winterSnow.flakes;
    winterSnow.flakes = [{x: 350, y: 145, r: 2}, {x: 470, y: 165, r: 2}];
    ctx.quadraticCurveTo = (x, y, endX, endY) => curves.push([x, y, endX, endY]);
    ctx.arc = (x, y) => dots.push([x, y]);
    try { winterSnow.draw(); }
    finally { Object.assign(ctx, original); winterSnow.flakes = flakes; }
    return {curves, dots};
  })()`);
  assert(drawing.curves.some(([x]) => x >= 380 && x <= 480), 'Available ground still shows accumulated snow');
  assert(drawing.curves.every(([x, y, endX, endY]) => x >= 44 && endX <= 800 && y < 272 && endY < 272));
  assert(drawing.curves.every(([x, , endX]) => endX <= 505 || x >= 702), 'The visible drift has a gap around lyrics');
  assert(drawing.dots.some(([x, y]) => x === 470 && y === 165), 'Snowfall stays visible beside the song information');
  assert(drawing.dots.every(([x, y]) => x !== 350 || y !== 145), 'Falling snow stays off the song information');

  const route = h.run('winterSnow.shovelTarget(null,true)?.route');
  assert(route && route.scale < .85, 'The child fits the smaller passage between lyrics and the landscape safe edge');

  const beforeParty = h.run('winterSnow.totalMass()');
  h.run('facePreferences.party=true;tickParty(8500);refreshSceneGeometry()');
  assert(h.run('winterSnow.floorBase()') > 350, 'The full-screen floor follows the safe bottom');
  assert.equal(getMask()[cell(590)], 1, 'An unobstructed lower band becomes available in Party Mode');
  assert.equal(getMask()[cell(430)], 1, 'The hidden playback buttons no longer interrupt the lower band');
  close(h.run('winterSnow.totalMass()'), beforeParty, 'Changing the visible ledge keeps stored snow');
  assert.equal(h.frames.size, 1);
}

function snowfallBudget() {
  for (const [width, height, dpr, performance, normalCap, stormCap] of [
    [844, 390, 3, 'quality', 68, 92],
    [390, 844, 3, 'quality', 68, 92],
    [1920, 1080, 2, 'quality', 110, 154],
    [3840, 2160, 2, 'tv', 44, 60]
  ]) {
    const h = harness({width, height, dpr, preferences: {...winter, performance}});
    const storm = h.nodes.get('winterStormSetting');
    const flakeCount = () => h.run('winterSnow.flakes.length');
    const normal = flakeCount();
    assert(normal > 0 && normal <= normalCap);
    const sampleDrift = () => h.run(`(() => {
      const flakes = winterSnow.flakes;
      let total = 0;
      for (const now of [200, 980, 1620, 2110, 3870]) {
        const seed = {...flakes[0],x:330,y:32,r:1.75,v:35,phase:.42};
        winterSnow.flakes = [seed];
        winterSnow.step(.05, now);
        total += Math.abs(seed.x - 330);
      }
      winterSnow.flakes = flakes;
      return total;
    })()`);
    const sampleWind = width === 844;
    const breeze = sampleWind ? sampleDrift() : 0;
    storm.checked = true;
    h.event(storm, 'change');
    const denser = flakeCount();
    assert(denser > normal && denser <= stormCap, `Storm uses a distinct but bounded snowfall at ${width}×${height}`);
    if (sampleWind) assert(sampleDrift() > breeze, 'The same snowflake receives stronger horizontal wind in a storm');
    assert(h.nodes.get('winterSnow').width * h.nodes.get('winterSnow').height <= 2_110_000);
    storm.checked = false;
    h.event(storm, 'change');
    assert.equal(flakeCount(), normal, 'Storm off restores the normal resource budget');
  }
  const quiet = harness({reduced: true, preferences: {...winter, winterStorm: true}});
  const before = quiet.run('winterSnow.totalMass()');
  quiet.step(7000);
  close(quiet.run('winterSnow.totalMass()'), before, 'Reduced motion takes priority over storm motion');
}

function childFinishesAndAdapts() {
  const h = harness({width: 844, height: 390, preferences: {...winter, surprises: true}});
  h.run('winterSnow.clear();winterSnow.floor.fill(winterSnow.floorCapacity());effects.active=null;winterSnow.shovelNext=0');
  assert(h.run('winterSnow.shovelTarget()'), 'A high pile is eligible for clearing');
  h.run('winterSnow.stepShoveler(.05,10000)');
  assert(h.run('winterSnow.shoveler'), 'A high pile calls the child without an explicit preview');
  const episode = h.run(`(() => {
    let t = 10000;
    const states = new Set([winterSnow.shoveler.state]);
    for (; t < 90000 && winterSnow.shoveler; t += 50) {
      winterSnow.stepShoveler(.05, t);
      if (winterSnow.shoveler) states.add(winterSnow.shoveler.state);
    }
    return {states: [...states], complete: !winterSnow.shoveler, t, next: winterSnow.shovelNext};
  })()`);
  assert(episode.states.includes('scoop') && episode.states.includes('throw') && episode.states.includes('exit'));
  assert(episode.complete, 'The child reaches its exit at real animation frame intervals');
  assert(episode.next > episode.t, 'Finishing starts a cooldown instead of an immediate repeat');
  const revisit = fraction => h.run(`(() => {
    winterSnow.clear();
    winterSnow.floor.fill(winterSnow.floorCapacity() * ${fraction});
    const target = winterSnow.shovelTarget();
    winterSnow.stepShoveler(.05, 100000);
    const child = winterSnow.shoveler;
    if (!child) return null;
    winterSnow.stopShoveler(100000);
    return {pressure:target.pressure,trips:child.maxTrips,delay:winterSnow.shovelNext-100000};
  })()`);
  const shallow = revisit(.65), deep = revisit(1);
  assert(shallow && deep && deep.pressure > shallow.pressure, 'A higher pile raises the clearing urgency');
  assert(deep.delay < shallow.delay, 'The child returns sooner when snow accumulates');
  assert(deep.trips >= shallow.trips, 'Heavier snow permits at least as many clearing passes');
}

stormPreference();
visibleGroundAndRotation();
snowfallBudget();
childFinishesAndAdapts();
console.log('PASS opt-in storm settings and limits, responsive snow placement, rotation, and complete adaptive shoveling.');
