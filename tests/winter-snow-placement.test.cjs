const assert = require('node:assert/strict');
const {harness, html} = require('./spotdeck.test.cjs');

const winter = {season: 'winter', ambient: true, surprises: false, tempoLookup: false};
const villageSnowCapacity = 36;
const calmVillageLandingMass = 4 * 4.2;

function rect(left, top, width, height) {
  return {left, top, width, height, right: left + width, bottom: top + height};
}

function close(actual, expected, message) {
  assert(Math.abs(actual - expected) < 1e-6, message);
}

// Trace the actual ground fill and its clip in the dependency-free canvas mock.
function groundPaint(h, paint = 'winterSnow.floorGeometry=null;winterSnow.draw(false)') {
  const ctx = h.nodes.get('winterSnow').getContext();
  const original = {...ctx};
  const fills = [];
  const stack = [];
  let clip, paths, points;
  const moveTo = (x, y) => { points = [[x, y]]; paths.push(points); };
  const lineTo = (x, y) => points?.push([x, y]);
  Object.assign(ctx, {
    beginPath() { paths = []; points = undefined; }, moveTo, lineTo,
    rect(x, y, w, height) { moveTo(x, y); lineTo(x + w, y); lineTo(x + w, y + height); lineTo(x, y + height); },
    quadraticCurveTo(x, y, endX, endY) {
      const [fromX, fromY] = points.at(-1);
      for (let i = 1; i <= 8; i++) {
        const t = i / 8, r = 1 - t;
        lineTo(r * r * fromX + 2 * r * t * x + t * t * endX, r * r * fromY + 2 * r * t * y + t * t * endY);
      }
    },
    save() { stack.push(clip); }, restore() { clip = stack.pop(); }, clip() { clip = paths.flat(); },
    createLinearGradient(_x0, top, _x1, bottom) {
      return {top, bottom, stops: [], addColorStop(offset, color) { this.stops.push({offset, color}); }};
    },
    fill() { fills.push({paths, clip, style: this.fillStyle, alpha: this.globalAlpha ?? 1}); }
  });
  try { h.run(paint); }
  finally { Object.assign(ctx, original); }
  const colorAlpha = color => {
    if (/^#[\da-f]{8}$/i.test(color)) return parseInt(color.slice(-2), 16) / 255;
    if (color === 'transparent') return 0;
    if (color.startsWith('rgba(')) return Number(color.slice(color.lastIndexOf(',') + 1, -1));
    return 1;
  };
  const inside = (polygon, x, y) => {
    let contained = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [a, b] = [polygon[i], polygon[j]];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) contained = !contained;
    }
    return contained;
  };
  return (x, y) => fills.reduce((painted, fill) => {
    if (fill.clip && !inside(fill.clip, x, y) || !fill.paths.some(path => inside(path, x, y))) return painted;
    const {style} = fill;
    if (typeof style === 'string') return painted + (1-painted) * fill.alpha * colorAlpha(style);
    const t = (y - style.top) / (style.bottom - style.top);
    const hi = style.stops.findIndex(stop => stop.offset >= t);
    const a = style.stops[Math.max(0, hi - 1)];
    const b = style.stops[hi];
    const alpha = hi < 0 ? colorAlpha(style.stops.at(-1).color) : a === b ? colorAlpha(a.color) :
      colorAlpha(a.color) + (colorAlpha(b.color) - colorAlpha(a.color)) * (t - a.offset) / (b.offset - a.offset);
    return painted + (1-painted) * fill.alpha * alpha;
  }, 0);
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

  const mask = h.run('winterSnow.floorMask(winterSnow.floorBase())');
  const cell = x => Math.floor(x / 844 * mask.length);
  assert.equal(mask[cell(18)], 0, 'Landscape safety inset stays clear');
  assert.equal(mask[cell(590)], 1, 'Lyrics can overlap the backdrop above the player without deleting its snow');
  assert.equal(mask[cell(430)], 1, 'There is a clear band where the snow can collect');

  const dots = h.run(`(() => {
    const ctx = winterSnow.ctx;
    const original = ctx.arc, dots = [];
    const flakes = winterSnow.flakes;
    winterSnow.flakes = [{x: 350, y: 145, r: 2}, {x: 470, y: 165, r: 2}, {x: 580, y: 251, r: 2}];
    ctx.arc = (x, y) => dots.push([x, y]);
    try { winterSnow.draw(); }
    finally { ctx.arc = original; winterSnow.flakes = flakes; }
    return dots;
  })()`);
  for (const [x, y] of [[350, 145], [470, 165], [580, 251]]) {
    assert(dots.some(([fx, fy]) => x === fx && y === fy), `The canvas draws a flake at ${x}, ${y} across song information and lyrics`);
  }
  assert.match(html, /#winterSnow\{[^}]*z-index:0\b/);
  assert.match(html, /\.shell\{[^}]*position:relative;z-index:1\b/, 'Cover artwork and glyphs paint over the snow without a rectangular cutout');

  h.run(`winterSnow.floor.fill(0);
    winterSnow.flakes = [{x:430,y:winterSnow.floorBase()-1,r:2,v:36,phase:0}];
    winterSnow.step(.05,120);`);
  assert(h.run('winterSnow.floor[winterSnow.floorIndex(430)]') > 0, 'A flake reaching the ledge turns into deposited snow');
  h.run(`winterSnow.flakes=[];
    const bankMass = winterSnow.floorCapacity() * .8;
    winterSnow.floor.set(Float64Array.from(winterSnow.floorMask(), allowed => allowed * bankMass));`);
  const shown = groundPaint(h);
  const shownGround = h.run('winterSnow.floorBase()');
  assert(shown(430, shownGround - .5) > .3, 'The bank retains visible opacity at the base above the player');
  assert.equal(shown(430, 319), 0, 'The bank cannot cover the progress or playback controls');
  assert.equal(shown(430, shownGround - 24), 0, 'Even a loaded bank leaves the village above it visible');

  const settled = () => h.run('winterSnow.floor.reduce((a,b) => a+b, 0)');
  const beforeParty = settled();
  h.run('facePreferences.party=true;tickParty(8500);refreshSceneGeometry()');
  assert.equal(h.run('winterSnow.floorBase()'), 390, 'Party Mode snow reaches the last visible row');
  const party = groundPaint(h);
  assert(party(430, 389.5) > .3, 'The party bank touches the screen edge with a visible fill');
  assert.equal(party(430, shownGround - .5), 0, 'The bank above the old controls moves to the bottom');
  assert.equal(h.run('winterSnow.floorMask()[winterSnow.floorIndex(18)]'), 1, 'The physical bottom extends into the side inset when the dock is hidden');
  h.run('winterSnow.step(.05,8550);showPartyControls(true);refreshSceneGeometry();winterSnow.step(.05,8600)');
  close(settled(), beforeParty, 'Hiding and then showing controls preserves the deposited snow');

  h.window.visualViewport = {offsetLeft: 0, offsetTop: 2, width: 844, height: 328};
  h.run('facePreferences.party=false;facePreferences.showMode=true;tickParty(9000);refreshSceneGeometry()');
  assert.equal(h.run('winterSnow.floorBase()'), 330, 'Show Mode snow follows the visual viewport with browser chrome');
  const show = groundPaint(h);
  assert(show(430, 329.5) > .3, 'Show Mode draws the bank down to the physical visible edge');
  assert.equal(show(430, 330.5), 0, 'Show Mode draws no bank into the hidden part of the layout viewport');
  close(settled(), beforeParty, 'Changing viewport height keeps the deposits');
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
      const flakes = winterSnow.flakes, age = winterSnow.stormAge;
      let total = 0;
      winterSnow.stormAge = 11;
      for (const now of [200, 980, 1620, 2110, 3870]) {
        const seed = {...flakes[0],x:330,y:32,r:1.75,v:35,vx:0,depth:2,phase:.42};
        winterSnow.flakes = [seed];
        winterSnow.step(.05, now);
        total += Math.abs(seed.x - 330);
      }
      winterSnow.flakes = flakes;
      winterSnow.stormAge = age;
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

function stormFrontsAndSnowCollection() {
  const h = harness({width: 844, height: 390, preferences: {...winter, winterStorm: true}});
  const weather = h.run(`(() => {
    const samples = Array.from({length: 1200}, (_,i) => winterWeatherAt(i * .05));
    return {
      slow: samples.filter(sample => sample.strength < .2).length,
      strong: samples.filter(sample => sample.strength > .65).length,
      forward: samples.some(sample => sample.wind > 80),
      reverse: samples.some(sample => sample.wind < -40),
      smooth: samples.slice(1).every((sample, i) => Math.abs(sample.wind - samples[i].wind) < 6),
      depthCount: new Set(winterSnow.flakes.map(flake => flake.depth)).size
    };
  })()`);
  assert(weather.slow > 160 && weather.strong > 50, 'Quiet stretches and sustained gusts last long enough to see');
  assert(weather.forward && weather.reverse && weather.smooth, 'Wind changes strength and direction continuously');
  assert.equal(weather.depthCount, 3, 'Weather stays detailed with three fixed particle depths');

  const moved = h.run(`(() => {
    const x = 420, outside = 660, radius = 30;
    winterSnow.floor.fill(0);
    winterSnow.deposit(x,42);
    winterSnow.deposit(x+14,58);
    winterSnow.deposit(outside,70);
    const mass = winterSnow.totalMass(), local = winterSnow.groundSnowMass(x,radius);
    const picked = winterSnow.takeGroundSnow(x,radius,56);
    return {picked, local, after:winterSnow.groundSnowMass(x,radius), far:winterSnow.groundSnowMass(outside,18),
      totalBefore:mass, totalAfter:winterSnow.totalMass(), tracked:winterSnow.sculptedMass};
  })()`);
  assert.equal(moved.picked, 56, 'A snowman takes only the amount it needs from nearby ground');
  close(moved.after, moved.local - moved.picked, 'The same snow disappears from the ground');
  close(moved.far, 70, 'Collecting snow leaves other banks undisturbed');
  close(moved.totalBefore, moved.totalAfter, 'Snow transferred to a prop is accounted for');
  close(moved.tracked, moved.picked, 'The snowman uses a scalar tally instead of storing particles');
}

function villageSnowAtMultipleDepths() {
  const h = harness({width: 844, height: 390, preferences: winter});
  h.run('festiveWorld.drawVillage(performance.now(),false);winterSnow.clear()');
  const layout = h.run('festiveWorld.villageLayout');
  const field = layout.snowfield;
  const cottage = layout.houses.find(house => house.kind !== 2);
  assert(cottage, 'The compact landscape fixture must include a recognizable house');
  const x = cottage.x, y = cottage.y - cottage.h * .30;
  const flake = (x, y, depth, perspective, r) => ({x, y, depth, perspective, r, v: 50, vx: 0, phase: 0});
  const openX = Array.from({length: 50}, (_, i) => field.left + (field.right - field.left) * (.02 + i / 52))
    .find(point => Math.abs(point - x) > 20 && !field.occluded(point, y, .5));
  assert(Number.isFinite(openX), 'The scene includes an open gap between the houses');
  h.context.probeFlakes = [flake(x, y, 0, .04, 1.18), flake(x, y, 2, 1, 2.45), flake(openX, y, 1, .5, 1.52)];
  const painted = h.run(`(() => {
    const old = winterSnow.flakes, ctx = winterSnow.ctx, arc = ctx.arc, points = [];
    ctx.arc = (x, y) => points.push([x, y]);
    try { return probeFlakes.map(flake => {
      points.length = 0;
      winterSnow.flakes = [flake];
      winterSnow.draw();
      return points.some(([x, y]) => x === flake.x && y === flake.y);
    }); }
    finally { ctx.arc = arc; winterSnow.flakes = old; }
  })()`);
  assert.equal(painted[0], false, 'A far flake is hidden behind the facade');
  assert.equal(painted[1], true, 'A near flake is visible at the same facade pixel');
  assert.equal(painted[2], true, 'Snow remains visible through the gaps between scenery at an intermediate depth');

  const road = [.36, .44, .54, .62, .68, .74].map(depth => ({depth, lane: field.roadAt(depth)}))
    .find(({depth, lane}) => lane && !field.roofAt(lane.x, depth) && !field.occluded(lane.x, lane.y, depth));
  assert(road, 'There is a clear segment of actual road on which flakes can settle');
  const roof = field.roofs.find(candidate => field.roofAt((candidate.left + candidate.right) * .5, candidate.depth) === candidate);
  assert(roof, 'A stable house roof participates in the collision map');
  const roofX = (roof.left + roof.right) * .5;
  function land(sample) {
    h.context.landingFlake = sample;
    h.run(`winterSnow.flakes=[landingFlake];winterSnow.step(.05,1000);winterSnow.flakes=[]`);
    assert(sample.y < 0, 'A flake is recycled only after a physical landing');
  }
  function settledMarks() {
    return h.run(`(() => {
      const ctx = winterSnow.ctx, ellipse = ctx.ellipse, marks = [];
      ctx.ellipse = (x,y) => marks.push({x,y});
      try { winterSnow.draw(false); }
      finally { ctx.ellipse = ellipse; }
      return marks;
    })()`);
  }
  const streetY = field.groundAt(road.lane.x, road.depth);
  land(flake(road.lane.x, streetY - .15, 1, road.depth, 2));
  const afterRoad = h.run('winterSnow.villageDepositMass()');
  close(afterRoad, calmVillageLandingMass, 'A flake crossing the perspective road leaves a full new deposit');
  close(h.run('winterSnow.villageRoad.reduce((a,b)=>a+b,0)'), afterRoad, 'The same contact deposits directly in the road grid');
  assert.equal(h.run('winterSnow.floor.reduce((a,b)=>a+b,0)'), 0, 'A road landing does not teleport snow to the front ledge');
  const streetPaint = groundPaint(h, 'winterSnow.drawSnowOnTerrain(winterSnow.ctx,winterSnow.sceneSnowfield(),true)');
  const nearbyDepths = Array.from({length: 21}, (_,i) => road.depth + (i-10)*.012);
  assert(nearbyDepths.some(depth => {
    const lane = field.roadAt(depth);
    return lane && [.25,.375,.5,.625,.75].some(fraction => {
      const x = lane.left + (lane.right-lane.left)*fraction;
      return streetPaint(x,field.groundAt(x,depth)) > .025;
    });
  }), 'A real road landing paints settled snow on the curved lane');
  land(flake(roofX, roof.yAt(roofX) - .15, 1, roof.depth, 2));
  assert(h.run('winterSnow.villageDepositMass()') > afterRoad, 'Snow also remains at roof height after a real roof collision');
  assert.equal(h.run('winterSnow.floor.reduce((a,b)=>a+b,0)'), 0, 'Roof snow and the interactive ledge remain separate');
  assert(settledMarks().some(point => point.x >= roof.left && point.x <= roof.right && Math.abs(roof.yAt(point.x) - point.y) < 1), 'Roof snow follows the actual roof slope when painted');

  const sideX = Array.from({length: 50}, (_, i) => field.left + (field.right - field.left) * (.02 + i / 52)).find(point =>
    (point < road.lane.left - 10 || point > road.lane.right + 10) && !field.roofAt(point, road.depth) &&
    !field.occluded(point, field.groundAt(point, road.depth), road.depth));
  assert(Number.isFinite(sideX), 'The scene includes unblocked terrain beside the lane');
  land(flake(sideX, field.groundAt(sideX, road.depth) - .15, 1, road.depth, 2));
  assert(h.run('winterSnow.villageGround.reduce((a,b)=>a+b,0)') > 0, 'Snow also settles on open ground beside the road');
  close(h.run('winterSnow.villageRoad.reduce((a,b)=>a+b,0)'), afterRoad, 'Snow beside the road stays where it landed');

  const buffers = h.run('[winterSnow.villageGround,winterSnow.villageRoad,winterSnow.villageRoof]');
  const before = h.run('winterSnow.totalMass()');
  for (let i = 0; i < 80; i++) land(flake(road.lane.x, streetY - .15, 1, road.depth, 2));
  assert.equal(h.run('winterSnow.villageGround'), buffers[0], 'The ground buffer is reused across repeated landings');
  assert.equal(h.run('winterSnow.villageRoad'), buffers[1], 'The road buffer is reused across repeated landings');
  assert.equal(h.run('winterSnow.villageRoof'), buffers[2], 'The roof buffer is reused across repeated landings');
  close(h.run('winterSnow.totalMass()') - before, 80 * calmVillageLandingMass, 'A saturated patch still accounts for every flake');
  close(h.run('Math.max(...winterSnow.villageRoad)'), villageSnowCapacity, 'The road holds a deeper but bounded snow layer');
  assert(h.run('winterSnow.meltedMass') > 0, 'Street patches cap buildup during sustained snowfall');
  const paintedDeposits = h.run('winterSnow.villageDepositMass()');
  h.run('winterSnow.draw(false);winterSnow.draw(false)');
  close(h.run('winterSnow.villageDepositMass()'), paintedDeposits, 'Settled village snow remains when airborne snow stops moving');
  const edgeY = h.run('winterSnow.floorBase()');
  land(flake(road.lane.x, edgeY - .15, 2, 1, 2));
  assert(h.run('winterSnow.floor.reduce((a,b)=>a+b,0)') > 0, 'Foreground flakes still feed the bottom snow ledge');
  close(h.run('winterSnow.villageDepositMass()'), paintedDeposits, 'A foreground flake never gets stuck on the distant road surface');
  h.event(h.nodes.get('clearSnow'), 'click');
  assert.equal(h.run('winterSnow.villageDepositMass()'), 0, 'The existing snow reset also clears the street and roofs');
}

function neighbouringDepositsJoinAcrossTheSlope() {
  const h = harness({width: 844, height: 390, preferences: winter});
  const field = h.run(`(() => {
    const groundAt=(x,depth)=>101+depth*206+(1-depth)*((x-422)/84)**2;
    const roadAt=depth=>{
      const x=444-52*depth,half=10+40*depth;
      return {x,left:x-half,right:x+half,y:groundAt(x,depth)};
    };
    return {left:20,right:824,groundAt,roadAt,occluded:()=>false};
  })()`);
  h.context.snowSampleSlope = field;
  const row = 3, first = 10, columns = h.run('villageSnowColumns'), rows = h.run('villageSnowRows');
  h.run(`winterSnow.clear();winterSnow.villageGround.fill(${villageSnowCapacity},${row*columns+first},${row*columns+first+3});`);
  const mass = h.run('winterSnow.totalMass()');
  const terrainPaint = groundPaint(h, 'winterSnow.drawSnowOnTerrain(winterSnow.ctx,snowSampleSlope,false)');
  const worldX = column=>field.left + column/columns*(field.right-field.left);
  const along = Array.from({length: 25}, (_,i) => worldX(first+.65+i/24*1.7));
  const inRow = Array.from({length: 21}, (_,i) => (row+.18+i/20*.64)/rows);
  assert(inRow.some(depth=>along.every(x=>terrainPaint(x,field.groundAt(x,depth))>.24)),
    'Adjacent settled patches render one continuous layer along the sloping terrain');
  const x = worldX(first+1.5);
  const edgeProfile = Array.from({length: 140}, (_,i) => {
    const depth = .24+i*.0048;
    return terrainPaint(x,field.groundAt(x,depth));
  });
  const core = edgeProfile.filter(alpha=>alpha>.24).length;
  assert(core>8 && Math.max(...edgeProfile)<.35 && edgeProfile[0]===0 && edgeProfile.at(-1)===0,
    'The coat stays attached to the terrain and retains surface shadows and texture');
  h.run(`winterSnow.villageGround.fill(${villageSnowCapacity},${(row+1)*columns+first},${(row+1)*columns+first+3});`);
  const joined = groundPaint(h,'winterSnow.drawSnowOnTerrain(winterSnow.ctx,snowSampleSlope,false)');
  for(let i=0;i<31;i++){
    const depth=(row+.52+i/30*.95)/rows;
    assert(joined(x,field.groundAt(x,depth))>.24,'Snow at adjoining depths has no seams between bands');
  }
  h.run(`winterSnow.villageGround.fill(0,${(row+1)*columns},${(row+2)*columns});`);
  close(h.run('winterSnow.totalMass()'), mass, 'Smoothing the drawn snow does not create physical snow');

  const roadColumns = h.run('villageRoadColumns');
  h.run(`winterSnow.villageRoad.fill(${villageSnowCapacity},${row*roadColumns},${(row+1)*roadColumns});`);
  const roadPaint = groundPaint(h, 'winterSnow.drawSnowOnTerrain(winterSnow.ctx,snowSampleSlope,true)');
  const roadOpacity = inRow.map(depth=>{
    const lane=field.roadAt(depth);
    return roadPaint(lane.x,field.groundAt(lane.x,depth));
  });
  assert(Math.max(...roadOpacity)>.38 && Math.max(...roadOpacity)<.60,
    'Snow settles continuously on the road while its underlying track remains visible');
  assert(inRow.every(depth=>{
    const lane=field.roadAt(depth),left=lane.left-10,right=lane.right+10;
    return roadPaint(left,field.groundAt(left,depth))===0&&roadPaint(right,field.groundAt(right,depth))===0;
  }), 'The deposited road layer follows its narrow footprint');
  const cached = h.run(`(() => {
    winterSnow.drawSnowCover(winterSnow.ctx,snowSampleSlope);
    const layer=winterSnow.terrainSnowLayer,calls=layer.ctx.calls,pixels=layer.canvas.width*layer.canvas.height;
    for(let i=0;i<20;i++)winterSnow.drawSnowCover(winterSnow.ctx,snowSampleSlope);
    const repeat=layer.ctx.calls-calls;
    winterSnow.clear();
    return {pixels,repeat,released:layer.canvas.width*layer.canvas.height};
  })()`);
  assert(cached.pixels > 1 && cached.pixels <= 560000, 'The terrain coating uses a bounded canvas');
  assert.equal(cached.repeat, 0, 'Unchanged snow uses the cached coating between animation frames');
  assert.equal(cached.released, 1, 'Clearing the snow releases the coating buffer');
}

function terrainSnowEasesBetweenCacheUpdates() {
  const h = harness({width: 844, height: 390, preferences: winter});
  let time = 0;
  h.context.performance.now = () => time;
  h.run('festiveWorld.drawVillage(performance.now(),false);winterSnow.clear()');
  const paint = () => h.run('winterSnow.drawSnowCover(winterSnow.ctx,winterSnow.sceneSnowfield())');
  const visible = () => h.run('winterSnow.terrainRoadVisual.reduce((total,mass)=>total+mass,0)');
  const advance = (frames=1) => {
    for (let frame=0;frame<frames;frame++) {
      time += 100;
      paint();
    }
  };
  paint();
  const canvas = h.run('winterSnow.terrainSnowLayer.canvas');
  h.run(`(() => {
    const depth=.56,field=winterSnow.sceneSnowfield();
    winterSnow.depositVillageSnow(field.roadAt(depth).x,depth,${villageSnowCapacity},field);
  })()`);
  const physical = h.run('winterSnow.villageDepositMass()');
  assert(physical > 0);

  advance();
  const firstFrame = visible();
  assert(firstFrame > 0 && firstFrame < physical, 'A full new deposit builds visually over multiple cached paints');
  advance();
  const secondFrame = visible();
  assert(secondFrame > firstFrame && secondFrame <= physical, 'Settled cover increases smoothly without overshooting');
  advance(24);
  assert(Math.abs(visible()-physical)<.1, 'The displayed cover settles on the measured amount of snow');
  close(h.run('winterSnow.villageDepositMass()'), physical, 'Easing the snow cover leaves the stored deposits intact');
  const calls = h.run('winterSnow.terrainSnowLayer.ctx.calls');
  advance(5);
  assert.equal(h.run('winterSnow.terrainSnowLayer.ctx.calls'), calls, 'Stable snow retains the cached coating as time advances');

  const taken = h.run(`(() => {
    const depth=.56,field=winterSnow.sceneSnowfield();
    return winterSnow.takeVillageSnow(field.roadAt(depth).x,depth,25,100);
  })()`);
  close(taken, physical, 'The stored deposit is removed with a single scoop');
  advance();
  assert(visible()>0 && visible()<physical, 'The visible coating recedes without vanishing in the scoop frame');
  advance(24);
  close(visible(), 0, 'The visible coating finishes receding after a scoop');
  assert.equal(h.run('winterSnow.terrainSnowLayer.canvas'), canvas, 'Snow growth and removal reuse the same terrain canvas');
}

function childClearsTheVillageRoad() {
  const h = harness({width: 844, height: 390, preferences: {...winter, surprises: true}});
  const result = h.run(`(() => {
    festiveWorld.drawVillage(performance.now(),false);
    winterSnow.clear();winterSnow.flakes=[];
    const preview = winterSnow.seedShovelPreview();
    const total = winterSnow.totalMass(), deposited = winterSnow.villageDepositMass();
    const scales = [], walked = [];
    let pickup = null, exit = null, loadAtExit = 0;
    for(let i=0;i<1300;i++){
      const before = winterSnow.shoveler;
      winterSnow.stepShoveler(.05,10000+i*50);
      const child = winterSnow.shoveler;
      if(!child){exit=before?.x;break}
      if(!child.village)break;
      scales.push(child.scale);
      walked.push(child.depth);
      if(child.load&&!pickup)pickup={depth:child.depth,amount:child.load,spent:deposited-winterSnow.villageDepositMass()};
      loadAtExit=child.load;
    }
    return {preview,total,deposited,pickup,loadAtExit,exit,scales,walked,cleared:winterSnow.clearedMass,
      floor:winterSnow.floor.reduce((a,b)=>a+b,0),now:winterSnow.totalMass(),child:winterSnow.shoveler};
  })()`);
  assert(result.preview && result.deposited > 0);
  assert(result.walked.some(depth => depth < .75) && result.walked.some(depth => depth === 1), 'The child walks down the projected street');
  assert(Math.min(...result.scales) < Math.max(...result.scales) * .86, 'The same child shrinks in the distance');
  assert(result.pickup?.depth < .8 && result.pickup?.amount > 0, 'The shovel fills from a distant bank');
  close(result.pickup.spent, result.pickup.amount, 'Collecting uses the actual snow at the location');
  assert(result.exit < 0 || result.exit > 844, 'The load clears the physical edge before disappearing');
  close(result.cleared, result.loadAtExit, 'The trip clears the full load');
  close(result.total, result.now, 'The load is accounted for once');
  assert.equal(result.floor, 0, 'The village trip never clears the front bank');
  assert.equal(result.child, null);
}

function villageRoadClearingExpandsAndSnowsOver() {
  const h = harness({width: 844, height: 390, preferences: {...winter, surprises: true}});
  let time = 0;
  h.context.performance.now = () => time;
  h.run(`(() => {
    festiveWorld.drawVillage(performance.now(),false);
    winterSnow.clear();winterSnow.flakes=[];
    const field=winterSnow.sceneSnowfield();
    for(let row=1;row<villageSnowRows;row++){
      const depth=(row+.5)/villageSnowRows,road=field.roadAt(depth);
      for(let column=0;column<villageRoadColumns;column++){
        const x=road.left+(road.right-road.left)*(column+.5)/villageRoadColumns;
        winterSnow.depositVillageSnow(x,depth,${villageSnowCapacity},field);
      }
    }
    winterSnow.villageGround[4]=14;
    winterSnow.villageRoof[0]=11;
  })()`);
  const advancePaint = (frames=1) => {
    for(let i=0;i<frames;i++){
      time += 100;
      h.run('winterSnow.drawSnowCover(winterSnow.ctx,winterSnow.sceneSnowfield())');
    }
  };
  advancePaint(25);
  const paintRoad = () => groundPaint(h,'winterSnow.drawSnowOnTerrain(winterSnow.ctx,winterSnow.sceneSnowfield(),true,winterSnow.terrainRoadVisual)');
  const filled = paintRoad();
  const trip = h.run(`(() => {
    const initial=Array.from(winterSnow.villageRoad),total=winterSnow.totalMass(),cuts=[];
    const covered=winterSnow.villageDepositMass();
    let remaining=covered,massError=0,exit=null;
    for(let i=0;i<1600;i++){
      const previous=winterSnow.shoveler;
      winterSnow.stepShoveler(.05,10000+i*50);
      const child=winterSnow.shoveler;
      massError=Math.max(massError,Math.abs(winterSnow.totalMass()-total));
      if(!child){exit=previous?.x;break}
      const after=winterSnow.villageDepositMass();
      if(remaining-after>.001){
        const cells=initial.flatMap((mass,index)=>mass-winterSnow.villageRoad[index]>1?[index]:[]);
        cuts.push({tick:i,cells,load:child.load});
        remaining=after;
      }
    }
    const shoulders=initial.filter((mass,index)=>index%villageRoadColumns===0||index%villageRoadColumns===villageRoadColumns-1);
    const outside=Array.from(winterSnow.villageRoad).filter((mass,index)=>index%villageRoadColumns===0||index%villageRoadColumns===villageRoadColumns-1);
    return {cuts,exit,massError,cleared:winterSnow.clearedMass,loss:covered-winterSnow.villageDepositMass(),
      edgesHeld:shoulders.every((mass,index)=>mass===outside[index]),otherSnow:[winterSnow.villageGround[4],winterSnow.villageRoof[0]]};
  })()`);
  assert(trip.cuts.length>=2, 'The path is shoveled in separate passes as the child moves');
  const first = trip.cuts[0], last = trip.cuts.at(-1);
  assert(last.tick>first.tick && last.cells.length>first.cells.length, 'Later scoops extend the clear area along the road');
  assert(last.load>first.load, 'The same child carries the snow collected in several scoops');
  const columns = h.run('villageRoadColumns'), rows = h.run('villageSnowRows');
  const clearedRows = new Set(last.cells.map(index=>Math.floor(index/columns)));
  assert(clearedRows.size>=2 && [...clearedRows].some(row=>clearedRows.has(row+1)), 'Clearing reaches adjoining stretches of the road');
  assert(trip.edgesHeld && trip.otherSnow[0]===14 && trip.otherSnow[1]===11, 'The road shoulders and unrelated snow stay in place');
  assert(trip.exit<0 || trip.exit>844, 'The combined load is carried out of the picture');
  close(trip.massError,0,'Each pickup and the exit conserve the existing snow ledger');
  close(trip.loss,trip.cleared,'The snow removed across the whole path equals the combined load at exit');

  time += 10000;
  advancePaint(25);
  const swept = paintRoad(), field = h.run('winterSnow.sceneSnowfield()');
  const sample = last.cells.map(index=>{
    const depth=(Math.floor(index/columns)+.5)/rows,lane=field.roadAt(depth);
    const x=lane.left+(lane.right-lane.left)*(index%columns+.5)/columns;
    return {index,depth,x,y:field.groundAt(x,depth)};
  }).find(point=>filled(point.x,point.y)-swept(point.x,point.y)>.07 && !field.occluded(point.x,point.y,point.depth));
  assert(sample, 'The wider cleared path is visible on the projected snow cover');
  const depositAt = () => h.run(`winterSnow.villageRoad[${sample.index}]`);
  const visibleAt = () => h.run(`winterSnow.terrainRoadVisual[${sample.index}]`);
  const before = depositAt(), beforePaint = visibleAt();
  h.context.refillFlake = {x:sample.x,y:sample.y-.15,depth:1,perspective:sample.depth,r:2,v:50,vx:0,phase:0};
  h.run('facePreferences.surprises=false;winterSnow.flakes=[refillFlake];winterSnow.step(.05,performance.now());winterSnow.flakes=[]');
  assert(h.context.refillFlake.y<0 && depositAt()>before, 'An actual flake deposits snow back onto a cleared part of the path');
  advancePaint();
  assert(visibleAt()>beforePaint && visibleAt()<depositAt(), 'The renewed cover blends in over successive rendered frames');
  advancePaint(24);
  close(visibleAt(),depositAt(),'The renewed cover settles onto the physical deposit');
}

function stormBlowsSnowBackAcrossTheRoad() {
  const h = harness({width: 844, height: 390, preferences: winter});
  const result = h.run(`(() => {
    festiveWorld.drawVillage(performance.now(),false);
    winterSnow.clear();winterSnow.flakes=[];
    const road=winterSnow.villageRoad,center=2*villageRoadColumns+3;
    road[center-1]=${villageSnowCapacity};road[center]=2;
    const before=winterSnow.totalMass();
    for(let i=0;i<30;i++)winterSnow.step(.05,1000+i*50);
    const calm=road[center];
    facePreferences.winterStorm=true;winterSnow.configure();winterSnow.flakes=[];
    winterSnow.stormAge=11;
    for(let i=0;i<30;i++)winterSnow.step(.05,3000+i*50);
    return {before,after:winterSnow.totalMass(),calm,gust:road[center],upwind:road[center-1],
      valid:[...road].every(mass=>mass>=0&&mass<=${villageSnowCapacity}),particles:winterSnow.chunks.length};
  })()`);
  assert.equal(result.calm,2,'Without snowfall or gusts, the road stays clear');
  assert(result.gust>result.calm && result.upwind<villageSnowCapacity,'A gust transfers settled snow from a bank into the cleared road');
  close(result.after,result.before,'Wind redistribution adds no new mass');
  assert(result.valid&&result.particles===0,'Road snow shifts within the capped grid without spawning chunks');
}

function childFinishesAndAdapts() {
  const h = harness({width: 844, height: 390, preferences: {...winter, surprises: true}});
  h.run('winterSnow.clear();winterSnow.flakes=[];winterSnow.floor.fill(winterSnow.floorCapacity());effects.active=null;winterSnow.shovelNext=0');
  assert(h.run('winterSnow.shovelTarget()'), 'A high pile is eligible for clearing');
  h.run('winterSnow.stepShoveler(.05,10000)');
  assert(h.run('winterSnow.shoveler'), 'A high pile calls the child without an explicit preview');
  const episode = h.run(`(() => {
    let t = 10000;
    const states = new Set([winterSnow.shoveler.state]);
    const ctx = winterSnow.ctx, originalEllipse = ctx.ellipse;
    let loadEllipses = 0, maxChunks = 0;
    const floorMass = () => winterSnow.floor.reduce((a,b) => a+b, 0);
    const initialSnow = floorMass(), drops = [];
    for (; t < 90000 && winterSnow.shoveler; t += 50) {
      const {load, x} = winterSnow.shoveler;
      const snow = floorMass();
      winterSnow.stepShoveler(.05, t);
      const child = winterSnow.shoveler;
      maxChunks = Math.max(maxChunks, winterSnow.chunks.length);
      if (child) states.add(child.state);
      if (load && !child?.load) drops.push({x, returned: floorMass() - snow});
      if (child?.load && child.x > 0 && child.x < winterSnow.width && !loadEllipses) {
        ctx.ellipse = () => loadEllipses++;
        try { winterSnow.drawShoveler(ctx); }
        finally { ctx.ellipse = originalEllipse; }
      }
    }
    return {states: [...states], complete: !winterSnow.shoveler, t, next: winterSnow.shovelNext,
      loadEllipses, maxChunks, drops, removed:initialSnow-floorMass(), cleared:winterSnow.clearedMass};
  })()`);
  assert(episode.states.includes('scoop') && episode.states.includes('carry'));
  assert(episode.loadEllipses > 0, 'The child visibly carries a scoop of snow before leaving');
  assert(episode.drops.length > 0, 'At least one load is removed from the scene');
  assert(episode.drops.every(({x, returned}) => (x < 0 || x > 844) && returned === 0), 'Every load disappears beyond a physical edge without returning to the pile');
  assert.equal(episode.maxChunks, 0, 'Carried snow never becomes another airborne object');
  assert(episode.removed > 0, 'The child reduces the accumulated bank');
  close(episode.removed, episode.cleared, 'Cleared mass accounts for all snow carried offscreen');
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
stormFrontsAndSnowCollection();
villageSnowAtMultipleDepths();
neighbouringDepositsJoinAcrossTheSlope();
terrainSnowEasesBetweenCacheUpdates();
childFinishesAndAdapts();
childClearsTheVillageRoad();
villageRoadClearingExpandsAndSnowsOver();
stormBlowsSnowBackAcrossTheRoad();
console.log('PASS storm and responsive snow budgets, continuous ground cover, village surface landings, expanding shovel routes, and path refill.');
