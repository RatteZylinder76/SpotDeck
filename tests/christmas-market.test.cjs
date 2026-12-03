const assert=require("node:assert/strict");
const {harness,html}=require("./spotdeck.test.cjs");

const formats=[
  {width:390,height:844,dpr:3,cover:[115,130,275,290],meta:[42,326,348,400],face:[88,432,302,646]},
  {width:844,height:390,dpr:3,cover:[60,97,225,262],meta:[245,127,467,216],face:[517,72,791,293]},
  {width:1600,height:900,dpr:1,cover:[100,264,392,556],meta:[420,320,814,505],face:[900,199,1450,660]},
  {width:3840,height:2160,dpr:2,cover:[224,626,994,1396],meta:[1050,818,1934,1300],face:[2160,498,3570,1510]}
];
function box([left,top,right,bottom]){
  return {getBoundingClientRect:()=>({left,top,right,bottom,width:right-left,height:bottom-top})};
}
for(const {width,height,dpr,cover,meta,face} of formats){
  const h=harness({width,height,dpr,preferences:{season:"winter",performance:"quality",ambient:true,surprises:false,tempoLookup:false}});
  const obstacles={".art-wrap":box(cover),".meta":box(meta),".vibe-face":box(face)};
  h.document.querySelector=selector=>obstacles[selector]||null;
  h.run('festiveWorld.measureCover();festiveWorld.drawAmbient(100)');
  const canvas=h.nodes.get("christmasVillage");
  const layout=h.run("festiveWorld.villageLayout");
  assert.equal(canvas.hidden,false);
  assert(canvas.width*canvas.height<=8400000,"Static 4K canvas stays within its pixel budget");
  assert(layout.houses.length>=2,"Portrait, short landscape, desktop and 4K each retain a recognizable market");
  assert(new Set(layout.distantTrees.map(tree=>tree.distance)).size>=2,"The landscape has two layers of distant forest");
  const yValues=layout.houses.map(house=>house.y);
  assert(Math.max(...yValues)-Math.min(...yValues)>=layout.plaza*.1,"Buildings sit at distinct depths on the sloping street");
  assert(Math.max(...layout.distantTrees.map(tree=>tree.y))<Math.min(...yValues),"The distant tree line sits beyond the village");
  const field=layout.snowfield;
  assert(field,"Village scenery provides cached depth and contact geometry");
  const road=[.25,.50,.75].map(depth=>field.roadAt(depth));
  assert(road.every(lane=>lane&&lane.left<lane.x&&lane.x<lane.right),"The curved road has a snow contact surface along the same painted lane");
  assert(road[0].y<road[1].y&&road[1].y<road[2].y&&road[0].right-road[0].left<road[2].right-road[2].left,"The road recedes towards the forest and widens towards the foreground");
  assert(field.street.at(-1).y>height,"The road continues out of the picture instead of stopping at the foreground bank");
  assert(field.street[8].left===road[0].left&&field.street[8].right===road[0].right&&field.street[8].y===road[0].y,"The painted track and traversable route use the same positions");
  const approach=[.415,.416,.417].map(depth=>field.roadAt(depth));
  assert(approach[0].y<approach[1].y&&approach[1].y<approach[2].y,"Moving away from the screen edge does not jump between quantized rows");
  assert(field.actorScale(.20)<field.actorScale(.70)&&field.actorScale(.70)<field.actorScale(1),"Children gradually shrink as they walk toward the forest");
  const centre=road[1].x;
  const surfaces=[.18,.44,.72,1].map(depth=>field.groundAt(centre,depth));
  assert(surfaces.slice(1).every((height,index)=>height>surfaces[index]),"Casting snow down the same screen column reaches several distinct distances through the village");
  assert(surfaces.slice(0,3).every((y,i)=>Math.abs(field.depthAt(centre,y)-[.18,.44,.72][i])<1e-8),"Terrain coordinates round-trip for scene placement and snow accounting");
  if(width>height)assert(field.ground-field.groundAt(centre,0)>height*.26,"The valley occupies more than a narrow horizontal backdrop strip in landscape");
  assert.notEqual(field.groundAt(layout.bounds.left,.33),field.groundAt(centre,.33),"Side hills curve into the middle of the valley");
  assert(field.roofs.some(roof=>{
    const x=(roof.left+roof.right)*.5;
    const roofY=roof.yAt(x);
    return field.roofAt(x,roof.depth)===roof&&roofY<field.groundAt(x,roof.depth);
  }),"A real house roof catches falling snow before it reaches the village floor");
  const cottage=layout.houses.find(house=>house.kind!==2);
  if(cottage){
    const x=cottage.x,y=cottage.y-cottage.h*.30;
    assert(field.occluded(x,y,0),"An opaque front-facing wall blocks flakes falling farther back");
    assert(!field.occluded(x,y,1),"Flakes closer to the viewer pass in front of that wall");
    const silhouetteDepth=field.depthAt(x,cottage.y)-.07;
    assert(!field.occluded(x-cottage.w*.43,cottage.y-cottage.h*.90,silhouetteDepth),"Open air around the roof is not erased by a rectangular mask");
    const clips=[],ctx={beginPath(){},moveTo(){},lineTo(){},closePath(){},clip(rule){clips.push(rule)}};
    field.clipActor(ctx,0,x-3,y-3,x+3,y+3);
    assert(clips.length>0&&clips.every(rule=>rule==="evenodd"),"Actors behind a cottage clip along the silhouette, leaving visible partial bodies");
    const depthClips=clips.length;
    field.clipActor(ctx,1,x-3,y-3,x+3,y+3);
    assert.equal(clips.length,depthClips,"The same actor in the foreground remains visible in front of the cottage");
  }
  for(const house of layout.houses){
    const left=house.x-house.w/2,right=house.x+house.w/2,top=house.y-house.h;
    assert(left>=layout.bounds.left&&right<=layout.bounds.right&&top>=layout.bounds.top);
    for(const [x1,y1,x2,y2] of [cover,meta,face])assert(right<=x1||left>=x2||house.y<=y1||top>=y2,"Detailed house geometry stays clear of the cover, title and face");
  }
  const draws=canvas.getContext().calls;
  h.run('festiveWorld.drawAmbient(500);festiveWorld.drawAmbient(900)');
  assert.equal(canvas.getContext().calls,draws,"Moving lights and smoke do not repaint the static landscape");
  assert.equal(h.run('festiveWorld.villageLayout.snowfield'),field,"Animation frames reuse the cached snow contact map");
  h.run('facePreferences.ambient=false;festiveWorld.drawAmbient(1200)');
  assert.equal(canvas.hidden,true);
  assert.equal(canvas.width,1,"Disabled ambient scenery releases the large backing buffer");
  assert.equal(h.frames.size,1);
}

// Approximate the connected phone in Party mode, including the cover and the
// three lyrics lines that leave only two useful building areas by the track.
const compact=harness({width:844,height:390,dpr:3,preferences:{season:"winter",performance:"quality",ambient:true,homeLyrics:true,party:true,surprises:false,tempoLookup:false}});
const compactObstacles={
  ".art-wrap":[65,124,240,282],
  ".meta":[257,133,493,246],
  ".home-lyrics":[580,266,741,326],
  ".vibe-face":[561,89,763,236],
  ".mini-actions":[614,10,799,51]
};
compact.window.getComputedStyle=()=>({});
compact.nodes.get("sceneSafeArea").getBoundingClientRect=box([42,10,805,378]).getBoundingClientRect;
compact.document.querySelector=selector=>compactObstacles[selector]?box(compactObstacles[selector]):null;
compact.run('app.classList.remove("disconnected");app.dataset.controlsHidden="true";sceneViewport.measure();festiveWorld.measureCover();festiveWorld.drawVillage(100,false)');
const landscape=compact.run("festiveWorld.villageLayout");
assert(landscape.houses.length>=4&&landscape.houses.length<=5,"The compact village has room for a few readable houses");
assert(landscape.houses.filter(house=>house.kind===2).length<=1,"A single clock tower is enough to anchor the village");
const groups={left:0,right:0};
const depthOrdered=landscape.houses.map(house=>({house,distance:landscape.snowfield.depthAt(house.x,house.y)})).sort((a,b)=>a.distance-b.distance);
assert(depthOrdered.at(-1).distance-depthOrdered[0].distance>=.2,"The hamlet extends from the foreground to the far bank");
for(const {house,distance} of depthOrdered){
  const left=house.x-house.w*.5,right=house.x+house.w*.5,top=house.y-house.h;
  assert(house.h>=27&&house.h<=390*.24,"Houses stay recognizable at phone scale while remaining secondary to playback");
  assert(left>=landscape.bounds.left&&right<=landscape.bounds.right,"Both sides leave space for the phone's safe insets");
  for(const [x1,y1,x2,y2] of Object.values(compactObstacles).slice(0,4)){
    assert(right<=x1||left>=x2||house.y<=y1||top>=y2,"Houses preserve the cover, metadata, lyrics and Vibe Face");
  }
  const lane=landscape.snowfield.roadAt(distance);
  assert(right<lane.x||left>lane.x,"Houses leave the centre of the village road open for the shoveller and children");
  groups[house.x<lane.x?"left":"right"]++;
}
assert(groups.left>=2&&groups.right>=2,"Houses read as small groups on both sides of the lane");
const villageActors=compact.run(`(() => {
  const field=festiveWorld.villageLayout.snowfield;
  const projectedHeight=(depth,height)=>height/field.actorScale(depth);
  const fight=festiveWorld.snowFightArena();
  const build=festiveWorld.snowmanWorkArea(false);
  const shovel=winterSnow.villageShovelSite(true);
  return {
    fight:fight?.slots.map(kid=>projectedHeight(kid.depth,kid.size*winterChildDrawingHeight)),
    builder:build&&projectedHeight(build.depth,build.size*winterChildDrawingHeight),
    snowman:build&&projectedHeight(build.depth,build.size*1.93),
    shovel:shovel&&projectedHeight(shovel.site.depth,winterSnow.villageShovelScale(field,shovel.site.depth)*shovelChildDrawingHeight),
    ledge:winterSnow.shovelLanes(winterSnow.floorBase()).map(lane=>lane.scale*shovelChildDrawingHeight)
  };
})()`);
const cottageHeight=Math.min(...landscape.houses.filter(house=>house.kind!==2)
  .map(house=>house.h/landscape.snowfield.actorScale(house.depth)));
assert(villageActors.fight?.length>=3&&villageActors.builder>0&&villageActors.shovel>0&&villageActors.ledge.length,
  "Children still have legal places to play and shovel in the compact village");
assert([...villageActors.fight,villageActors.builder,villageActors.shovel,...villageActors.ledge].every(height=>height<=cottageHeight*.351),
  "At equal depth, the children reach about one third of the nearby chalet height");
assert(villageActors.snowman<cottageHeight*.58,"The finished snowman stays below cottage windows and roofs in scale");
for(const [i,near] of depthOrdered.entries()){
  for(const far of depthOrdered.slice(0,i)){
    if(near.distance-far.distance<.13||far.house.kind===2||near.house.kind===2)continue;
    assert(near.house.h>=far.house.h*.94,"Cottages in front do not shrink below comparable cottages in the distance");
  }
}

const tv=harness({width:1280,height:720,preferences:{season:"winter",performance:"tv",ambient:true,surprises:false,tempoLookup:false}});
const stableFace={
  offsetParent:{...box([0,0,1280,720]),clientLeft:0,clientTop:0,scrollLeft:0,scrollTop:0},
  offsetLeft:840,offsetTop:138,offsetWidth:260,offsetHeight:260,
  ...box([840,138,1100,398])
};
let tvMetadata=box([360,250,650,410]);
tv.document.querySelector=selector=>selector===".vibe-face"?stableFace:selector===".meta"?tvMetadata:null;
tv.run(`festiveWorld.measureCover();festiveWorld.drawAmbient(0);festiveWorld.lastAmbient=0;
  let snowfieldAtPaint;
  const paintSnow=winterSnow.draw.bind(winterSnow);
  winterSnow.draw=moving=>{snowfieldAtPaint=winterSnow.sceneSnowfield();paintSnow(moving)};`);
const tvCanvas=tv.nodes.get("christmasVillage"),tvPaintCount=tvCanvas.getContext().calls;
const originalField=tv.run("winterSnow.sceneSnowfield()");
assert(originalField);
stableFace.getBoundingClientRect=box([813,141,1091,419]).getBoundingClientRect;
tv.run("festiveWorld.measureCover()");
assert.equal(tv.run("winterSnow.sceneSnowfield()"),originalField,"Measuring the UI leaves the displayed terrain available to the snow renderer");
tv.step(34);
assert.equal(tv.run("snowfieldAtPaint"),originalField,"The beat movement of the face does not replace the field");
assert.equal(tvCanvas.getContext().calls,tvPaintCount,"No static paint is needed when the geometry is unchanged");
tvMetadata=box([360,250,710,440]);
tv.run("festiveWorld.measureCover()");
assert.equal(tv.run("winterSnow.sceneSnowfield()"),originalField,"The old projection stays available until its replacement has been drawn");
tv.step(34);
const replacementField=tv.run("winterSnow.sceneSnowfield()");
assert.notEqual(replacementField,originalField,"A real obstacle change replaces the projection");
assert.equal(tv.run("snowfieldAtPaint"),replacementField,"Scenery and snow draw with the same projection in the same frame");
assert.equal(tv.run("festiveWorld.lastAmbient"),0,"Geometry updates do not wait for the throttled TV ambient pass");
tv.window.innerWidth=1024;
tv.event(tv.window,"resize");
assert.equal(tv.run("winterSnow.sceneSnowfield()"),null,"Snow physics never uses a field from a differently sized canvas during resize");
tv.step(34);
assert.equal(tv.run("snowfieldAtPaint===festiveWorld.villageLayout.snowfield"),true,"The next resize frame contains a matching field");
tv.run("facePreferences.ambient=false;festiveWorld.drawAmbient(111)");
assert.equal(tv.run("winterSnow.sceneSnowfield()"),null,"The field is removed when the village is explicitly hidden");

const smoke=harness();
const smokePositions=wind=>smoke.run(`(() => {
  const ctx=festiveWorld.bg,positions=[],ellipse=ctx.ellipse;
  ctx.ellipse=(x,y)=>positions.push(x);
  try{
    ChristmasMarketMotion.draw(ctx,{bounds:{left:0,top:0,right:900,bottom:600},ground:550,
      chimneys:[{x:450,y:355,size:12}]},{now:4370,wind:${wind}});
  }finally{ctx.ellipse=ellipse}
  return positions;
})()`);
const west=smokePositions(-110),east=smokePositions(110);
assert(west.length>0&&west.length===east.length,"Wind keeps the same bounded number of smoke accents");
assert(east.every((x,i)=>x>west[i]),"Chimney smoke bends along with the storm rather than drifting in an unrelated direction");

const player=harness({preferences:{party:true,season:"off",tempoLookup:false}});
const progress=player.nodes.get("partyProgress"),fill=player.nodes.get("partyProgressFill");
assert.match(html,/data-show-mode="false"\]\[data-controls-hidden="true"\]:not\(\.disconnected\) \.party-progress/);
assert.match(html,/id="artists"[\s\S]*?id="partyProgress" role="progressbar"[^>]*hidden><span id="partyProgressFill"><\/span><\/div>/);
player.run('renderPlayback({item:{type:"track",id:"party-meter",duration_ms:120000},progress_ms:30000,is_playing:true,device:{id:"speaker"}})');
assert.equal(progress.hidden,false);
assert.equal(fill.style["--party-progress"],"0.25000");
player.step(12000);
assert.equal(player.nodes.get("app").dataset.controlsHidden,"true");
assert(Number(progress.getAttribute("aria-valuenow"))>=34,"Party progress follows the live playback clock");
player.run('renderPlayback({item:{type:"track",id:"party-meter",duration_ms:120000},progress_ms:90000,is_playing:false,device:{id:"speaker"}},{forceClock:true})');
assert.equal(progress.getAttribute("aria-valuenow"),"75");
player.step(1000);
assert.equal(progress.getAttribute("aria-valuenow"),"75","Paused playback freezes the display");
player.run("showPartyControls();renderPlayback(null)");
assert.equal(player.nodes.get("app").dataset.controlsHidden,"false");
assert.equal(progress.hidden,true,"A track with no duration has no progress bar");
console.log("PASS layered Christmas village, grouped cottages in phone landscape, protected player areas, static render budget, and Party playback progress.");
