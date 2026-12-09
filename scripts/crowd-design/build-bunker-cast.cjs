'use strict';
// Build the dependency-free Canvas client from the same artwork and choreography as Tanzstudio.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'spotdeck-crowd-rig.cjs'),'utf8').split('module.exports=')[0];
const lib=vm.runInNewContext(src+'\n;({partsFor})');
const cast=['a','b','c'].flatMap(x=>require('./spotdeck-crowd-atelier-'+x+'.cjs')).map((c,i)=>({...c,name:({7:'Noa',12:'Lio'})[i]||c.name,sleeve:({1:'short',2:'short',7:'bare',8:'bare',11:'short',15:'bare'})[i]||'long'}));
const ops=[],opkeys=new Map();
function splitMarkup(svg){
 let scopes=[{fill:'#000000',stroke:'none','stroke-width':'1',opacity:'1'}],ids=[];
 for(const m of svg.matchAll(/<(\/)?(g|path|circle|ellipse)\b([^>]*)>/g)){
  let [,end,tag,atts]=m;
  if(end){if(tag==='g')scopes.pop();continue}
  const attrs=Object.fromEntries([...atts.matchAll(/([\w-]+)="([^"]*)"/g)].map(v=>[v[1],v[2]])),a={...scopes.at(-1),...attrs};
  if(tag==='g'){scopes.push(a);continue}
  if(a.d==='__CONTOUR__')continue;
  const g=tag==='path'?a.d:[+a.cx||0,+a.cy||0,+(a.r??a.rx),+(a.r??a.ry)];
  const op=[g,a.fill,a.stroke,+a['stroke-width'],a['stroke-linecap']||'butt',a['stroke-linejoin']||'miter',a['stroke-dasharray']||'',+a.opacity,a['fill-rule']||'nonzero',a.transform==='scale(-1 1)'?-1:1];
  while(op.length>3&&op.at(-1)===[null,null,null,1,'butt','miter','',1,'nonzero',1][op.length-1])op.pop();
  const key=JSON.stringify(op);if(!opkeys.has(key)){opkeys.set(key,ops.length);ops.push(op)}ids.push(opkeys.get(key));
 }
 return ids;
}
let keys;const people=cast.map((c,id)=>{let pieces=lib.partsFor(c,id);keys??=pieces.map(p=>p[0]);return {name:c.name,look:c.look,move:c.move,scale:c.scale,w:c.w,hip:c.hip,surface:c.sleeve==='bare'?c.skin:c.top,pieces:pieces.map(p=>splitMarkup(p[1]))}});
const geometry=src.slice(src.indexOf('const TAU'),src.indexOf('function shade'))+src.slice(src.indexOf('function rot'),src.indexOf('function partsFor'));
const tpl=fs.readFileSync(path.join(__dirname,'bunker-cast.template'),'utf8');
const output=path.join(__dirname,'../../assets/bunker-cast.js');
const rendered=tpl.replace('/*{GEOMETRY}*/',()=>geometry.replace('rot(sign*x,y,chest[2])','rot(sign*x*chest[3],y*chest[4],chest[2])')).replace('/*{PEOPLE}*/',()=>JSON.stringify(people)).replace('/*{PIECES}*/',()=>JSON.stringify(keys)).replace('/*{OPS}*/',()=>JSON.stringify(ops));
if(process.argv.includes('--check')){
  if(rendered!==fs.readFileSync(output,'utf8'))throw Error('Bunker character artwork changed. Rebuild assets/bunker-cast.js before release.');
}else fs.writeFileSync(output,rendered);
