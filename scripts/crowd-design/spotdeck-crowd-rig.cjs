const styles = {
  groove: ['Two-Step', 'Ein Fuß setzt seitlich auf. Das Becken folgt, während die Schultern leicht zurückdrehen.'],
  shuffle: ['Shuffle', 'Ferse und Spitze wechseln sich ab. Ein Schuh hebt ab, der andere trägt das Gewicht.'],
  wave: ['Armwelle', 'Der Impuls läuft von der Schulter über den Ellbogen bis zur Hand. Die Füße halten den Puls.'],
  house: ['House-Step', 'Ein Fuß kreuzt nach innen und öffnet wieder. Der Oberkörper federt über dem Standbein.'],
  lean: ['Slow Sway', 'Das Gewicht wandert langsam zwischen beiden Beinen. Kopf und Schultern folgen zeitversetzt.'],
  bounce: ['Bass-Bounce', 'Beide Knie federn kurz auf den Schlag. Die Arme antworten abwechselnd auf den Offbeat.']
};
const TAU = Math.PI * 2;
const n = v => Math.round(v * 100) / 100;
const wave = turns => Math.sin(turns * TAU);
const pulse = x => Math.sin(Math.PI * x) ** 2;
const mix = (a,b,t) => a+(b-a)*t;
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[c]);
function shade(color,value) {
  const num = parseInt(color.slice(1),16);
  const channel = shift => Math.round(mix((num>>shift)&255,value>0?255:0,Math.abs(value))).toString(16).padStart(2,'0');
  return '#'+channel(16)+channel(8)+channel(0);
}
function palette(c,markup) {
  return markup.replace(/var\(--(skin|hair|top|leg|shoe)\)/g,(_,k)=>c[k]);
}
const identity = [0,0,0,1,1];
const tf = ([x,y,a,sx,sy]) => 'translate('+n(x)+' '+n(y)+') rotate('+n(a)+') scale('+n(sx)+' '+n(sy)+')';
function rot(x,y,degrees) {
  const a=degrees*Math.PI/180;
  return [x*Math.cos(a)-y*Math.sin(a), x*Math.sin(a)+y*Math.cos(a)];
}
function link(a,b,base) {
  const [dx,dy]=[b[0]-a[0],b[1]-a[1]];
  return [a[0],a[1],-Math.atan2(dx,dy)*180/Math.PI,1,Math.hypot(dx,dy)/base];
}
// One continuous four-beat cycle. Contacting shoes keep their world anchor.
function pose(c,id,style,phase) {
  const t=(phase%1+1)%1, beat=t*4, bass=(1-Math.cos(beat*TAU))*.5;
  const drift=wave(t), accent=wave(t+.125), v=(id%5-2)*.34;
  const config={
    groove:[5.6,3.8,5.8,8,4], shuffle:[4.1,3.1,5,11,9], wave:[3.8,2.2,4.4,3.5,2.6],
    house:[6.5,4.7,7.6,10.5,7.6], lean:[7,1.3,8.5,2.2,1.4], bounce:[2.6,6.8,3.7,3.6,4.6]
  }[style];
  const [travel,drop,tilt,stepWidth,lift]=config;
  const px=travel*drift+.4*v, py=2+drop*(style==='lean'?(1-wave(2*t))*.5:bass);
  const lean=tilt*wave(t+(style==='wave'?.12:.04))+v;
  const parts={}, torsoPoint=(x,y)=>{const a=rot(x,y,lean);return [px+a[0],py+a[1]];};
  parts.torso=[px,py,lean,1,1];
  parts.pelvis=[px,py-.8,lean*.18,1,1];
  const neck=torsoPoint(0,-50);
  parts.head=[neck[0],neck[1],lean*.58+wave(t+.18)*2+v,1,1];
  for(const s of [-1,1]){
    const tag=s<0?'l':'r', half=(t+(s<0?0:.5))%1;
    const u=Math.min(1,half*2), airborne=half<.5?pulse(u):0;
    const hip=[px+s*c.hip*.56,py-.8], outward=style==='house'?-1:1;
    const ankle=[s*(c.hip*.84+4+outward*stepWidth*airborne),72-lift*airborne];
    const knee=[mix(hip[0],ankle[0],.49)+s*(2+bass*1.6)+airborne*(style==='shuffle'?s*5:-s*2),mix(hip[1],ankle[1],.51)];
    parts[tag+'Thigh']=link(hip,knee,35);parts[tag+'Shin']=link(knee,ankle,35);
    parts[tag+'Shoe']=[ankle[0],ankle[1],s*(airborne*(style==='shuffle'?23:8)),s,1];
    const handWave=wave(t+(s>0?.5:0)), off=wave(beat/2+(s>0?.25:0));
    // Angles measured from the downward vertical. Forearm and upper arm have their own timing.
    let upper,lower;
    switch(style){
      case 'wave': {
        const liftArm=(1+wave(t+(s>0?.51:0)))*.5;
        upper=18+111*liftArm;lower=64+123*(1+wave(t+(s>0?.43:-.08)))*.5;
        break;
      }
      case 'shuffle': upper=24+handWave*18;lower=66+wave(t+(s<0?.12:.62))*48;break;
      case 'house': upper=34+handWave*28;lower=86+off*43;break;
      case 'lean': upper=12+handWave*8;lower=18+handWave*12+(s>0?25:0);break;
      case 'bounce': upper=26+off*17;lower=96+wave(beat/2+(s>0?.14:.64))*30;break;
      default: upper=18+handWave*12;lower=47+wave(t+(s<0?.16:.66))*26;
    }
    upper+=v*4;lower+=v*5;
    // A raised arm brings its shoulder blade slightly up and inward.
    const elevation=(1-Math.cos(upper*Math.PI/180))*.60;
    const shoulder=torsoPoint(s*(c.w-2.8-1.05*elevation),-43.4-3.1*elevation);
    const first=rot(0,22,-s*upper+lean*.65), second=rot(0,20,-s*lower+lean*.36);
    const elbow=[shoulder[0]+first[0],shoulder[1]+first[1]],hand=[elbow[0]+second[0],elbow[1]+second[1]];
    parts[tag+'Upper']=link(shoulder,elbow,22);parts[tag+'Fore']=link(elbow,hand,20);
    parts[tag+'Hand']=[...hand,-s*lower+lean*.36+s*off*7,s,1];
  }
  return parts;
}
// Root the two edges in the back panel. Express those roots in upper-arm
// coordinates so the sleeve can bend between the collar and the moving elbow.
function shoulderContour(c,side,p) {
  const sign=side==='l'?-1:1, arm=p[side+'Upper'], chest=p.torso,w=c.w*.265;
  const point=(x,y)=>n(x)+' '+n(y)+' ';
  const fixed=(x,y)=>{
    const [tx,ty]=rot(sign*x,y,chest[2]);
    const [ax,ay]=rot(chest[0]+tx-arm[0],chest[1]+ty-arm[1],-arm[2]);
    return point(ax/arm[3],ay/arm[4]);
  };
  const handward=(out,down)=>point(sign*out,down);
  const raise=(1-Math.cos((arm[2]-chest[2])*Math.PI/180))*.6;
  return 'M'+fixed(c.w*.38,-49.3)+'C'+fixed(c.w*.65,-49.4-raise*.8)
    +handward(w+1.25,-2)+handward(w+.55,5.5)
    +'C'+handward(w+.2,9.25)+handward(w*.92,16.3)+handward(w*.83,21.8)
    +'Q'+handward(0,26.8)+handward(-w*.83,21.8)
    +'C'+handward(-w*.92,16)+handward(-w*.92,13.2)+handward(-w,9.4)
    +'C'+handward(-w*1.12,4.2)+fixed(c.w*.92,-32.1-raise)+fixed(c.w*.69,-27.5)
    +'L'+fixed(c.w*.38,-32)+'Z';
}
function partsFor(c,id) {
  const ink=shade(c.leg,-.55), edge=shade(c.leg,.25), seam=shade(c.top,.28), dark=shade(c.top,-.23);
  const widths={wide:[6.7,6.9,7.3],straight:[6.4,5.1,4.5],taper:[6.1,4.9,3.25],flare:[5.8,4.1,7.5]}[c.cut];
  // Long jackets, bare arms, short or full sleeves are configured per look.
  const length=c.sleeve||'long';
  const w=c.w*.265, [th,k,hem]=widths;
  const rim=shade(c.skin,.12);
  const all=[];
  for(const side of ['l','r']){
    const s=side==='l'?-1:1, crease=s===-1?edge:shade(c.leg,.12);
    const toe=5.8+(id%4)*.52, sole=shade(c.shoe,.43);
    all.push([side+'Shoe','<path d="M-3.85-3.8Q-.4-5.3 2.8-3.7L4.1-.6Q'+toe+' -.1 '+toe+' 3.2L'+toe+' 4.7Q3.5 6.75-3.4 6.05Q-5.0 5.35-4.7 3.2Z" fill="'+c.shoe+'" stroke="'+shade(c.shoe,-.46)+'" stroke-width=".76"/><path d="M-4.1 4.9Q.2 6.1 '+n(toe-.2)+' 4.2" fill="none" stroke="'+sole+'" stroke-width="1.15"/><path d="M-2.8-.9Q-.2.5 2.6-.9L2.7 1.8Q0 3-3.1 2.0Z" fill="'+shade(c.shoe,-.19)+'"/><path d="M-.35-3.6L.0.4" stroke="'+sole+'" stroke-width=".82"/>']);
    all.push([side+'Thigh','<path d="M-'+th+' -1.2Q0-5.4 '+th+' -1.2L'+k+' 34Q'+k+' 39 0 39Q-'+k+' 39 -'+k+' 34Z" fill="'+c.leg+'"/><path d="M'+n(s*(th-1.4))+' 2L'+n(s*(k-1.4))+' 32" stroke="'+crease+'" stroke-width=".75" fill="none"/>']);
    all.push([side+'Shin','<path d="M-'+k+' .2Q-'+k+' -3.2 0 -3.2Q'+k+' -3.2 '+k+' .2L'+hem+' 34.6Q0 37.6 -'+hem+' 35Z" fill="'+c.leg+'"/><path d="M'+n(s*(k-1.35))+' 2L'+n(s*(hem-1.25))+' 32M-'+n(hem*.72)+' 32Q0 33.6 '+n(hem*.78)+' 32.5" stroke="'+crease+'" stroke-width=".75" fill="none"/>']);
  }
  // Garment details stay on their corresponding leg throughout flexion.
  for(const item of all){
    const [key]=item;
    if(key.endsWith('Thigh')&&[0,4,8,10,12,16].includes(id)){
      const flip=key[0]==='l'?1:-1;
      item[1]+='<g transform="scale('+flip+' 1)"><path d="M-5 9L1.7 10L1 20L-5 20.5Z" fill="'+shade(c.leg,-.10)+'" stroke="'+edge+'" stroke-width=".58"/><path d="M-5 10L-1.6 12.3L1.7 11" fill="none" stroke="'+edge+'" stroke-width=".68"/></g>';
    }
    if(key.endsWith('Shin')&&[3,5,6,11,15].includes(id)){
      const sx=key[0]==='l'?-1:1;
      item[1]+='<path d="M'+n(sx*(k-.5))+' 2L'+n(sx*(hem-.55))+' 30" fill="none" stroke="'+shade(c.top,.24)+'" stroke-width="1.45"/>';
    }
  }
  const h=c.hip*.99;
  all.push(['pelvis','<path d="M-'+n(h*.89)+'-5.5Q0-8 '+n(h*.89)+'-5.5Q'+n(h+1.6)+'-.2 '+n(h+.35)+' 8.3L'+n(h*.38)+' 11.1Q1.5 12.2 0 11.6Q-1.6 12.3-'+n(h*.37)+' 11.1L-'+n(h+.35)+' 8.3Q-'+n(h+1.6)+'-.3-'+n(h*.89)+'-5.5Z" fill="'+c.leg+'"/><path d="M-'+n(h*.80)+' 2Q0 4.6 '+n(h*.80)+' 2M0 4.4V10.4" stroke="'+shade(c.leg,.12)+'" stroke-width=".72" fill="none"/>']);
  for(const side of ['l','r']){
    const isBare=length==='bare',long=length==='long',f=side==='l'?1:-1;
    const U=isBare?c.skin:c.top,F=long?c.top:c.skin;
    all.push([side+'Upper','<path data-shoulder="'+side+'" d="__CONTOUR__" fill="'+U+'">__MORPH__</path>'+(length==='short'?'<path d="M-'+n(w*.9)+' 13.5L'+n(w*.9)+' 14L'+n(w*.82)+' 22.4Q0 26 -'+n(w*.82)+' 22Z" fill="'+c.skin+'"/><path d="M-'+n(w*.94)+' 13Q0 15 '+n(w*.94)+' 13.7" stroke="'+seam+'" fill="none" stroke-width=".9"/>':'')+'<path d="M'+n(-f*w*.69)+' 1Q'+n(-f*w*.9)+' 6 '+n(-f*w*.66)+' 12" fill="none" stroke="'+(isBare?rim:seam)+'" stroke-width=".85"/>']);
    all.push([side+'Fore','<path d="M-'+n(w*.83)+' .1Q-'+n(w*.72)+' -3.6 0 -3.6Q'+n(w*.88)+' -3.6 '+n(w*.85)+' .1Q'+n(w*.85)+' 7 2.45 20.5L-2.45 20.5Q-'+n(w*.82)+' 8 -'+n(w*.83)+' .1Z" fill="'+F+'"/>'+(long?'<path d="M-2.95 17.1Q0 17.7 3 17.1L2.65 20.9H-2.6Z" fill="'+dark+'"/><path d="M-2.7 17.5H2.7" stroke="'+seam+'" stroke-width=".65"/>':'')]);
    all.push([side+'Hand','<path d="M-2.35-1L2.3-1Q2.7.7 3.6 2.1Q4.55 4 3.6 4.5L2.65 3.9Q3.2 7.3 1.4 8.3Q-.3 9-2 7.3L-2.9 4.4Q-3.5 2.3-2.35-1Z" fill="'+c.skin+'"/><path d="M-1.9 6.4L-.85 7.6" stroke="'+shade(c.skin,-.18)+'" stroke-width=".55"/>']);
  }
  all.push(['torso',palette(c,c.torso)],['head',palette(c,c.head)]);
  return all;
}
function rig(c,id,mode='static',phase=.08,bpm=124,customStyle) {
  const style=customStyle||c.move, frames=48;
  if(mode==='animation') phase=Math.round(phase*frames)/frames;
  const base=pose(c,id,style,phase);
  const samples=mode==='animation'?Array.from({length:frames+1},(_,i)=>pose(c,id,style,phase+i/frames)):null;
  const anim=(type,values)=>'<animateTransform attributeName="transform" type="'+type+'" dur="'+Number((240/bpm).toFixed(6))+'s" values="'+values.join(';')+'" repeatCount="indefinite"/>';
  return partsFor(c,id).map(([key,svg])=>{
    const transform=base[key];
    if(key.endsWith('Upper')){
      const side=key[0];
      const morph=samples?'<animate attributeName="d" dur="'+Number((240/bpm).toFixed(6))+'s" values="'+samples.map(p=>shoulderContour(c,side,p)).join(';')+'" repeatCount="indefinite"/>':'';
      svg=svg.replace('__CONTOUR__',shoulderContour(c,side,base)).replace('__MORPH__',morph);
    }
    if(!samples)return '<g data-joint="'+key+'" transform="'+tf(transform)+'">'+svg+'</g>';
    const vals=samples.map(p=>p[key]);
    // Unwrap across ±180° before interpolating, so a raised wrist never snaps round.
    let prev=vals[0][2];const angles=vals.map(v=>{let a=v[2];while(a-prev>180)a-=360;while(a-prev< -180)a+=360;prev=a;return n(a);});
    const same=v=>v.every(i=>i===v[0]), trans=vals.map(v=>n(v[0])+' '+n(v[1])),scale=vals.map(v=>n(v[3])+' '+n(v[4]));
    return '<g data-joint="'+key+'" transform="translate('+trans[0]+')">'+(same(trans)?'':anim('translate',trans))+'<g transform="rotate('+angles[0]+')">'+(same(angles)?'':anim('rotate',angles))+'<g transform="scale('+scale[0]+')">'+(same(scale)?'':anim('scale',scale))+svg+'</g></g></g>';
  }).join('');
}
module.exports={styles,pose,tf,rig,esc,n,shoulderContour};
