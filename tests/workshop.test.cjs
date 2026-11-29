const assert=require("node:assert/strict");
const {harness,html}=require("./spotdeck.test.cjs");

const sceneNames=["blueprint","assembly","core","drone"];
const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;

function checkCanvas(canvas){
  const ctx=canvas.getContext("2d");
  let marks=0;
  const alphaStack=[];
  ctx.globalAlpha=1;
  ctx.save=()=>alphaStack.push(ctx.globalAlpha);
  ctx.restore=()=>{
    assert(alphaStack.length,"Canvas state cannot underflow");
    assert(Number.isFinite(ctx.globalAlpha),"Canvas alpha remains finite");
    ctx.globalAlpha=alphaStack.pop();
  };
  for(const name of ["setTransform","translate","scale","rotate","arc","ellipse","moveTo","lineTo","quadraticCurveTo","bezierCurveTo","fillRect","strokeRect","rect","clearRect","createLinearGradient","createRadialGradient"]){
    const original=ctx[name];
    ctx[name]=function(...args){
      assert(args.every(Number.isFinite),name+" takes finite coordinates");
      if(name==="arc"||name==="ellipse")assert(args[2]>=0,"Paths have a nonnegative radius");
      if(name==="ellipse")assert(args[3]>=0,"Ellipses have two nonnegative radii");
      if(name==="createRadialGradient"){
        assert(args[2]>=0&&args[5]>=0,"Radial gradients have nonnegative radii");
        return {addColorStop(){}};
      }
      if(name!=="clearRect"&&name!=="setTransform")marks++;
      return original?.apply(this,args);
    };
  }
  ctx.setLineDash=()=>{};
  return {get depth(){return alphaStack.length},get marks(){return marks}};
}
function chooseTheme(h,theme){
  const field=h.nodes.get("seasonSetting");
  field.value=theme;
  h.event(field,"change");
}
function preview(h,name){
  h.nodes.get("workshopPreviewChoice").value=name;
  h.event(h.nodes.get("previewWorkshop"),"click");
}
function setup({width=1024,height=768,dpr=1,reduced=false,surprises=false}={}){
  const h=harness({width,height,dpr,reduced,preferences:{season:"off",surprises,performance:"quality",homeLyrics:true,tempoLookup:false}});
  const portrait=height>width;
  const content={
    ".art-wrap":portrait?rect(width*.29,height*.13,width*.42,width*.42):rect(width*.08,height*.28,height*.40,height*.40),
    ".meta":portrait?rect(width*.10,height*.37,width*.80,height*.11):rect(width*.34,height*.34,width*.22,height*.15),
    ".home-lyrics":portrait?rect(width*.16,height*.74,width*.68,height*.085):rect(width*.65,height*.64,width*.29,height*.11),
    ".controls":rect(width*.24,height*.87,width*.52,height*.095),
    ".timeline":rect(width*.20,height*.83,width*.60,height*.025),
    ".mini-actions":rect(width*.73,height*.03,width*.24,height*.09),
    ".vibe-face":portrait?rect(width*.28,height*.49,width*.44,width*.44):rect(width*.65,height*.28,width*.24,height*.35),
  };
  const bounds=rect(portrait?8:20,portrait?34:10,width-(portrait?16:40),height-(portrait?58:22));
  h.window.getComputedStyle=()=>({});
  h.nodes.get("sceneSafeArea").getBoundingClientRect=()=>bounds;
  h.nodes.get("vibeFace").getBoundingClientRect=()=>content[".vibe-face"];
  h.nodes.get("homeLyrics").getBoundingClientRect=()=>content[".home-lyrics"];
  h.nodes.get("progress").getBoundingClientRect=()=>content[".timeline"];
  const contentNodes=Object.fromEntries(Object.entries(content).map(([selector,box])=>[
    selector,{getBoundingClientRect:()=>box,setAttribute(){}}
  ]));
  h.document.querySelector=selector=>contentNodes[selector]||null;

  const backdrop=h.nodes.get("workshopBackdrop"),story=h.nodes.get("workshopStory");
  const backdropPaint=checkCanvas(backdrop),storyPaint=checkCanvas(story);
  h.run(`var previewDraws=[];
    var originalWorkshopDraw=WorkshopScenes.draw;
    WorkshopScenes.draw=function(ctx,args){
      previewDraws.push({name:args.name,box:args.box,reduced:args.reduced,progress:args.progress});
      originalWorkshopDraw(ctx,args);
    };`);
  chooseTheme(h,"workshop");
  return {h,content,bounds,backdrop,story,backdropPaint,storyPaint};
}

assert.match(html,/<option value="workshop">Mitternachtswerkstatt<\/option>/);
for(const [width,height,dpr] of [[390,844,3],[844,390,3],[3840,2160,2]]){
  const {h,content,bounds,backdrop,story,backdropPaint,storyPaint}=setup({width,height,dpr});
  h.step(150);
  assert.equal(h.nodes.get("app").dataset.season,"workshop");
  assert.equal(JSON.parse(h.store.get("spotdeck.facePreferences")).season,"workshop");
  assert.equal(backdrop.hidden,false);
  assert(backdropPaint.marks>0&&backdrop.width*backdrop.height<4200000,"A detailed static backdrop uses a bounded backing buffer");
  const staticMarks=backdropPaint.marks;
  h.step(300);
  assert.equal(backdropPaint.marks,staticMarks,"Ordinary ticks do not repaint the static backdrop");
  assert.equal(backdropPaint.depth,0);
  for(const name of sceneNames){
    const oldMarks=storyPaint.marks;
    preview(h,name);
    assert.equal(h.run("effects.active?.kind"),"workshop","Explicit previews work with automatic surprises disabled");
    assert.equal(h.run("effects.active.name"),name);
    assert.equal(h.nodes.get("vibeFace").dataset.workshopScene,name);
    h.step(h.run("(effects.active.end-performance.now())*.65"),150);
    const drawn=h.run("previewDraws.at(-1)");
    assert.equal(drawn?.name,name);
    assert.equal(drawn.reduced,false);
    assert(drawn.progress>0&&drawn.progress<1,"The shared clock advances the scene");
    assert(storyPaint.marks>oldMarks&&story.width*story.height<2600000,"Scene draws independently within a bounded buffer");
    assert.equal(story.hidden,false);
    assert.equal(storyPaint.depth,0);
    const box=drawn.box;
    assert(box.left>=bounds.left&&box.top>=bounds.top&&box.right<=bounds.right&&box.bottom<=bounds.bottom,"Complete scene stays within the safe viewport");
    for(const obstacle of Object.values(content)){
      assert(!overlaps(box,obstacle),"Scene stays outside the cover, song, face, lyrics and controls");
    }
  }
  h.step(h.run("effects.active.end-performance.now()")+100,100);
  assert.equal(h.run("effects.active"),null);
  assert.equal(h.nodes.get("vibeFace").dataset.workshopScene,undefined,"The visor and pose stop when the scene ends");
  preview(h,"drone");
  chooseTheme(h,"off");
  assert.equal(h.run("effects.active"),null);
  assert.equal(h.nodes.get("vibeFace").dataset.workshopScene,undefined);
  assert(backdrop.hidden&&story.hidden,"Leaving the theme hides both canvas layers");
  assert.equal(h.frames.size,1,"The scene shares one pre-existing animation loop");
}

const {h:auto}=setup({surprises:true});
auto.step(5000,100);
auto.document.visibilityState="hidden";
auto.event(auto.document,"visibilitychange");
auto.step(20000,1000);
assert.equal(auto.run("effects.active"),null);
assert.equal(auto.frames.size,0);
auto.document.visibilityState="visible";
auto.event(auto.document,"visibilitychange");
auto.step(8900,100);
assert.equal(auto.run("effects.active"),null);
const settings=auto.nodes.get("settings");
settings.classList.add("open");
auto.step(400,100);
assert.equal(auto.run("effects.active"),null,"Automatic scenes wait behind open dialogs");
settings.classList.remove("open");
auto.step(100,100);
assert.equal(auto.run("effects.active?.kind"),"workshop","The due scene starts at the next free slot");
assert(sceneNames.includes(auto.run("effects.active?.name")));
const surprises=auto.nodes.get("surpriseSetting");
surprises.checked=false;
auto.event(surprises,"change");
auto.step(90000,1000);
assert.equal(auto.run("effects.active"),null,"Disabling surprises prevents the next automatic scene");

const {h:reduced,backdrop,story}=setup({reduced:true});
const ambient=reduced.nodes.get("ambientSetting");
ambient.checked=false;
reduced.event(ambient,"change");
reduced.step(200);
assert.equal(backdrop.hidden,true,"Ambient background uses the existing switch");
preview(reduced,"core");
reduced.step(1000,80);
assert.equal(story.hidden,false);
assert.equal(reduced.run("previewDraws.at(-1)?.reduced"),true,"Manual preview has a reduced-motion pose");
reduced.run("clearHalloween()");
assert.equal(reduced.nodes.get("vibeFace").dataset.workshopScene,undefined);
const saved=reduced.store.get("spotdeck.facePreferences");
const reopened=harness({reduced:true,storage:{"spotdeck.facePreferences":saved}});
assert.equal(reopened.nodes.get("seasonSetting").value,"workshop");
assert.equal(reopened.nodes.get("workshopBackdrop").hidden,true,"Choice of theme and ambient switch survive reload");

const {h:show,content:showContent}=setup({width:844,height:390});
show.run('facePreferences.showMode=true;applyPartyPreferences()');
show.step(8100,100);
assert.equal(show.nodes.get("vibeFace").inert,true);
preview(show,"drone");
show.step(200,50);
assert(!overlaps(show.run("workshop.box"),showContent[".vibe-face"]),"The visible face stays protected when Show makes it inert");

const blank=rect(0,0,320,200);
reduced.context.testBounds=blank;
assert.equal(reduced.run("workshopSceneBox(testBounds,[testBounds])"),null,"No safe gap means input controls are never painted over");
console.log("PASS workshop persistence, four manual previews, responsive clearance, automatic scenes, cleanup and reduced motion.");
