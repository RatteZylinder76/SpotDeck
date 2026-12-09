'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm');
const cast=require('../assets/bunker-cast.js');
const {pose:studioPose}=require('../scripts/crowd-design/spotdeck-crowd-rig.cjs');
const artwork=['a','b','c'].flatMap(letter=>require('../scripts/crowd-design/spotdeck-crowd-atelier-'+letter+'.cjs'));
const styles=['groove','shuffle','wave','house','lean','bounce'];
const xy=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const turn=(a,b)=>Math.abs(((a-b+180)%360+360)%360-180);

function jointGap(a,b){return Math.max(xy(a,b),turn(a[2],b[2]),Math.abs(a[3]-b[3]),Math.abs(a[4]-b[4]));}

test('Dancers are sampled at the exact musical phase on every refresh, including the loop boundary',()=>{
 for(const [id,c] of artwork.entries()){
  const style=styles[id%6];
  for(const bpm of [75,120,160]){
   const clock=Array.from({length:121},(_,i)=>-.25+i*bpm/60/4/120);
   let previous;
   for(const phase of clock){
    const p=cast.pose(id,{style,phase}),ref=studioPose(c,id,style,phase);
    for(const k of Object.keys(ref))assert(jointGap(p[k],ref[k])<1e-7,k+' remains at its authored phase');
    if(previous)assert(Object.keys(p).some(k=>xy(previous[k],p[k])>.0001),'No two consecutive 120 Hz frames freeze the entire figure');
    previous=p;
   }
   const a=cast.pose(id,{style,phase:1-1e-7}),b=cast.pose(id,{style,phase:1+1e-7});
   for(const k of Object.keys(a))assert(jointGap(a[k],b[k])<.001,'Loop wraps continuously at '+k);
  }
 }
});

test('A returned dancer keeps moving while carrying the drink, and releases every joint continuously',()=>{
 for(let id=0;id<18;id++)for(const style of styles)for(const phase of [.05,.307,.83]){
   const opts={x:170,footY:290,scale:1.41,phase,style},base=cast.pose(id,opts),carried=cast.pose(id,{...opts,motion:{carry:1}});
   for(const k of ['head','torso','pelvis','lShoe','rShoe','lShin','rShin','lHand'])
    assert(jointGap(base[k],carried[k])<1e-6,'Carrying a drink preserves the dancing '+k);
   const tip=1e-6,near=cast.pose(id,{...opts,motion:{walk:tip,stand:tip,reach:tip,carry:tip,handX:195,handY:190,step:.496}});
   for(const k of Object.keys(base))assert(jointGap(near[k],base[k])<.001,'No snap at '+k+' when a visitor resumes dancing');
 }
});

test('Only the small costume pieces are cached; poses stay live, memory bounded and surfaces released',()=>{
 const source=fs.readFileSync(require.resolve('../assets/bunker-cast.js'),'utf8');
 const sheets=[],bitmaps=[],draws=[],calls=new Set();
 const paint=()=>new Proxy({globalAlpha:1,getTransform:undefined,drawImage(...args){draws.push(args[0]);}},{get(target,key){if(key in target)return target[key];return (..._args)=>calls.add(key);}});
 class Sheet{constructor(w,h){this.width=w;this.height=h;sheets.push(this);}
  getContext(){return paint();}
  transferToImageBitmap(){const b={width:this.width,height:this.height,closed:false,close(){this.closed=true}};bitmaps.push(b);return b;}}
 const G={OffscreenCanvas:Sheet};vm.runInNewContext(source,G);
 const ctx=paint(),draw=(id,phase,scale=.65,light=.75,warm=.1)=>G.BunkerCast.draw(ctx,id,{phase,scale,light,warm,style:'wave'});
 const positions=new Set();
 for(let i=0;i<121;i++){const p=draw(1,i/240);positions.add(p.hand.x.toFixed(7)+','+p.hand.y.toFixed(7));}
 assert.equal(positions.size,121);assert.equal(sheets.length,2,'Face and torso are prepared once for all 121 distinct joint poses');
 assert.equal(draws.length,2*121,'Each costume piece is drawn once, without crossfading two bodies');
 assert(calls.has('bezierCurveTo'),'The live sleeve shape stays attached to the shoulder');
 draw(4,.26,2);assert.equal(sheets.length,2,'Large guests keep their editable vector details');
 for(let level=0;level<9;level++)for(let id=0;id<18;id++)draw(id,level/13,.5,level/12,id%4/4);
 const used=bitmaps.filter(b=>!b.closed).reduce((n,b)=>n+b.width*b.height*4,0);
 assert(used>0&&used<=8*1024*1024);assert(bitmaps.some(b=>b.closed),'Old lighting variants are evicted');
 G.BunkerCast.release();assert(bitmaps.every(b=>b.closed));assert(sheets.every(s=>s.width===1&&s.height===1));
});
