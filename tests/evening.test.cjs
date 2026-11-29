const assert=require("node:assert/strict");
const {harness}=require("./spotdeck.test.cjs");

for(const [width,height,dpr] of [[390,844,3],[844,390,3],[3840,2160,2]]){
  const h=harness({width,height,dpr,preferences:{season:"evening",performance:"quality",tempoLookup:false}});
  h.step(110);
  const backdrop=h.nodes.get("eveningBackdrop"),rain=h.nodes.get("eveningRain");
  assert.equal(h.nodes.get("seasonSetting").value,"evening","Saved theme is selected on load");
  assert.equal(backdrop.hidden,false);
  assert.equal(rain.hidden,false);
  assert(backdrop.width*backdrop.height<2405000);
  assert(rain.width*rain.height<422000);
  const backdropPaint=backdrop.getContext(),rainPaint=rain.getContext();
  const staticDraws=backdropPaint.calls,rainDraws=rainPaint.calls;
  assert(staticDraws>0&&rainDraws>0);
  h.step(250);
  assert.equal(backdropPaint.calls,staticDraws,"Static background is not redrawn for falling rain");
  assert(rainPaint.calls>rainDraws);
  const ambient=h.nodes.get("ambientSetting");
  ambient.checked=false;h.event(ambient,"change");
  assert(backdrop.hidden&&rain.hidden);
  assert.equal(backdrop.width,1);
  assert.equal(rain.width,1);
  ambient.checked=true;h.event(ambient,"change");
  h.step(100);
  const season=h.nodes.get("seasonSetting");
  season.value="off";h.event(season,"change");
  assert(backdrop.hidden&&rain.hidden,"Changing themes removes both overlays");
  assert.equal(h.frames.size,1,"Abendlicht uses the existing animation loop");
}

const calm=harness({preferences:{season:"evening",homeLyrics:true,tempoLookup:false,performance:"quality"}});
calm.run(`renderPlayback({
  item:{type:"track",id:"evening-track",duration_ms:120000},
  progress_ms:2000,is_playing:true,device:{id:"speaker"}
});lyricsTrackId="evening-track";lyricsLoadState="loaded";
renderSyncedLyrics([{time:1000,text:"Hello sunshine"},{time:5000,text:"Hello again"}]);
vibeNextExpression=0;vibeNextStumble=0;effects.nextAt=0`);
assert.equal(calm.run('queueEffect({kind:"emotion",name:"party"})'),false);
calm.step(700);
assert.equal(calm.nodes.get("vibeFace").dataset.expression,undefined);
assert.equal(calm.run("effects.active"),null);
assert.equal(calm.run("effects.queue.length"),0);
assert(Math.abs(calm.run("vibeMotion.x"))>0&&Math.abs(calm.run("vibeMotion.y"))<1.5);
assert.equal(calm.run("vibeMotion.scaleY"),1,"Calm mode has a small sway without squash");
assert.equal(calm.nodes.get("vibeFace").classList.contains("singing"),true,"Synced lyrics still drive articulation");

const reduced=harness({reduced:true,preferences:{season:"evening"}});
reduced.step(200);
assert.equal(reduced.nodes.get("eveningBackdrop").hidden,false);
assert.equal(reduced.nodes.get("eveningRain").hidden,true);
assert.equal(reduced.nodes.get("eveningRain").getContext().calls,0);
assert.equal(reduced.run("vibeMotion.x"),0);
console.log("PASS Abendlicht selection, responsive canvas budgets, calm motion, preserved articulation, cleanup and reduced motion.");
