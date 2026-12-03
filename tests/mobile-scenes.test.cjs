const assert=require('node:assert/strict');
const {harness,html}=require('./spotdeck.test.cjs');

function assertMovingSceneBehindLyrics(){
  const h=harness({width:844,height:390,reduced:true,preferences:{season:'winter',homeLyrics:true,tempoLookup:false}});
  const geometry={
    '.art-wrap':{left:60,top:90,width:150,height:150},
    '.meta':{left:225,top:115,width:185,height:75},
    '.home-lyrics':{left:488,top:220,width:260,height:60},
    '.mini-actions':{left:650,top:10,width:160,height:48}
  };
  h.document.querySelector=selector=>geometry[selector]?{getBoundingClientRect:()=>geometry[selector]}:null;
  h.run('festiveWorld.measureCover()');
  const anchor=h.run('festiveWorld.safePoint(618,250,20,20)');
  const radius=20*anchor.scale;
  assert(anchor.x+radius<=488||anchor.x-radius>=748||anchor.y+radius<=220||anchor.y-radius>=280,
    'Scene placement still leaves readable space around the Lyrics');

  const points={cover:[100,150],metadata:[250,150],toolbar:[700,30],outside:[1,250],
    beforeLyrics:[470,250],leftLyrics:[491,250],rightLyrics:[744,250],afterLyrics:[770,250]};
  const drawn=new Set(),stack=[];
  let visible=Object.keys(points),subpaths=[],path=[];
  const contains=(edges,[x,y])=>{
    let inside=false;
    for(let i=0,j=edges.length-1;i<edges.length;j=i++){
      const [x0,y0]=edges[i],[x1,y1]=edges[j];
      if((y0>y)!==(y1>y)&&x<(x1-x0)*(y-y0)/(y1-y0)+x0)inside=!inside;
    }
    return inside;
  };
  const ctx=h.nodes.get('festiveStory').getContext();
  Object.assign(ctx,{
    save(){stack.push(visible.slice())},restore(){visible=stack.pop()},
    beginPath(){subpaths=[]},moveTo(x,y){path=[[x,y]];subpaths.push(path)},lineTo(x,y){path.push([x,y])},
    clip(rule){
      visible=visible.filter(name=>{
        const hits=subpaths.filter(edges=>contains(edges,points[name])).length;
        return rule==='evenodd'?hits%2===1:hits>0;
      });
    },
    fillRect(){for(const name of visible)drawn.add(name)}
  });
  h.run('festiveWorld.configure();festiveWorld.lastAmbient=0;festiveWorld.story={name:"train"};festiveWorld.drawStory=ctx=>ctx.fillRect(0,0,844,390);festiveWorld.tick(0)');
  assert.deepEqual([...drawn],['beforeLyrics','leftLyrics','rightLyrics','afterLyrics'],
    'The moving scene paints continuously under both Lyrics edges, while cover, controls and screen limits still clip');
  assert.equal(stack.length,0,'The scene restores canvas state after compositing');
}

(async()=>{
  const sizes=[[320,568],[375,667],[390,844],[430,932],[667,375],[844,390],[932,430],[1920,1080]];
  for(const [width,height]of sizes){
    const h=harness({width,height,preferences:{season:'winter',tempoLookup:false,surprises:false}}),portrait=height>width;
    const safe={left:portrait?8:44,top:portrait?47:8,right:width-(portrait?8:44),bottom:height-(portrait?34:21)};
    const cover=portrait?{left:width/2-70,top:90,width:140,height:140}:{left:60,top:68,width:Math.min(175,height*.43),height:Math.min(175,height*.43)};
    const meta=portrait?{left:16,top:242,width:width-32,height:92}:{left:cover.left+cover.width+16,top:100,width:width*.28,height:Math.min(160,height*.42)};
    const face=portrait?{left:width*.2,top:height*.55,width:width*.6,height:width*.6}:{left:width*.67,top:height*.24,width:Math.min(width*.27,height*.57),height:Math.min(width*.27,height*.57)};
    h.window.getComputedStyle=()=>({});
    h.nodes.get('sceneSafeArea').getBoundingClientRect=()=>({left:safe.left,top:safe.top,width:safe.right-safe.left,height:safe.bottom-safe.top});
    h.nodes.get('vibeFace').getBoundingClientRect=()=>face;
    h.document.querySelector=selector=>selector==='.art-wrap'?{getBoundingClientRect:()=>cover}:selector==='.meta'?{getBoundingClientRect:()=>meta}:selector==='.controls'?{getBoundingClientRect:()=>({top:height-(portrait?94:70)})}:null;
    h.run('refreshSceneGeometry()');
    for(const controlsHidden of [false,true]){
      h.run(`app.dataset.controlsHidden=${JSON.stringify(String(controlsHidden))}`);
      assert(h.run('festiveWorld.groundY()')<=safe.bottom,'Ground avoids home indicator');
      for(const radius of [18,40,80,150]){
        const point=h.run(`festiveWorld.safePoint(${width*.24},${height*.4},${radius})`),r=radius*point.scale;
        assert(point.scale>0&&point.scale<=1);
        assert(point.x-r>=safe.left-1e-6&&point.x+r<=safe.right+1e-6,'Actor fits horizontally');
        assert(point.y-r>=safe.top-1e-6&&point.y+r<=h.run('festiveWorld.groundY()')+1e-6,'Actor fits vertically');
        for(const box of [cover,meta])assert(point.x+r<=box.left||point.x-r>=box.left+box.width||point.y+r<=box.top||point.y-r>=box.top+box.height,'Actor stays clear of cover and song text');
        const lane=h.run(`festiveWorld.skyLane(${height*.2},${radius})`),rr=radius*lane.scale;
        assert(lane.scale>0);assert(lane.y-rr>=safe.top-1e-6&&lane.y+rr<=h.run('festiveWorld.groundY()')+1e-6,'Flight fits available height');
        for(const box of [cover,meta])assert(lane.y+rr<=box.top||lane.y-rr>=box.top+box.height,'Flight corridor avoids content');
      }
      const ids=Array.from(h.run('winterKinds.slice()'));
      for(const id of ids){
        h.run(`clearHalloween();beginWinter(${JSON.stringify(id)},performance.now(),true)`);
        for(const fraction of [.1,.4,.7,.9])h.run(`if(effects.active){var scene=effects.active;tickWinterScene(scene.start+(scene.end-scene.start)*${fraction});festiveWorld.drawStory(festiveWorld.ctx,scene,scene.start+(scene.end-scene.start)*${fraction})}`);
      }
      h.run('clearHalloween()');
      for(const id of Array.from(h.run('festiveFeatures.filter(f=>f.type==="ambient").map(f=>f.id)')))h.run(`festiveWorld.preview(${JSON.stringify(id)});festiveWorld.drawAmbient(performance.now()+1000)`);
      assert.equal(h.frames.size,1,'Responsive scenes retain one animation loop');
    }
    h.run('winterSnow.flakes=[];winterSnow.clear();winterSnow.deposit(100,1000)');
    const mass=h.run('winterSnow.totalMass()');h.window.innerHeight=height-35;h.event(h.window,'resize');
    // Measure the deposited snow independently of fresh flakes spawned by resizing.
    h.run('winterSnow.flakes=[]');h.step(34);
    assert(Math.abs(h.run('winterSnow.totalMass()')-mass)<1e-6,'Changing browser height preserves collected snow');
    assert(h.run('sceneViewport.bottom')<=height-35-8,'Visible viewport shrink refreshes the scene bounds');
  }
  const h=harness({width:844,height:390,preferences:{season:'winter',tempoLookup:false}});
  h.window.getComputedStyle=()=>({});h.nodes.get('sceneSafeArea').getBoundingClientRect=()=>({left:44,top:8,width:756,height:361});
  h.window.visualViewport={offsetLeft:0,offsetTop:0,width:844,height:330};h.run('refreshSceneGeometry()');assert.equal(h.run('sceneViewport.bottom'),322,'Browser chrome uses visual viewport, not stale layout height');
  const prop={style:{setProperty(k,v){this[k]=v}},classList:{contains:()=>false},getBoundingClientRect:()=>({left:760,top:-30,width:160,height:90})};
  h.nodes.get('winterLayer').children=[prop];h.run('refreshSceneGeometry()');
  assert(Number.parseFloat(prop.style['--decor-fit-x'])<0&&Number.parseFloat(prop.style['--decor-fit-y'])>0,'Accessory moves inside the safe screen without moving the face');
  h.run('openSettingsPanel();app.scrollTop=80;app.scrollLeft=15;closeSettingsPanel()');
  assert.equal(h.run('app.scrollTop'),0);assert.equal(h.run('app.scrollLeft'),0,'Closing a scrolled overlay restores the stage origin');
  assert.match(html,/overflow:hidden;overflow:clip/,'The main stage cannot become an invisible focus-scroll container');
  h.run('festiveWorld.toolbarBounds={left:600,top:8,right:830,bottom:65};app.dataset.controlsHidden="false"');
  const headerPoint=h.run('festiveWorld.safePoint(690,48,30,38)');
  assert(headerPoint.x+30<=600||headerPoint.y-38>=65,'Foreground actor avoids the visible toolbar');
  h.run('app.dataset.controlsHidden="true"');assert.equal(h.run('festiveWorld.sceneObstacles().includes(festiveWorld.toolbarBounds)'),false,'Hidden controls release their space');
  h.document.querySelector=selector=>selector==='.controls'?{getBoundingClientRect:()=>({top:320})}:selector==='.timeline'?{getBoundingClientRect:()=>({top:280})}:null;
  h.run('app.dataset.controlsHidden="false";festiveWorld.measureCover();winterSnow.floor.fill(10000)');
  const snowMass=h.run('winterSnow.totalMass()');
  assert.equal(h.run('winterSnow.floorBase()'),272,'Snow settles above both progress and playback controls');
  h.run('app.dataset.controlsHidden="true"');
  assert.equal(h.run('winterSnow.floorBase()'),330,'Snow reaches the true visual viewport edge while the party controls are hidden');
  assert.equal(h.run('winterSnow.totalMass()'),snowMass,'Hiding snow over controls does not delete collected snow');
  let shelfFills=0;h.nodes.get('festiveStory').getContext().fill=()=>{shelfFills++};
  h.run('app.dataset.controlsHidden="false";festiveWorld.props=[];festiveWorld.story={name:"train"};festiveWorld.drawProps(festiveWorld.ctx,performance.now())');
  assert.equal(shelfFills,0,'A ground scene cannot recreate the unwanted snow shelf');
  assert(html.includes('window.visualViewport?.addEventListener("resize",invalidateSceneGeometry)'));
  assert(html.includes('<path id="faceMouthPath" d="M 8 8 C 18 42 82 42 92 8 C 82 42 18 42 8 8 Z"></path>'));
  assertMovingSceneBehindLyrics();
  console.log('PASS every winter/magic scene at eight sizes, portrait/landscape safe areas, cover/text clearance, dock/party lanes, viewport changes, accessory fitting and original face.');
})().catch(error=>{console.error(error);process.exitCode=1});
