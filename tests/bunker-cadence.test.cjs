'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {harness}=require('./spotdeck.test.cjs');

// Count frame submissions in the real application RAF. Drawing itself is
// replaced so this tests frame pacing independently from the host CPU/GPU.
function fixture({w=1600,h=900,profile='quality',motion='normal'}={}) {
  const ui=harness({width:w,height:h,preferences:{season:'bunker',performance:profile,motion,tempoLookup:false,surprises:false}});
  const samples={crowd:[],lights:[],room:[]};ui.context.samples=samples;
  ui.nodes.get('bunkerRoom').getContext().createRadialGradient=()=>({addColorStop(){}});
  ui.nodes.get('bunkerLights').getContext().createRadialGradient=()=>({addColorStop(){}});
  ui.nodes.get('bunkerCrowd').getContext().rect=()=>{};
  ui.run(`
    BunkerScene.drawBunkerRoom=()=>samples.room.push(performance.now());
    BunkerScene.drawBunkerCrowd=(ctx,w,h,layout,look)=>samples.crowd.push([performance.now(),look.danceBeat,look.beat,look.time]);
    BunkerScene.drawBunkerLight=()=>samples.lights.push(performance.now());
    bunkerWorld.invalidate();
  `);
  ui.step(100,1000/60);
  return {ui,samples};
}
function clears(samples){for(const a of Object.values(samples))a.length=0}
function frames(ui,count,hz){for(let i=0;i<count;i++)ui.step(1000/hz,1000/hz+1);}
test('Bunker submits a smooth crowd stream with one application RAF on desktop, landscape phone, 120 Hz and TV',()=>{
  for(const [w,h,hz,profile,expected] of [
    [1600,900,60,'quality',120],[844,390,60,'quality',120],[390,844,60,'quality',120],
    [1920,1080,120,'quality',120],[3840,2160,60,'tv',60]
  ]){
    const {ui,samples}=fixture({w,h,profile});
    ui.run('bunkerWorld.previewShow()');frames(ui,10,hz);clears(samples);
    frames(ui,2*hz,hz);
    const count=samples.crowd.length,interval=2000/expected,label=w+'x'+h+' '+hz+'Hz '+profile;
    assert(Math.abs(count-expected)<=1,label+': '+count+' crowd paints in two seconds');
    for(let i=1;i<count;i++){
      const gap=samples.crowd[i][0]-samples.crowd[i-1][0];
      assert(Math.abs(gap-interval)<.2,label+': unexpected gap '+gap);
      assert(samples.crowd[i][1]>samples.crowd[i-1][1],label+': dance clock advanced');
    }
    assert(samples.lights.length<=63,'At most 30 lighting paints/s plus immediate cue changes');
    assert.equal(samples.room.length,0,'Static architecture is reused throughout');
    assert.equal(ui.frames.size,1,'All views share the same scheduled callback');
  }
});
test('Mild display timestamp jitter does not lose frames and a stalled callback never queues a catch-up burst',()=>{
  const {ui,samples}=fixture();ui.run('bunkerWorld.previewShow()');clears(samples);
  for(let i=0;i<120;i++){const dt=1000/60+(i%2?.54:-.54);ui.step(dt,dt+1);}
  assert(samples.crowd.length>=119);
  const a=samples.crowd.at(-1),n=samples.crowd.length;
  ui.step(450,451);
  const b=samples.crowd.at(-1);
  assert.equal(samples.crowd.length,n+1);
  assert(b[3]>a[3]&&b[3]-a[3]<=.0961,'Walking and bar service do not jump across the stalled interval');
  assert(b[1]>a[1]&&b[1]-a[1]<.29,'Pose advances monotonically with bounded catch-up');
  ui.document.visibilityState='hidden';ui.event(ui.document,'visibilitychange');
  assert.equal(ui.frames.size,0);const last=samples.crowd.length;ui.step(2000,250);assert.equal(samples.crowd.length,last);
});
test('Acquiring a beat grid or seeking keeps dancer poses continuous, leaves original light timing intact and freezes on pause',()=>{
  const {ui,samples}=fixture();
  ui.run(`
    playback={is_playing:true,item:{id:"dance",uri:"spotify:track:dance",type:"track",duration_ms:210000},device:{id:"speaker"}};
    beatEngine.bpm=120;
    let gridKnown=false, origin=617.38;
    beatEngine.state=(now,original)=>({period:500,beats:origin+now/500,phase:(origin+now/500)%1,phaseKnown:gridKnown,energy:.4});
  `);
  frames(ui,20,60);clears(samples);frames(ui,2,60);
  ui.run('gridKnown=true');frames(ui,74,60);
  ui.run('origin=25.69;beatEngine.revision++');frames(ui,73,60);
  assert(samples.crowd.some(s=>s[2]>610)&&samples.crowd.at(-1)[2]<40,'Lighting reads the supplied beat index even after a seek');
  for(let i=1;i<samples.crowd.length;i++){
    const step=samples.crowd[i][1]-samples.crowd[i-1][1];assert(step>=0&&step<.05,'No skipped dance phrase or backwards motion');
  }
  const last=samples.crowd.at(-1),error=Math.abs(((last[2]-last[1]+.5)%1+1)%1-.5);
  assert(error<.07,'Dance pulse settles onto the new beat phase');
  ui.run('playback.is_playing=false');frames(ui,50,60);
  const stopped=ui.run('bunkerWorld.danceBeat');frames(ui,60,60);
  assert.equal(ui.run('bunkerWorld.danceBeat'),stopped);
  ui.run('playback.is_playing=true');frames(ui,1,60);assert.equal(ui.run('bunkerWorld.danceBeat'),stopped,'No jump at resume');
});
test('Reduced motion preserves a stationary crowd without repeated redraw per beat',()=>{
  const {ui,samples}=fixture({motion:'reduced'});ui.run('bunkerWorld.previewShow()');clears(samples);
  frames(ui,240,60);
  assert(samples.crowd.length<=3,'Only cue and geometry changes can re-paint stationary guests');
  assert(samples.crowd.every(s=>s[1]===0&&s[3]===0));assert.equal(ui.frames.size,1);
});
