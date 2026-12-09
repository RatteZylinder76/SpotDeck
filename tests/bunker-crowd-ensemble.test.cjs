const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const {html} = require('./spotdeck.test.cjs');
const cast = require('../assets/bunker-cast.js');

function viewport(width,height) {
  const portrait=height>width,compact=width<650||height<480;
  const side=portrait?.12:compact?.15:.23,boothSide=portrait?.29:.34;
  const top=portrait?.365:compact?.37:.40,wallHeight=portrait?.255:compact?.27:.24;
  const face=portrait?Math.min(width*.36,height*.22,260):Math.min(width*.25,height*.31,310);
  return {width,height,compact,reduced:false,stageY:height*.775,crowdTop:(compact?.74:.72)*height,targetX:width/2,
    wall:{x:width*side,y:height*top,width:width*(1-side*2),height:height*wallHeight},
    face:{x:(width-face)/2,y:height*.676-face*.78,width:face,height:face},
    booth:{x:width*boothSide,y:height*.666,width:width*(1-boothSide*2),height:height*.1}};
}

function spyCanvas() {
  const saves=[],ctx={
    globalAlpha:.86,globalCompositeOperation:'source-over',
    save(){saves.push([this.globalAlpha,this.globalCompositeOperation]);},
    restore(){assert(saves.length);[this.globalAlpha,this.globalCompositeOperation]=saves.pop();},
    createLinearGradient(){return {addColorStop(){}};},createRadialGradient(){return {addColorStop(){}};},
  };
  for(const name of ['clearRect','beginPath','closePath','moveTo','lineTo','fill','stroke','ellipse','arc',
    'fillRect','rect','clip','strokeRect','bezierCurveTo','quadraticCurveTo','rotate','translate','scale','setLineDash']) {
    ctx[name]=()=>{};
  }
  return ctx;
}

// Observe what is actually painted, including the stool insertion and filled
// glass, without making the code under test expose a new testing-only API.
function renderer() {
  const first=html.indexOf('  const BunkerScene='),last=html.indexOf('  const bunkerCueLooks',first);
  assert(first>=0&&last>first);
  const sceneCode=html.slice(first,last).replace('const pose=BunkerCast.draw(', 'const pose=drawCharacter(p,BunkerCast.draw,').replace(/return\s*\{\s*drawBunkerRoom\s*,[^}]*\};/,exports=>`
    const originalSeats=bunkerDrawStools,originalGlass=bunkerCounterGlass;
    bunkerDrawStools=(ctx,w,h,bar,compact,positions)=>{
      for(const pos of positions) reportSeat(bar.stools.find(stool=>stool.position===pos).foot);
      return originalSeats(ctx,w,h,bar,compact,positions);
    };
    bunkerCounterGlass=(ctx,x,y,r,liquid,opacity=1)=>{
      if(liquid>.01&&opacity>.01)reportGlass(x,y,liquid,opacity);
      return originalGlass(ctx,x,y,r,liquid,opacity);
    };
    ${exports}`);
  const paint=[],glasses=[],ctx=spyCanvas();
  const scene=vm.runInNewContext(sceneCode+'\nBunkerScene',{
    drawCharacter(instance,draw,c,id,options){
      const pose=draw(c,id,options);
      paint.push({kind:'person',id,slotId:instance.slotId,at:options.footY,options,pose});return pose;
    },
    reportSeat:at=>paint.push({kind:'seat',at}),reportGlass:(x,y,liquid,opacity)=>glasses.push({x,y,liquid,opacity}),
  });
  return {scene,frame(layout,time,overrides={}) {
    paint.length=glasses.length=0;
    scene.drawBunkerCrowd(ctx,layout.width,layout.height,layout,
      {time,beat:time*2.08,phase:.21,energy:.67,red:.72,fan:.9,spread:.82,playing:true,...overrides});
    assert.equal(ctx.globalAlpha,.86,'Crowd must restore its caller’s opacity');
    return {paint:paint.slice(),people:paint.filter(p=>p.kind==='person'),glasses:glasses.slice()};
  }};
}
const formats=[[1440,810],[844,390],[390,844],[320,568],[667,320],[3840,2160],[2520,1080],[3440,1440]];
const close=(a,b,tol=1e-6)=>Math.abs(a-b)<tol;
const near=(a,b,tolerance)=>Math.hypot(a.x-b.x,a.y-b.y)<tolerance;

test('Across eight viewports, real cast members occupy the floor at a scale shared with the DJ table and bar',()=>{
  const {scene}=renderer();
  for(const [w,h] of formats){
    const l=viewport(w,h),p=scene.bunkerCrowdPlan(w,h,l),{people,bar,room}=p;
    const allSlots=people.map(person=>person.slotId),designs=new Set(people.map(person=>person.id));
    assert.equal(new Set(allSlots).size,allSlots.length,'Each instance has a stable, unique floor position');
    for(const id of designs)assert(cast.characters[id]?.name,'Each slot resolves to a named design');
    if(w>=h){
      assert(people.length>=(l.compact?28:36)&&people.length<=(l.compact?34:42),'Landscape layouts retain a full dance floor');
      assert(designs.size>=16);
    }else assert(people.length>=9&&people.length<39,'Portrait adapts the crowd density');
    const sy=Math.min(h/900,1.65*w/1600),oy=(h-900*sy)*.45;
    const cropped=people.filter(p=>p.foot>=h);
    assert(cropped.length>=2&&cropped.every(p=>p.band>=3&&p.foot-p.height*.8<h),'Near silhouettes extend down beyond the picture while their upper body remains in frame');
    for(const person of people) {
      const {x,foot,height,stature}=person;
      assert(foot>oy+620*sy,'Shoes stand in front of the built stage');
      if(person.band<4)assert(x>0&&x<bar.pickupX,'A clear customer aisle separates the group from the service point');
      assert(close(height,stature*p.heightAt(foot)));
    }
    const rear=people.filter(p=>p.band===0),front=people.filter(p=>p.band===3);
    const rearHeight=rear.reduce((s,p)=>s+p.height/p.stature,0)/rear.length;
    const frontHeight=front.reduce((s,p)=>s+p.height/p.stature,0)/front.length;
    assert(frontHeight>rearHeight*1.35,'Nearer guests are larger along the same projection');
    assert(close(p.heightAt(bar.pickupY),248.50*sy,.12*sy),'The service-side reference is 1.80 m in the accepted room projection');
    assert(close(bar.staffHeight,241*sy,2*sy),'The bartender is an adult at the guest’s floor depth');
    const pickupDelta=(bar.pickupY-bar.serviceY)/p.heightAt(bar.pickupY);
    assert(pickupDelta>.55&&pickupDelta<.64,'The handover lies at waist height');
    if(w>=h&&!l.compact){
      assert.equal(people.length,36);
      const ref=people.find(c=>c.slotId===0),near=people.find(c=>c.slotId===64);
      assert(close(ref.x,465*w/1600)&&close(ref.foot,oy+645*sy)&&close(ref.height,191.62*sy),'The rear dancer retains the approved studio drawing’s dimensions');
      assert(close(near.height,451.52*sy),'The nearest dancer is preserved at the approved scale');
    }
  }
  const compact=viewport(667,320),wide=viewport(1440,810);
  const a=scene.bunkerCrowdPlan(compact.width,compact.height,compact),b=scene.bunkerCrowdPlan(wide.width,wide.height,wide);
  const clone=scene.bunkerCrowdPlan(compact.width,compact.height,{...compact});
  assert.deepEqual(Array.from(a.people,p=>[p.id,p.x,p.foot,p.phase]),Array.from(clone.people,p=>[p.id,p.x,p.foot,p.phase]));
  for(const entry of a.people){const match=b.people.find(p=>p.slotId===entry.slotId);assert(match);assert.equal(entry.id,match.id);assert.equal(entry.phase,match.phase);}
  const tv={...wide,lowPower:true,compact:true};const economy=scene.bunkerCrowdPlan(tv.width,tv.height,tv);assert(economy.people.length>=18&&economy.people.length<b.people.length);
});

test('Depth order includes every dancer and bar stool while the guest crosses the room',()=>{
  const r=renderer();
  for(const [w,h] of formats.slice(0,5)){
    const l=viewport(w,h),plan=r.scene.bunkerCrowdPlan(w,h,l);
    for(const t of [0,2.4,4.7,7.99,10.8,14.4]){
      const {paint,people}=r.frame(l,t);
      assert.equal(people.length,plan.people.length);
      assert.equal(new Set(people.map(p=>p.slotId)).size,people.length);
      assert(paint.some(p=>p.kind==='seat'),'Actual stool draws participate in the sampled frame');
      for(let i=1;i<paint.length;i++)assert(paint[i-1].at<=paint[i].at,'Nearer feet must always paint later');
      const observed=people.filter(p=>p.options.motion);
      assert(observed.length<2,'The traveller replaces a single dancer and is never drawn twice');
    }
    const reduced={...l,reduced:true};
    const a=r.frame(reduced,2),b=r.frame(reduced,10.8);
    assert(!a.people.some(p=>p.options.motion?.walk));
    assert.deepEqual(a.people.map(p=>[p.id,p.options.phase,p.options.x,p.at,p.pose.hand.x,p.pose.hand.y]),b.people.map(p=>[p.id,p.options.phase,p.options.x,p.at,p.pose.hand.x,p.pose.hand.y]));
  }
});

test('The same dancer walks out, meets the served glass with their actual hand, carries it, and returns',()=>{
  const r=renderer();
  for(const [w,h] of formats){
    const l=viewport(w,h),plan=r.scene.bunkerCrowdPlan(w,h,l),bar=plan.bar;
    const at=time=>r.frame(l,time),visitor=frame=>frame.people.find(p=>p.options.motion);
    const initial=at(0);
    for(let cycle=0;cycle<4;cycle++){
      const offset=cycle*31,outbound=visitor(at(offset+4.1)),served=at(offset+7.91),contact=at(offset+7.99),guest=visitor(contact);
      assert(guest&&outbound);assert.equal(outbound.slotId,guest.slotId);assert.equal(outbound.id,guest.id);
      const home=initial.people.find(p=>p.slotId===guest.slotId);
      assert(Math.abs(home.options.x-guest.options.x)>guest.options.scale*10);
      assert(outbound.options.x>home.options.x&&outbound.options.x<guest.options.x);
      assert.equal(served.glasses.length,1);assert.equal(contact.glasses.length,1,'Bar and guest never display two filled glasses');
      const target={x:bar.serviceX,y:bar.serviceY},maxGap=Math.max(1.35,guest.options.scale*2);
      assert(near(served.glasses[0],target,maxGap),'The poured glass reaches the point on the counter');
      assert(near(guest.pose.hand,target,maxGap),`Actual articulated hand meets the counter at ${w}×${h}, cycle ${cycle}, gap ${Math.hypot(guest.pose.hand.x-target.x,guest.pose.hand.y-target.y).toFixed(2)}`);
      assert(near(contact.glasses[0],guest.pose.hand,.005));
      const returning=at(offset+10.8),withCup=visitor(returning);
      assert.equal(withCup.slotId,guest.slotId);assert.equal(returning.glasses.length,1);assert(near(returning.glasses[0],withCup.pose.hand,.005));
      const after=at(offset+15),dancer=after.people.find(p=>p.slotId===guest.slotId);
      assert(close(dancer.options.x,home.options.x)&&close(dancer.at,home.at));
      assert.equal(after.people.length,initial.people.length);
      const second=visitor(at(offset+7.99+31));assert(second&&second.slotId!==guest.slotId,'Another real guest makes the next trip');
    }
  }
});

test('A beat-grid correction leaves the dance phase on its own continuous clock',()=>{
  const r=renderer(),l=viewport(1600,900);
  const a=r.frame(l,1,{beat:2,danceBeat:2}),b=r.frame(l,1+1/60,{beat:39,danceBeat:2+1/30});
  for(const [i,p] of a.people.entries()){
    const advance=b.people[i].options.phase-p.options.phase;
    assert(advance>0&&advance<=1/120+1e-9,'Smooth leg/arm phase despite a new beat reference');
  }
});
test('Returning to a group releases the pocket gesture before the visitor resumes a normal pose',()=>{
  const r=renderer(),l=viewport(1600,900),at=age=>r.frame(l,1.6+age);
  const previous=at(21.65),visitor=previous.people.find(p=>p.options.motion);
  assert(visitor);assert.equal(previous.glasses.length,0);
  assert(visitor.options.motion.reach<.03&&visitor.options.motion.carry===0);
  const back=at(21.71),ordinary=back.people.find(p=>p.slotId===visitor.slotId);
  assert(ordinary&&!ordinary.options.motion);assert.equal(visitor.at,ordinary.at);
});
