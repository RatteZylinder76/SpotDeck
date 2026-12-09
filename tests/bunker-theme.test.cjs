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
  const wallTop = Number(bunkerStyle.match(/--bunker-wall-top\s*:\s*([\d.]+)dvh/)?.[1]);
  assert(wallTop>=39 && wallTop<=43, 'The LED wall sits lower in the desktop stage composition');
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

// Small software coverage probe for Canvas' nonzero fill rule. It flattens the
// actual painted paths, so opposite-winding hair/body overlaps cannot hide in a
// mock which merely counts fill calls.
function crowdPaintProbe() {
  let paths=[],path=null;
  const paints=[],states=[];
  const point=(x,y)=>{assert(Number.isFinite(x)&&Number.isFinite(y));path.push([x,y]);};
  const ctx={globalAlpha:1,globalCompositeOperation:'source-over',fillStyle:'#080a11',
    beginPath(){paths=[];path=null;},
    moveTo(x,y){path=[];paths.push(path);point(x,y);},lineTo:point,
    quadraticCurveTo(cx,cy,x,y){const start=path.at(-1);for(let n=1;n<=20;n++){const t=n/20,s=1-t;point(s*s*start[0]+2*s*t*cx+t*t*x,s*s*start[1]+2*s*t*cy+t*t*y);}},
    bezierCurveTo(ax,ay,bx,by,x,y){const start=path.at(-1);for(let n=1;n<=24;n++){const t=n/24,s=1-t;point(s*s*s*start[0]+3*s*s*t*ax+3*s*t*t*bx+t*t*t*x,s*s*s*start[1]+3*s*s*t*ay+3*s*t*t*by+t*t*t*y);}},
    ellipse(x,y,rx,ry,rotation,start,end,anticlockwise=false){const span=(anticlockwise?-1:1)*Math.abs(end-start);for(let n=0;n<=36;n++){const a=start+span*n/36,xx=Math.cos(a)*rx,yy=Math.sin(a)*ry;point(x+xx*Math.cos(rotation)-yy*Math.sin(rotation),y+xx*Math.sin(rotation)+yy*Math.cos(rotation));}},
    closePath(){if(path?.length)point(...path[0]);},
    rect(x,y,w,h){this.moveTo(x,y);point(x+w,y);point(x+w,y+h);point(x,y+h);this.closePath();},
    fill(rule='nonzero'){const contours=paths.filter(p=>p.length>2).map(p=>p.map(x=>x.slice()));if(contours.length)paints.push({paths:contours,alpha:this.globalAlpha,operation:this.globalCompositeOperation,rule});},
    save(){states.push([this.globalAlpha,this.globalCompositeOperation,this.fillStyle]);},
    restore(){assert(states.length);[this.globalAlpha,this.globalCompositeOperation,this.fillStyle]=states.pop();},
    clearRect(){paints.length=0;},clip(){},createLinearGradient(){return{addColorStop(){}}},
  };
  const winding=(polygon,x,y)=>{let count=0;for(let i=0;i<polygon.length;i++){const a=polygon[i],b=polygon[(i+1)%polygon.length],cross=(b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]);if(a[1]<=y&&b[1]>y&&cross>0)count++;else if(a[1]>y&&b[1]<=y&&cross<0)count--;}return count;};
  return {ctx,paints,coverage(x,y){let alpha=0;for(const paint of paints){const turns=paint.paths.reduce((sum,p)=>sum+winding(p,x,y),0),inside=paint.rule==='evenodd'?Math.abs(turns)%2:turns!==0;if(inside)alpha=paint.operation==='destination-out'?alpha*(1-paint.alpha):paint.alpha+alpha*(1-paint.alpha);}return alpha;}};
}

function crowdRenderer(personHook) {
  const start=html.indexOf('  const BunkerScene='),end=html.indexOf('  const bunkerCueLooks',start);
  const source=html.slice(start,end).replace(/return\s*\{\s*drawBunkerRoom\s*,[^}]*\};/,`
    const renderPerson=bunkerCrowdPerson;
    bunkerCrowdPerson=(ctx,person,trip)=>{
      const pose=renderPerson(ctx,person,trip||{progress:0,stride:0,pickupX:person.x,pickupY:person.foot,aisleX:person.x,reach:0,cup:0,rim:0});
      notePerson(person,trip,pose);return trip?pose:null;
    };
    return {drawBunkerRoom,drawBunkerLight,drawBunkerCrowd,renderPerson};`);
  return vm.runInNewContext(`${source}\nBunkerScene`,{notePerson:personHook||(()=>{})});
}

test('Every Bunker head profile stays solid through poses and overlapping crowd bands',()=>{
  const renderer=crowdRenderer();
  for(let shape=0;shape<4;shape++)for(const turn of [-1,0,1])for(const arms of [0,.5,1]){
    const probe=crowdPaintProbe(),person={x:170,y:100,foot:385,head:22,body:49,variation:shape/3,shape,turn,
      hipShift:turn*3,shoulderShift:-turn*4,headShift:turn,armLeft:arms,armRight:1-arms,gestureLeft:shape%3,gestureRight:(shape+1)%3,top:15};
    const pose=renderer.renderPerson(probe.ctx,person,{progress:0,stride:0,pickupX:person.x,pickupY:person.foot,aisleX:person.x,reach:0,cup:0,rim:0});
    if(!probe.paints.length)probe.ctx.fill();
    for(const dx of [-.42,0,.42])for(const dy of [-.30,.15,.45])assert(probe.coverage(pose.skull+dx*pose.head,pose.y+dy*pose.head)>.99,`Shape ${shape}, turn ${turn}, arms ${arms}: skull interior must not become a nonzero-winding hole`);
    assert(probe.paints.length<=3,'Solid heads use at most a handful of fills per person');
  }
  for(const [w,h]of [[390,844],[844,390],[1920,1080]])for(const time of [0,2.4,6.8,11.3]){
    const probe=crowdPaintProbe(),heads=[],scene=crowdRenderer((_person,_trip,pose)=>heads.push(pose));
    probe.ctx.globalCompositeOperation='destination-out';probe.ctx.globalAlpha=.2;
    scene.drawBunkerCrowd(probe.ctx,w,h,{crowdTop:h*.72,stageY:h*.56,targetX:w*.48,compact:w<1000,reduced:false,bar:false},{time,playing:true,energy:.6});
    assert(heads.length>10);
    for(const head of heads)if(head.y>=h*.72&&head.y<h)assert(probe.coverage(head.skull,head.y)>.99,'Overlapping dancers cannot erase one another’s head');
    assert.equal(probe.ctx.globalCompositeOperation,'destination-out');assert.equal(probe.ctx.globalAlpha,.2,'Crowd restores its caller’s canvas state');
  }
});

test('Bunker trousers occupy about 45 percent of standing height and retain substantial width',()=>{
  const renderer=crowdRenderer();
  for(let shape=0;shape<4;shape++)for(const foot of [300,380,460]){
    const probe=crowdPaintProbe(),head=20,y=75,person={x:150,y,foot,head,body:45,variation:shape/3,shape,top:0,armLeft:0,armRight:0};
    renderer.renderPerson(probe.ctx,person,null);if(!probe.paints.length)probe.ctx.fill();
    const body=probe.paints[0].paths;
    const legs=body.filter(path=>Math.max(...path.map(p=>p[1]))>foot-head*.1&&Math.min(...path.map(p=>p[1]))<foot-head);
    assert.equal(legs.length,2,'Two trouser legs reach the standing floor');
    for(const leg of legs){
      const share=(foot-Math.min(...leg.map(p=>p[1])))/(foot-y+head*1.03),width=Math.max(...leg.map(p=>p[0]))-Math.min(...leg.map(p=>p[0]));
      assert(share>=.42&&share<=.49,`Leg share ${share} must leave a naturally longer torso`);
      assert(width>=head*.78&&width<=head*1.65,'Thighs/calves are filled trousers, rather than thin sticks');
    }
  }
  const probe=crowdPaintProbe(),person={x:150,y:90,foot:370,head:20,body:45,variation:.4,shape:3,top:0};
  const pose=renderer.renderPerson(probe.ctx,person,{progress:1,stride:0,pickupX:420,pickupY:390,aisleX:320,reach:1,cup:1,rim:1,handX:452,handY:290});
  assert.equal(pose.hand.x,452);assert.equal(pose.hand.y,290);assert.equal(pose.glass.x,452);assert.equal(pose.glass.y,290,'Longer torsos do not change the shared service handover point');
});
