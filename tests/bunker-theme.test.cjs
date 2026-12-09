const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { harness, html } = require('./spotdeck.test.cjs');

const preferenceKey = 'spotdeck.facePreferences';
const surfaces = ['bunkerRoom', 'bunkerLights', 'bunkerCrowd'];
const facePanelId = 'playerFacePanel';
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
    bunkerLedWall: rectangle(width*.19, height*.40, width*.62, height*.22),
    bunkerDj: rectangle(width*.41, height*.48, width*.18, height*.21),
    bunkerBooth: rectangle(width*.35, height*.68, width*.30, height*.13),
    trackArtwork: rectangle(width*.23, height*.44, height*.15, height*.15),
    trackSummary: rectangle(width*.37, height*.44, width*.14, height*.12),
    art: rectangle(width*.23, height*.44, height*.15, height*.15),
    vibeFace: rectangle(width*.44, height*.50, width*.12, height*.19),
    homeLyrics: rectangle(width*.54, height*.44, width*.21, height*.13),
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
  const dj = methods(h.nodes.get('bunkerDj'));
  const originals = [['trackArtwork',wall],['trackSummary',wall],['homeLyrics',wall],[facePanelId,dj]].map(([id,destination]) => {
    const node = methods(h.nodes.get(id));
    const parent = h.document.createElement('div');
    const trailing = h.document.createElement('span');
    parent.append(node, trailing);
    return {node, parent, trailing, destination};
  });
  const face = methods(h.nodes.get('vibeFace'));
  h.nodes.get(facePanelId).appendChild(face);
  return {face, originals};
}

test('Techno Bunker positions the LED wall low and layers lights above the actual DJ', () => {
  const picker = html.match(/<select\b[^>]*id="seasonSetting"[^>]*>([\s\S]*?)<\/select>/)?.[1];
  assert.match(picker ?? '', /<option value="bunker">/);
  assert.equal([...html.matchAll(/\bid="homeLyrics"/g)].length, 1, 'The same home lyrics are reused by every theme');
  assert.equal([...html.matchAll(/\bid="vibeFace"/g)].length, 1, 'The same interactive Smiley is reused by every theme');
  const sceneStart = html.search(/<div\b[^>]*id="bunkerScenery"/);
  const sceneEnd = html.search(/<canvas\b[^>]*id="newYearCanvas"/);
  assert(sceneStart >= 0 && sceneEnd > sceneStart);
  const scene = html.slice(sceneStart, sceneEnd);
  assert(!/aria-hidden="true"/.test(scene.slice(0,scene.indexOf('>'))), 'Stage text is available to assistive technology');
  for (const id of surfaces) assert.match(scene, new RegExp(`<canvas\\b(?=[^>]*id="${id}")(?=[^>]*aria-hidden="true")`));
  const layerIds = ['bunkerRoom','bunkerLedWall','bunkerDj','bunkerLights','bunkerCrowd'];
  for (const id of [...layerIds,'bunkerBooth']) assert(scene.includes(`id="${id}"`));
  assert(!/aria-hidden="true"/.test(scene.match(/<[^>]+\bid="bunkerDj"[^>]*>/)?.[0] ?? ''), 'The DJ slot keeps the Smiley accessible');
  const css = html.match(/<style\b[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? '';
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const layerOf = id => blocks.flatMap(([,selector,body]) =>
    selector.includes(`#${id}`) ? [...body.matchAll(/z-index\s*:\s*(\d+)/g)].map(([,level])=>Number(level)) : []);
  for (const [order, id] of layerIds.entries()) {
    const indexes = layerOf(id);
    assert(indexes.includes(order), `${id} has a defined stacking level`);
  }
  assert(blocks.some(([,selector,body]) => selector.trim() === '#bunkerBooth' && /visibility\s*:\s*hidden/.test(body)),
    'The invisible booth marker supplies geometry for the rendered booth');
  assert(blocks.some(([,selector,body]) => selector.trim() === '#bunkerScenery' &&
    /isolation\s*:\s*isolate/.test(body) && /pointer-events\s*:\s*none/.test(body)));
  const shellAbove = blocks.some(([,selector,body]) => selector.trim() === '.shell' && /z-index\s*:\s*[1-9]/.test(body));
  assert(shellAbove && layerOf('bunkerScenery').includes(0), 'The stage scenery is behind the player controls');
  const bunkerStyle = blocks.find(([,selector])=>selector.trim()==='.app[data-season="bunker"]')?.[2] ?? '';
  assert.match(bunkerStyle,/--bunker-unit-y:min\(\.111111111dvh,\.103125vw\)/);
  assert.match(bunkerStyle,/--bunker-origin-y:calc\(45dvh - 405 \* var\(--bunker-unit-y\)\)/);
  assert.match(bunkerStyle,/--bunker-wall-top:calc\(var\(--bunker-origin-y\) \+ 300 \* var\(--bunker-unit-y\)\)/);
  assert.match(bunkerStyle,/--bunker-wall-x:28\.875vw;--bunker-wall-width:39\.3125vw/);
  const portraitStyle=blocks.find(([,selector,body])=>selector.trim()==='.app[data-season="bunker"]'&&body.includes('--bunker-wall-width:60vw'))?.[2];
  assert(portraitStyle && portraitStyle.includes('489 * var(--bunker-unit-y)'),'The wider portrait screen keeps its bottom edge anchored to the studio wall');
  const wallStyle = blocks.find(([,selector])=>selector.trim()==='#bunkerLedWall')?.[2] ?? '';
  assert.match(wallStyle,/top\s*:\s*var\(--bunker-wall-top\)/);
  const raster = blocks.filter(([,selector])=>selector.includes('#bunkerLedWall')&&/::before|::after/.test(selector))
    .map(([,selector,body])=>`${selector} {${body}}`).join('\n');
  assert.match(raster,/repeating-linear-gradient\(90deg[^;]*repeating-linear-gradient\(0deg/s, 'The LED wall shows both axes of its modular panel seams');
  assert.match(raster,/mask-size\s*:\s*var\(--bunker-pixel-pitch\)/, 'Individual LED pixels use a dedicated pitch');
  assert(blocks.some(([,selector,body]) => selector.trim() === '#bunkerCoverPixels' && /image-rendering\s*:\s*pixelated/.test(body)));
  assert(blocks.some(([,selector,body]) => selector.trim() === '#bunkerDj .face-panel' &&
    /position\s*:\s*fixed/.test(body) && /width\s*:/.test(body) && /height\s*:/.test(body)));
  assert(blocks.some(([,selector,body]) => selector.trim() === '#bunkerDj .vibe-face' &&
    /pointer-events\s*:\s*auto/.test(body)), 'The original face still receives its own pointer events');
  assert(blocks.some(([,selector,body]) => selector.includes('bunker') && /party-progress|#partyProgress/.test(selector) &&
    /position\s*:\s*absolute/.test(body)), 'The Party progress bar is out of the LED wall layout flow');
});

test('Bunker responsive stage landmarks stay inside the screen and align across orientations', () => {
  const h=fixture();
  const viewports=[[1920,1080],[1366,768],[1600,600],[844,390],[667,375],[390,844],[320,568],[768,1024]];
  for(const [w,height] of viewports){
    const frame=h.run(`BunkerScene.bunkerStageFrame(${w},${height})`);
    const unit=Math.min(height/900,1.65*w/1600),originY=.45*height-405*unit;
    const projectY=coordinate=>originY+coordinate*unit;
    const portrait=w<height,wallBottom=projectY(489);
    const wallHeight=portrait?Math.min(188,Math.max(108,290*unit)):189*unit;
    const wallWidth=w*(portrait?.60:.393125);
    assert(Math.abs(frame.point(462,489)[1]-wallBottom)<.001, 'Screen agrees with the room in '+w+'x'+height);
    assert(wallWidth>=Math.min(w*.393,190) && wallBottom-wallHeight>0 && wallBottom<height);
    const faceSize=163*unit,faceTop=projectY(391),eyes=faceTop+faceSize*.411;
    const desk=frame.point(790,503);
    assert(Math.abs(desk[0]-.493875*w)<w*.001);
    assert(eyes<desk[1] && desk[1]<faceTop+faceSize);
    assert(wallBottom>eyes && wallBottom<desk[1], 'The face stands in front of the bottom of the wall');
  }
});

test('Bunker paints on the main animation loop and preserves stage lighting across theme and reload', () => {
  const h = fixture({preferences:stagePreferences});
  const {face, originals} = addParentLinks(h);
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
  for (const {node,destination} of originals) assert.equal(node.parentNode, destination);
  assert.equal(face.parentNode,h.nodes.get(facePanelId));
  assert.equal(h.frames.size, 1);
  for (const canvas of stages) {
    assert.equal(canvas.hidden, false);
    assert(canvas.width > 0 && canvas.height > 0 && canvas.width*canvas.height < 5000000);
    assert(canvas.getContext().calls > 0);
  }
  const cover = h.nodes.get('bunkerCoverPixels');
  const image = h.nodes.get('art');
  assert.equal(cover.hidden,true);
  image.dataset.src='https://i.scdn.co/image/bunker-demo';
  image.setAttribute('src',image.dataset.src);
  Object.assign(image,{complete:true,naturalWidth:640,naturalHeight:480});
  h.event(image,'load');
  assert.equal(cover.hidden,false);
  assert(cover.getContext().calls>0,'The LED raster reuses the already-loaded album cover');
  assert.equal(image.getAttribute('src'),image.dataset.src);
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
  assert.equal(cover.hidden,true);
  assert.equal(image.getAttribute('src'),image.dataset.src);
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
  const h = fixture({preferences:{party:true}});
  addParentLinks(h);
  change(h, 'seasonSetting', 'bunker');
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
  assert.equal(h.nodes.get(facePanelId).parentNode,h.nodes.get('bunkerDj'));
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
  assert.equal(h.nodes.get(facePanelId).parentNode,h.nodes.get('bunkerDj'));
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

test('Bunker bar transfers the glass at on-screen coordinates during the shared animation', () => {
  const h = fixture({preferences:{season:'bunker'}});
  const start = html.indexOf('  const BunkerScene=');
  const end = html.indexOf('  const bunkerCueLooks', start);
  assert(start>=0&&end>start);
  const source = html.slice(start,end).replace(/return\s*\{\s*drawBunkerRoom\s*,[^}]*\};/, exports => `
    const renderService = drawBunkerService;
    drawBunkerService = (...args) => {
      const before = args[0].calls;
      const clipped = crowdClipActive();
      const result = renderService(...args);
      noteService(args[0].calls > before, clipped);
      return result;
    };
    const planTrip = bunkerCrowdTrip;
    bunkerCrowdTrip = (...args) => {
      const trip = planTrip(...args);
      if (trip) noteTrip(trip);
      return trip;
    };
    const renderGlass = bunkerCounterGlass;
    bunkerCounterGlass = (ctx,x,y,r,liquid,opacity=1) => {
      if(liquid>.85&&opacity>.05)noteGlass(x,y);
      return renderGlass(ctx,x,y,r,liquid,opacity);
    };
    ${exports}`);
  const trips = [];
  const servicePaints = [];
  const glasses = [];
  const ctx = h.nodes.get('bunkerCrowd').getContext();
  let crowdClipped = false;
  const clear = ctx.clearRect;
  ctx.clearRect = function(...args) { crowdClipped=false; clear.apply(this,args); };
  ctx.clip = () => { crowdClipped=true; };
  const instrumented = vm.runInNewContext(`${source}\nBunkerScene`, {
    BunkerCast: cast,
    crowdClipActive: ()=>crowdClipped,
    noteService: (painted,clipped)=>servicePaints.push({painted,clipped}),
    noteTrip: trip=>trips.push(trip),
    noteGlass: (x,y)=>glasses.push({x,y}),
  });
  h.context.instrumentedCrowd = instrumented.drawBunkerCrowd;
  h.run('BunkerScene.drawBunkerCrowd=instrumentedCrowd');
  const originalSettings = h.store.get(preferenceKey);
  const originalRequests = h.requests.length;
  click(h,'previewBunker');
  h.step(14500,80);
  const handovers = trips.filter(trip=>Number.isFinite(trip.serviceX)&&Number.isFinite(trip.serviceY));
  assert(handovers.length>0, 'The fixture goes through a real handover');
  for (const {serviceX,serviceY,handX,handY} of handovers) {
    assert(serviceX>0&&serviceX<=h.window.innerWidth&&serviceY>0&&serviceY<=h.window.innerHeight);
    assert.equal(handX,serviceX);
    assert.equal(handY,serviceY);
  }
  const {serviceX,serviceY} = handovers[0];
  assert(glasses.some(({x,y})=>Math.hypot(x-serviceX,y-serviceY)<1), 'The filled glass reaches the same handover point');
  assert(servicePaints.some(({painted})=>painted), 'The service renderer paints through the same stage frame');
  assert(servicePaints.every(({clipped})=>!clipped), 'The crowd silhouette clip never crops bar service');
  assert.equal(h.frames.size,1);
  assert.equal(h.run('playback'),null);
  assert.equal(h.store.get(preferenceKey),originalSettings);
  assert.equal(h.requests.length,originalRequests);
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

// Probe the vector fallback without a browser canvas. The production renderer
// supplies the paths and transforms. Sampling their nonzero coverage catches
// holes in the head and gaps between articulated trouser sections.
function crowdCoverage() {
  let m=[1,0,0,1,0,0], contours=[],pen, point;
  const stack=[],fills=[];
  const transform=(x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
  const add=(x,y)=>{ assert(Number.isFinite(x)&&Number.isFinite(y));point=[x,y];pen.push(transform(x,y)); };
  const ctx={globalAlpha:1,globalCompositeOperation:'source-over',
    save(){stack.push([m.slice(),this.fillStyle,this.globalAlpha,this.globalCompositeOperation]);},
    restore(){assert(stack.length);[m,this.fillStyle,this.globalAlpha,this.globalCompositeOperation]=stack.pop();},
    translate(x,y){const p=transform(x,y);m[4]=p[0];m[5]=p[1];},
    scale(x,y){m[0]*=x;m[1]*=x;m[2]*=y;m[3]*=y;},
    rotate(a){const [x,y,z,w]=m,c=Math.cos(a),s=Math.sin(a);m[0]=x*c+z*s;m[1]=y*c+w*s;m[2]=z*c-x*s;m[3]=w*c-y*s;},
    beginPath(){contours=[];pen=null;},moveTo(x,y){pen=[];contours.push(pen);add(x,y);},lineTo:add,
    quadraticCurveTo(cx,cy,x,y){const [px,py]=point;for(let i=1;i<=12;i++){const t=i/12,u=1-t;add(u*u*px+2*u*t*cx+t*t*x,u*u*py+2*u*t*cy+t*t*y);}},
    bezierCurveTo(ax,ay,bx,by,x,y){const [px,py]=point;for(let i=1;i<=16;i++){const t=i/16,u=1-t;add(u**3*px+3*u*u*t*ax+3*u*t*t*bx+t**3*x,u**3*py+3*u*u*t*ay+3*u*t*t*by+t**3*y);}},
    ellipse(x,y,rx,ry,r,a,b){pen=[];contours.push(pen);for(let i=0;i<=30;i++){const p=a+(b-a)*i/30,dx=rx*Math.cos(p),dy=ry*Math.sin(p);add(x+dx*Math.cos(r)-dy*Math.sin(r),y+dx*Math.sin(r)+dy*Math.cos(r));}},
    closePath(){if(pen?.length)pen.push(pen[0]);},setLineDash(){},stroke(){},
    fill(rule='nonzero'){fills.push({contours,rule,ink:this.fillStyle,alpha:this.globalAlpha});},
  };
  function winding(poly,x,y){let v=0;for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],k=(b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]);if(a[1]<=y&&b[1]>y&&k>0)v++;if(a[1]>y&&b[1]<=y&&k<0)v--;}return v;}
  function inkAt(x,y){for(let i=fills.length-1;i>=0;i--){const f=fills[i],v=f.contours.reduce((n,p)=>n+winding(p,x,y),0);if(f.alpha>.9&&(f.rule==='evenodd'?Math.abs(v)%2:v!==0))return f.ink;}return null;}
  return {ctx,fills,inkAt};
}
const cast = require('../assets/bunker-cast.js');

test('All eighteen articulated dancers keep a solid skull as their shoulders and heads turn',()=>{
  assert.equal(cast.characters.length,18);
  for(let id=0;id<18;id++)for(const phase of [.04,.21,.53,.74]){
    const p=crowdCoverage(),opts={x:150,footY:250,scale:1.24,phase,light:1};
    const {head}=cast.draw(p.ctx,id,opts);
    for(const dx of [-3,0,3])for(const dy of [-3.1,0,3.1]){
      assert(p.inkAt(head.x+dx*opts.scale,head.y+dy*opts.scale),`${cast.characters[id].name} has a solid head center at phase ${phase}`);
    }
    assert(new Set(p.fills.map(item=>item.ink)).size>=9,'Separate clothing, hair, skin and shoes retain their own materials');
    assert.equal(p.ctx.globalAlpha,1);
  }
});

test('Planted shoes and filled trouser legs preserve natural body proportions across every silhouette',()=>{
  for(let id=0;id<18;id++)for(const phase of [.06,.26,.56,.81]){
    const p=crowdCoverage(),opts={x:150,footY:250,scale:1,phase,light:1};
    const pose=cast.pose(id,opts),{head}=cast.draw(p.ctx,id,opts);
    const world=(v,dx=0,dy=0)=>{const a=v[2]*Math.PI/180;return [opts.x+v[0]+v[3]*dx*Math.cos(a)-v[4]*dy*Math.sin(a),opts.footY-78+v[1]+v[3]*dx*Math.sin(a)+v[4]*dy*Math.cos(a)];};
    const projectedHeight=opts.footY-head.y+13,hipY=world(pose.pelvis)[1];
    const share=(opts.footY-hipY)/projectedHeight;
    assert(share>.42&&share<.53,`Trouser height ${share} is proportional to the complete body`);
    const shoes=['l','r'].map(side=>world(pose[side+'Shoe'],0,5.6)[1]);
    assert(Math.abs(Math.max(...shoes)-opts.footY)<1.9,'One shoe stays planted during every phase');
    for(const side of ['l','r'])for(const [part,halfWidth] of [['Thigh',3.3],['Shin',2.4]]){
      const segment=pose[side+part];
      for(const dx of [-halfWidth,0,halfWidth])assert(p.inkAt(...world(segment,dx,17)),`Filled fabric spans the ${side} ${part}`);
    }
  }
});
