const assert = require('node:assert/strict');
const test = require('node:test');
const { harness, html } = require('./spotdeck.test.cjs');

const preferenceKey = 'spotdeck.facePreferences';
const surfaces = ['bunkerRoom', 'bunkerLights', 'bunkerCrowd'];
const stagePreferences = {
  stageLighting: true,
  stageLightingIntensity: 'subtle',
  stageLightingDisabled: ['gobos'],
  stageShowStyle: 'mainstage',
};

function prepareCanvas(element) {
  const context = element.getContext('2d');
  context.canvas = element;
  context.rect ??= () => {};
  context.setLineDash ??= () => {};
  context.createRadialGradient ??= (x1, y1, innerRadius, x2, y2, outerRadius) => {
    assert([x1, y1, innerRadius, x2, y2, outerRadius].every(Number.isFinite));
    assert(innerRadius >= 0 && outerRadius >= 0);
    return { addColorStop(offset) { assert(offset >= 0 && offset <= 1); } };
  };
  return element;
}

function fixture({ width = 844, height = 390, dpr = 3, reduced = false, preferences, storage } = {}) {
  const h = harness({ width, height, dpr, reduced, storage, preferences: storage ? undefined : {
    season: 'off', tempoLookup: false, homeLyrics: true, surprises: false, ...preferences,
  } });
  for (const id of [...surfaces, 'stageLightingCanvas']) prepareCanvas(h.nodes.get(id));
  const createElement = h.document.createElement;
  h.document.createElement = tag => {
    const element = createElement(tag);
    return tag === 'canvas' ? prepareCanvas(element) : element;
  };
  const rectangle = (x, y, w, h) => ({x, y, left:x, top:y, width:w, height:h, right:x+w, bottom:y+h});
  const objects = {
    sceneSafeArea: rectangle(16, 8, width-32, height-16),
    bunkerLedWall: rectangle(width*.19, height*.18, width*.62, height*.36),
    bunkerBooth: rectangle(width*.35, height*.68, width*.30, height*.13),
    art: rectangle(width*.23, height*.27, height*.19, height*.19),
    vibeFace: rectangle(width*.44, height*.50, width*.12, height*.19),
    homeLyrics: rectangle(width*.51, height*.27, width*.24, height*.13),
  };
  for (const [id, bounds] of Object.entries(objects)) h.nodes.get(id).getBoundingClientRect = () => bounds;
  h.window.getComputedStyle = node => ({ display: node.hidden ? 'none' : 'block', opacity: '1', visibility: 'visible' });
  return h;
}

function change(h, id, value) {
  const control = h.nodes.get(id);
  if (typeof value === 'boolean') control.checked = value;
  else control.value = value;
  h.event(control, 'change');
}

function click(h, id) { h.event(h.nodes.get(id), 'click'); }
function saved(h) { return JSON.parse(h.store.get(preferenceKey)); }
function assertStagePreferences(h) {
  const settings = saved(h);
  for (const [name, value] of Object.entries(stagePreferences)) assert.deepEqual(settings[name], value, name);
}

function addParentLinks(h) {
  const methods = node => {
    node.remove = () => {
      const owner = node.parentNode;
      if (!owner) return;
      owner.children.splice(owner.children.indexOf(node), 1);
      node.parentNode = null;
    };
    node.insertBefore = (child, anchor) => {
      child.remove();
      const index = anchor == null ? node.children.length : node.children.indexOf(anchor);
      assert(index >= 0, 'Existing sibling belongs to this parent');
      node.children.splice(index, 0, child);
      child.parentNode = node;
      return child;
    };
    node.appendChild = child => node.insertBefore(child, null);
    node.append = (...children) => children.forEach(node.appendChild);
    Object.defineProperties(node, {
      parentElement: {get: () => node.parentNode ?? null},
      nextSibling: {get: () => node.parentNode?.children[node.parentNode.children.indexOf(node)+1] ?? null},
    });
    return node;
  };
  const element = h.document.createElement;
  h.document.createElement = tag => methods(element(tag));
  h.document.createComment = () => methods(element());
  const wall = methods(h.nodes.get('bunkerLedWall'));
  const originals = ['trackArtwork', 'trackSummary', 'homeLyrics'].map(id => {
    const node = methods(h.nodes.get(id));
    const parent = h.document.createElement('div');
    const trailing = h.document.createElement('span');
    parent.append(node, trailing);
    return {node, parent, trailing};
  });
  return {wall, originals};
}

test('Techno Bunker keeps the accessible player wall between the room and light layers', () => {
  const picker = html.match(/<select\b[^>]*id="seasonSetting"[^>]*>([\s\S]*?)<\/select>/)?.[1];
  assert.match(picker ?? '', /<option value="bunker">/);
  assert.equal([...html.matchAll(/\bid="homeLyrics"/g)].length, 1, 'The same home lyrics are reused by every theme');
  const sceneStart = html.search(/<div\b[^>]*id="bunkerScenery"/);
  const sceneEnd = html.search(/<canvas\b[^>]*id="newYearCanvas"/);
  assert(sceneStart >= 0 && sceneEnd > sceneStart);
  const scene = html.slice(sceneStart, sceneEnd);
  assert(!/aria-hidden="true"/.test(scene.slice(0,scene.indexOf('>'))), 'Stage text is available to assistive technology');
  for (const id of surfaces) assert.match(scene, new RegExp(`<canvas\\b(?=[^>]*id="${id}")(?=[^>]*aria-hidden="true")`));
  for (const id of ['bunkerRoom','bunkerLedWall','bunkerLights','bunkerCrowd','bunkerBooth']) assert(scene.includes(`id="${id}"`));
  assert(scene.indexOf('id="bunkerRoom"') < scene.indexOf('id="bunkerLedWall"'));
  assert(scene.indexOf('id="bunkerLedWall"') < scene.indexOf('id="bunkerLights"'));
  const css = html.match(/<style\b[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? '';
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const layerOf = id => blocks.flatMap(([,selector,body]) =>
    selector.includes(`#${id}`) ? [...body.matchAll(/z-index\s*:\s*(\d+)/g)].map(([,level])=>Number(level)) : []);
  for (const [order, id] of ['bunkerRoom','bunkerLedWall','bunkerLights','bunkerCrowd'].entries()) {
    const indexes = layerOf(id);
    assert(indexes.includes(order), `${id} has a defined stacking level`);
  }
  assert(blocks.some(([,selector,body]) => selector.trim() === '#bunkerBooth' && /visibility\s*:\s*hidden/.test(body)),
    'The invisible booth marker supplies geometry for the rendered booth');
  assert(blocks.some(([,selector,body]) => selector.trim() === '#bunkerScenery' &&
    /isolation\s*:\s*isolate/.test(body) && /pointer-events\s*:\s*none/.test(body)));
  const shellAbove = blocks.some(([,selector,body]) => selector.trim() === '.shell' && /z-index\s*:\s*[1-9]/.test(body));
  assert(shellAbove && layerOf('bunkerScenery').includes(0), 'The stage scenery is behind the player controls');
  assert(blocks.some(([,selector,body]) => selector.includes('bunker') && selector.includes('.face-panel') &&
    /position\s*:\s*fixed/.test(body) && /width\s*:/.test(body) && /height\s*:/.test(body)));
  assert(blocks.some(([,selector,body]) => selector.includes('bunker') && /party-progress|#partyProgress/.test(selector) &&
    /position\s*:\s*absolute/.test(body)), 'The Party progress bar is out of the LED wall layout flow');
});

test('Bunker paints on the main animation loop and preserves stage lighting across theme and reload', () => {
  const h = fixture({preferences:stagePreferences});
  const {wall, originals} = addParentLinks(h);
  const stages = surfaces.map(id => h.nodes.get(id));
  change(h, 'seasonSetting', 'bunker');
  h.step(180, 34);
  assert.equal(h.run('activeSeason()'), 'bunker');
  assert.equal(h.nodes.get('app').dataset.season, 'bunker');
  assert.equal(h.run('runtime.bunkerWorld.enabled'), true);
  assert(h.run('runtime.bunkerWorld.layout'), 'Bunker geometry is initialized');
  assert.equal(h.run('playback'), null, 'The stage also works before connecting Spotify');
  assert.equal(saved(h).season, 'bunker');
  assert.equal(saved(h).homeLyrics, true);
  assertStagePreferences(h);
  for (const {node} of originals) assert.equal(node.parentNode, wall);
  assert.equal(h.frames.size, 1);
  for (const canvas of stages) {
    assert.equal(canvas.hidden, false);
    assert(canvas.width > 0 && canvas.height > 0 && canvas.width*canvas.height < 5000000);
    assert(canvas.getContext().calls > 0);
  }
  for (const [width, height] of [[390,844],[3840,2160]]) {
    h.window.innerWidth = width;
    h.window.innerHeight = height;
    h.event(h.window, 'resize');
    h.step(120);
    assert.equal(h.run('runtime.bunkerWorld.layout.width'), width);
    assert.equal(h.run('runtime.bunkerWorld.layout.height'), height);
    for (const [index,canvas] of stages.entries()) {
      assert(canvas.width*canvas.height < (index===0 ? 1255000 : 825000), 'Physical-size canvas allocation stays bounded');
    }
  }

  const reloaded = fixture({storage:{[preferenceKey]:h.store.get(preferenceKey)}});
  reloaded.step(100);
  assert.equal(reloaded.nodes.get('seasonSetting').value, 'bunker');
  assert.equal(reloaded.run('runtime.bunkerWorld.enabled'), true);
  assertStagePreferences(reloaded);

  assert.equal(h.nodes.get('bunkerFlashSetting').checked, false);
  change(h, 'bunkerFlashSetting', true);
  assert.equal(h.nodes.get('bunkerFlashSetting').checked, true);
  change(h, 'seasonSetting', 'off');
  h.step(120);
  assert.equal(saved(h).season, 'off');
  assert.equal(h.run('runtime.bunkerWorld.enabled'), false);
  assertStagePreferences(h);
  assert(stages.every(canvas => canvas.hidden));
  assert.equal(h.nodes.get('bunkerFlashSetting').checked, false, 'Flash opt-in resets when leaving the theme');
  for (const {node,parent,trailing} of originals) {
    assert.equal(node.parentNode, parent);
    assert.equal(node.nextSibling, trailing, 'The original player element order is restored');
  }
  const stopped = stages.map(canvas => canvas.getContext().calls);
  const outsideBunker = h.store.get(preferenceKey);
  click(h, 'previewBunker');
  h.step(500);
  assert.deepEqual(stages.map(canvas => canvas.getContext().calls), stopped);
  assert.equal(h.store.get(preferenceKey), outsideBunker);
  assert.equal(h.nodes.get('stageLightingSetting').checked, true);
  const overlay = h.nodes.get('stageLightingCanvas');
  const before = overlay.getContext().calls;
  h.run('renderPlayback({item:{type:"track",id:"lighting",duration_ms:120000},device:{id:"speaker"},progress_ms:300, is_playing:true})');
  h.step(180);
  assert.equal(overlay.hidden, false);
  assert(overlay.getContext().calls > before, 'Existing stage lighting still draws outside the Bunker');
  assert.equal(h.frames.size, 1);
});

test('Bunker preview advances without Spotify, ends, and respects reduced motion', () => {
  const h = fixture({ reduced:true, preferences:{ season:'bunker' } });
  h.step(100);
  const flash = h.nodes.get('bunkerFlashSetting');
  const start = h.store.get(preferenceKey);
  assert.equal(flash.checked, false);
  assert.equal(flash.disabled, true);
  click(h, 'previewBunker');
  assert(h.run('runtime.bunkerWorld.preview'));
  const seen = new Set();
  for (let second = 0; second < 45; second++) {
    h.step(1000, 100);
    seen.add(h.run('runtime.bunkerWorld.scene'));
    assert.equal(h.run('runtime.bunkerWorld.light.flash'), 0);
    assert.equal(h.frames.size, 1);
  }
  assert(seen.size > 1, 'Preview traverses more than one scene');
  assert.equal(h.run('runtime.bunkerWorld.preview'), null);
  const rest = h.run('runtime.bunkerWorld.scene');
  h.step(5000, 100);
  assert.equal(h.run('runtime.bunkerWorld.scene'), rest);
  assert.equal(h.store.get(preferenceKey), start);
  assert.equal(h.run('playback'), null);
  assert.equal(h.requests.filter(({options}) => ['PUT','POST','DELETE'].includes(options.method)).length, 0);
  h.document.visibilityState = 'hidden';
  h.event(h.document, 'visibilitychange');
  assert.equal(h.frames.size, 0);
});

test('Hiding and waking Party controls skips the Bunker face transition and preserves stage anchors', () => {
  const h = fixture({preferences:{season:'bunker',party:true}});
  const dock = h.document.createElement('div');
  const face = h.nodes.get('vibeFace');
  let faceLayoutReads = 0;
  let faceAnimations = 0;
  const panel = {
    getBoundingClientRect() { faceLayoutReads++; return face.getBoundingClientRect(); },
    animate() { faceAnimations++; return {cancel(){}}; },
  };
  h.document.querySelector = selector => selector === '.controls' ? dock : selector === '.face-panel' ? panel : null;
  h.run('renderPlayback({item:{type:"track",id:"bunker-party",duration_ms:120000},device:{id:"speaker"},progress_ms:30000,is_playing:true},{forceClock:true})');
  h.step(7500, 100);
  const anchors = () => h.run('JSON.stringify({wall:runtime.bunkerWorld.layout.wall,booth:runtime.bunkerWorld.layout.booth})');
  const geometry = anchors();
  const readsBefore = faceLayoutReads;
  h.step(650, 50);
  assert.equal(h.nodes.get('app').dataset.controlsHidden, 'true');
  assert.equal(dock.inert, true);
  assert.equal(h.nodes.get('partyProgress').hidden, false);
  assert(Number(h.nodes.get('partyProgress').getAttribute('aria-valuenow')) > 25);
  assert.equal(anchors(), geometry);
  assert.equal(faceLayoutReads, readsBefore);
  assert.equal(faceAnimations, 0);
  assert.equal(h.run('partyPresentation.faceBounds'), null);

  h.event(h.document, 'pointermove');
  h.step(80, 40);
  assert.equal(h.nodes.get('app').dataset.controlsHidden, 'false');
  assert.equal(dock.inert, false);
  assert.equal(anchors(), geometry);
  assert.equal(faceLayoutReads, readsBefore);
  assert.equal(faceAnimations, 0);
  assert.equal(h.frames.size, 1);
});

test('Preview ignores the session flash opt-in while ordinary motion is available', () => {
  const h = fixture();
  change(h, 'seasonSetting', 'bunker');
  h.step(100);
  const before = h.store.get(preferenceKey);
  change(h, 'bunkerFlashSetting', true);
  assert.equal(h.store.get(preferenceKey), before);
  click(h, 'previewBunker');
  const previewEnd = h.run('runtime.bunkerWorld.preview.end');
  assert(previewEnd > 0 && previewEnd < 45000);
  const seen = new Set();
  while (h.run('performance.now()') <= previewEnd) {
    h.step(80, 40);
    const look = h.run('runtime.bunkerWorld.light');
    assert.equal(look.flash, 0);
    seen.add(h.run('runtime.bunkerWorld.scene'));
  }
  assert(seen.has('drop'), 'The preview contains the accent-heavy cue');
});

test('Only opted-in, continuous local audio drops can trigger a Bunker accent', () => {
  const h = fixture({preferences:{season:'bunker'}});
  h.context.bunkerTestCue = {name:'break', source:'audio'};
  h.run(`runtime.bunkerWorld.director.update=function(){
    const {name,source}=bunkerTestCue;
    return this.cueFor(name,0,0,8,source);
  };
  renderPlayback({item:{type:'track',id:'local-club',duration_ms:120000},device:{id:'speaker'},progress_ms:5000,is_playing:true},{forceClock:true});`);
  const flash = () => h.run('runtime.bunkerWorld.light.flash');
  const show = (name, source='audio', duration=40) => {
    h.context.bunkerTestCue = {name,source};
    h.step(duration,40);
    assert.equal(h.run('runtime.bunkerWorld.scene'),name);
    return flash();
  };

  show('break','audio',160);
  assert.equal(show('drop'),0,'Live audio requires active opt-in');
  change(h,'bunkerFlashSetting',true);
  show('break');
  assert(show('drop')>.5,'A continuous, opted-in local drop produces a brief accent');
  show('break','audio',240);
  assert.equal(show('drop'),0,'The cooldown suppresses a second immediate accent');
  show('break','grid',2400);
  assert.equal(show('drop','grid'),0,'Beat-grid drops remain free of flashes');
  show('break','tempo');
  assert.equal(show('drop','tempo'),0,'Estimated-tempo drops remain free of flashes');

  show('break');
  assert(show('drop')>.5,'A later valid audio cue can trigger again');
  h.run('renderPlayback({...playback,progress_ms:30000},{forceClock:true})');
  h.step(40,40);
  assert.equal(flash(),0,'A seek cancels an active accent without replaying it');
});
