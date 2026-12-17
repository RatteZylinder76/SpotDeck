const test = require('node:test');
const assert = require('node:assert/strict');
const {harness} = require('./spotdeck.test.cjs');

function player(options = {}) {
  const ui = harness({width:844, height:390, preferences:{season:'edge', motion:'normal', tempoLookup:false}, ...options});
  const canvas = ui.nodes.get('edgeLightCanvas');
  const paint = canvas.getContext('2d');
  const vertices = [];
  paint.lineTo = (x, y) => vertices.push([x, y]);
  function sample() {
    vertices.length = 0;
    ui.run('EdgeLightWorld.tick(performance.now())');
    return vertices.slice();
  }
  return {ui, canvas, sample};
}
test('Edge pulses follow original song beats and transport changes through the shared clock', () => {
  const {ui, canvas, sample} = player();
  assert.equal(ui.frames.size, 1);
  ui.run('playback={item:{id:"song"},is_playing:true}; beatEngine.reset("catalog")');
  sample();
  assert.equal(canvas.dataset.source, 'waiting');
  assert.equal(sample().length, 0, 'No invented beat while tempo is unavailable');
  ui.run('beatEngine.setTempo(120,"catalog-tempo");beatEngine.factor=.5;beatEngine.anchor(1000,true,0,true)');
  const peak = sample();
  assert.equal(canvas.dataset.source, 'tempo');
  ui.run('beatEngine.anchor(1250,true,performance.now(),true)');
  assert.notDeepEqual(sample(), peak);
  ui.run('beatEngine.anchor(2000,true,performance.now(),true)');
  // Same pulse and same corner pair two beats later (the geometry also drifts over four).
  const next = sample();
  assert.equal(next.length, peak.length);
  for (const [x,y] of next) {
    assert(Number.isFinite(x) && Number.isFinite(y));
    assert(Math.min(Math.abs(x),Math.abs(y),Math.abs(844-x),Math.abs(390-y)) < 60, 'Center stays clear');
  }
  ui.run('playback.is_playing=false');
  sample();
  assert.equal(canvas.dataset.source, 'paused');
  assert.equal(sample().length, 0);
  ui.run('playback.is_playing=true;beatEngine.source="catalog-grid";beatEngine.beatMap=[0,500,1000,1500,2000,2500,3000];beatEngine.anchor(2000,true,performance.now(),true)');
  assert(sample().length > 0);
  assert.equal(canvas.dataset.source, 'grid');

  const modes = new Set();
  for (const motion of ['corners','orbit','tide']) {
    ui.run('EdgeLightWorld.setOptions('+JSON.stringify({motion,width:60,glow:45,palette:'polar'})+')');
    modes.add(JSON.stringify(sample()));
  }
  assert.equal(modes.size, 3, 'Each movement has a different profile around the screen');
  ui.run('EdgeLightWorld.setOptions({motion:"still",width:60,glow:45,palette:"polar"})');
  const steady = sample();
  assert(steady.length > 0);
  assert.equal(canvas.dataset.source, 'still');
  ui.run('beatEngine.anchor(2500,true,performance.now(),true)');
  assert.equal(sample().length, 0, 'Steady light is not repainted when the song advances');
  ui.run('EdgeLightWorld.setOptions({motion:"still",width:85,glow:45,palette:"polar"})');
  assert.notDeepEqual(sample(), steady, 'The static border responds to preference changes');
  ui.run('EdgeLightWorld.setOptions({motion:"corners"})');
  ui.run('facePreferences.motion="reduced"');
  sample(); assert.equal(canvas.dataset.source, 'reduced');
  assert.equal(sample().length, 0);
  ui.document.visibilityState='hidden';
  ui.run('facePreferences.motion="normal"');
  assert.equal(sample().length, 0);
  ui.run('facePreferences.season="winter"; applyPartyPreferences()');
  assert.equal(canvas.hidden, true);
  assert.equal(canvas.width, 1);
  assert.equal(canvas.height, 1);
});

test('Artwork colors sample once per cover and ignore a previous song or a rejected image', () => {
  const {ui, sample} = player();
  const art = ui.nodes.get('art');
  const images = [];
  ui.context.Image = class {constructor(){images.push(this);}};
  const originalCreate = ui.document.createElement;
  ui.document.createElement = tag => {
    const node=originalCreate(tag);
    if(tag==='canvas')node.getContext().getImageData=()=>{
      const data=new Uint8ClampedArray(24*24*4);
      for(let i=0;i<data.length;i+=4)data.set(i%12===0?[30,65,215,255]:[235,46,15,255],i);
      return {data};
    };
    return node;
  };
  art.dataset.src='https://i.scdn.co/image/song-a';sample();
  const old=images[0].onload;
  art.dataset.src='https://i.scdn.co/image/song-b';sample();
  const active=images[1];
  assert.equal(active.crossOrigin, 'anonymous');
  const style=ui.nodes.get('app').style;
  old();
  assert.equal(style['--edge-color-a'],'#ff935e');
  active.onload();
  assert.equal(style['--edge-color-a'],'#f13415');
  assert.equal(style['--edge-color-b'],'#2447dd');
  sample();assert.equal(images.length,2);
  art.dataset.src='https://i.scdn.co/image/song-c';sample();
  images[2].onerror();sample();
  assert.equal(style['--edge-color-a'],'#ff935e');
  assert.equal(images.length,3, 'A failed anonymous request is not retried on each animation frame');
  assert.equal(ui.requests.filter(r=>r.url.includes('/audio')).length,0);
});
