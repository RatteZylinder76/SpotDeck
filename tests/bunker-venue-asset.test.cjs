'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test');
const svg=fs.readFileSync(path.join(__dirname,'../assets/bunker-venue.svg'),'utf8');
const attr=(tag,name)=>tag.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'))?.[1];
const names=['room','booth','counter','attendant','tap','stool-far','stool-near','led'];
test('Bunker artwork keeps its editable scene layers independent of playback and network data',()=>{
 const ids=Array.from(svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]),unique=new Set(ids);
 assert.equal(unique.size,ids.length);
 for(const id of names)assert(unique.has('venue-'+id),id);
 for(const m of svg.matchAll(/(?:url\(#|href="#)([^)"]+)(?:\)|")/g))assert(unique.has(m[1]),m[1]);
 assert(!/<(?:script|image|foreignObject|text)\b/i.test(svg),'The stage architecture must not bake in a sample song, face or external art');
 assert(!/\b(?:href|src)="(?!#)/i.test(svg));
});
test('Every cropped room prop has an exclusive rectangle inside the texture sheet',()=>{
 const bounds=svg.match(/<svg\b[^>]+>/)[0],width=Number(attr(bounds,'width')),height=Number(attr(bounds,'height'));
 const sprites=Array.from(svg.matchAll(/<svg\b[^>]+>/g),m=>m[0]).filter(tag=>attr(tag,'id')?.startsWith('venue-')).map(tag=>({
   id:attr(tag,'id'),x:Number(attr(tag,'x')),y:Number(attr(tag,'y')),w:Number(attr(tag,'width')),h:Number(attr(tag,'height'))
 }));
 assert(sprites.length>=names.length);
 for(let i=0;i<sprites.length;i++){const a=sprites[i];assert(a.x>=0&&a.y>=0&&a.w>0&&a.h>0&&a.x+a.w<=width&&a.y+a.h<=height,a.id);
   for(const b of sprites.slice(i+1)){
     const overlap=Math.min(a.x+a.w,b.x+b.w)>Math.max(a.x,b.x)&&Math.min(a.y+a.h,b.y+b.h)>Math.max(a.y,b.y);
     assert(!overlap,a.id+' overlaps '+b.id+' and may leak into its drawing');
   }
 }
});
test('Renderer samples the same source cells and scene coordinates as the SVG',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),decl=html.match(/const bunkerTiles=(\{[\s\S]*?\n\});/);
 assert(decl);
 const tiles=require('node:vm').runInNewContext('('+decl[1]+')');
 const names={room:'room',booth:'booth',counter:'counter',attendant:'attendant',tap:'tap',stoolFar:'stool-far',stoolNear:'stool-near',wall:'led'};
 for(const [key,name] of Object.entries(names)){
   const tag=svg.match(new RegExp('<svg\\s+id="venue-'+name+'"[^>]*>'))[0];
   assert.deepEqual(Array.from(tiles[key]),[+attr(tag,'x'),+attr(tag,'y'),...attr(tag,'viewBox').split(/\s+/).map(Number)],key);
 }
});
test('Switching away while the artwork loads cannot repaint the old room; reopening can retry',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),start=html.indexOf('let bunkerAtlas='),end=html.indexOf('function bunkerDrawAttendant',start);
 assert(start>=0&&end>start);
 let loads=[],callbacks=0,painted=0;
 const scene=require('node:vm').runInNewContext(html.slice(start,end)+';({load:bunkerLoadVenue,release:bunkerReleaseVenue})',{
   Image:class{constructor(){loads.push(this);this.naturalWidth=1600;this.naturalHeight=1500;}},
   APP_RELEASE:{sourceId:'verified'},document:{createElement(){return {getContext(){return {drawImage(){painted++;}}}}}},
 });
 scene.load(()=>callbacks++);scene.load(()=>callbacks++);assert.equal(loads.length,1);
 assert.equal(loads[0].src,'./assets/bunker-venue.svg?v=verified');
 const stale=loads[0].onload;scene.release();stale();assert.equal(callbacks,0);assert.equal(painted,0);
 scene.load(()=>callbacks++);loads[1].onerror();scene.release();scene.load(()=>callbacks++);
 loads[2].onload();assert.equal(callbacks,1);assert.equal(painted,1);
 scene.release();
});
