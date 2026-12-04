const assert = require('node:assert/strict');
const test = require('node:test');
const {harness, html} = require('./spotdeck.test.cjs');

const berlin = {zone:'Europe/Berlin', celebration:'annual'};
const annualMidnight = Date.UTC(2026, 11, 31, 23);
const preferenceKey = 'spotdeck.facePreferences';

function setWallClock(h, epoch) {
  const monotonic = h.run('performance.now');
  let shift = 0;
  class WallDate extends Date {
    constructor(...args) { super(...(args.length ? args : [WallDate.now()])); }
    static now() { return epoch + monotonic() + shift; }
  }
  h.context.Date = WallDate;
  return ms => { shift += ms; };
}

function change(h, id, value) {
  const node = h.nodes.get(id);
  assert(node, `${id} is available in settings`);
  if(typeof value==='boolean')node.checked=value;
  else node.value=value;
  h.event(node, 'change');
  return node;
}

function stateAt(h, epoch, options) {
  return h.run(`newYearState(${epoch},${JSON.stringify(options)})`);
}

function newYearCanvas(h) {
  const paintLayer = node => {
    const paint = node.getContext();
    paint.createRadialGradient = paint.createLinearGradient;
    return node;
  };
  const createElement = h.document.createElement;
  h.document.createElement = tag => {
    const node = createElement(tag);
    return tag === 'canvas' ? paintLayer(node) : node;
  };
  const canvas = h.nodes.get('newYearCanvas');
  return paintLayer(canvas);
}

test('Berlin annual schedule is precise and derives the current phase after any jump', () => {
  const h = harness();
  const moments = [
    [-60001, 'evening', null, 60.001], [-60000, 'build', 0, 60],
    [-10001, 'build', 49.999, 10.001], [-10000, 'countdown', 0, 10],
    [-1, 'countdown', 9.999, .001], [0, 'finale', 0, 0], [19000, 'finale', 19, 0],
    [30000, 'after', 0, 0], [269000, 'after', 239, 0]
  ];
  for(const [delta,phase,elapsed,remaining] of moments){
    const state=stateAt(h,annualMidnight+delta,berlin);
    assert.equal(state.phase,phase);
    if(elapsed!==null)assert(Math.abs(state.elapsed-elapsed)<1e-8);
    assert(Math.abs(state.remaining-remaining)<1e-8);
    assert.equal(state.anchor,annualMidnight);
    assert.equal(state.year,2027);
    assert.equal(state.preview,false);
  }
  const expired=stateAt(h,annualMidnight+270000,berlin);
  assert.equal(expired.phase,'evening');
  assert.equal(expired.anchor,Date.UTC(2027,11,31,23));
  assert.equal(expired.year,2028);
  assert.equal(stateAt(h,annualMidnight+5000000,berlin).phase,'evening','A missed celebration is never replayed');
  assert.equal(stateAt(h,annualMidnight+18000,berlin).elapsed,18,'Waking during the finale enters at the current second');
});

test('Daily celebrations use calendar days through DST and the device zone', () => {
  const h=harness();
  const daily={zone:'Europe/Berlin',celebration:'daily'};
  const days=[
    [Date.UTC(2027,2,27,23),Date.UTC(2027,2,28,22),23],
    [Date.UTC(2027,9,30,22),Date.UTC(2027,9,31,23),25],
    [Date.UTC(2028,1,27,23),Date.UTC(2028,1,28,23),24]
  ];
  for(const [today,tomorrow,hours] of days){
    const next=stateAt(h,today+271000,daily);
    assert.equal(next.anchor,tomorrow);
    assert.equal(next.anchor-today,hours*3600000);
    assert.equal(stateAt(h,tomorrow-10000,daily).phase,'countdown');
    assert.equal(stateAt(h,tomorrow,daily).phase,'finale');
  }
  const deviceMidnight=new Date(2027,3,15).getTime();
  const local={zone:'local',celebration:'daily'};
  assert.equal(stateAt(h,deviceMidnight-5000,local).anchor,deviceMidnight);
  assert.equal(stateAt(h,deviceMidnight,local).phase,'finale');
  for(const [previewElapsed,phase,elapsed] of [[0,'countdown',0],[10,'finale',0],[25,'finale',15],[26,'after',0]]){
    const state=stateAt(h,deviceMidnight+7200000,{...local,previewElapsed});
    assert.equal(state.preview,true);
    assert.equal(state.phase,phase);
    assert.equal(state.elapsed,elapsed);
  }
});

test('Hourly celebrations use actual clock hours including the repeated Berlin hour', () => {
  const h = harness();
  const hourly = {zone:'Europe/Berlin',celebration:'hourly'};
  const spring = Date.UTC(2027, 2, 28, 1);
  const firstBerlinTwo = Date.UTC(2027, 9, 31, 0);
  const secondBerlinTwo = Date.UTC(2027, 9, 31, 1);
  for (const boundary of [spring,firstBerlinTwo,secondBerlinTwo]) {
    const countdown = stateAt(h,boundary-10000,hourly);
    assert.equal(countdown.phase,'countdown');
    assert.equal(countdown.remaining,10);
    assert.equal(countdown.anchor,boundary);
    const finale = stateAt(h,boundary,hourly);
    assert.equal(finale.phase,'finale');
    assert.equal(finale.elapsed,0);
    assert.equal(finale.anchor,boundary);
    assert.equal(stateAt(h,boundary+290000,hourly).anchor,boundary+3600000);
  }
  const localBoundary = new Date(2027,3,15,14).getTime();
  const local = {zone:'local',celebration:'hourly'};
  assert.equal(stateAt(h,localBoundary-10000,local).anchor,localBoundary);
  assert.equal(stateAt(h,localBoundary,local).phase,'finale');
});

test('Device-time hourly schedule distinguishes the local repeated hour on rollback', () => {
  const savedZone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    const h = harness();
    const options = {zone:'local',celebration:'hourly'};
    const firstOne = Date.UTC(2027,10,7,8);
    const secondOne = Date.UTC(2027,10,7,9);
    for (const boundary of [firstOne,secondOne]) {
      assert.equal(new Date(boundary).getHours(),1);
      assert.equal(stateAt(h,boundary-10000,options).anchor,boundary);
      assert.equal(stateAt(h,boundary,options).anchor,boundary);
    }
  } finally {
    if (savedZone === undefined) delete process.env.TZ;
    else process.env.TZ = savedZone;
  }
});

test('Settings migrate safely and persist independent New Year preferences', () => {
  assert.match(html, /id="seasonSetting"[^>]*>[^\n]*<option value="newyear">/);
  const choices = html.match(/<select\b[^>]*id="newYearCelebration"[^>]*>([\s\S]*?)<\/select>/)?.[1];
  assert.match(choices ?? '', /<option value="hourly">/);
  const h=harness({preferences:{season:'winter',newYearCelebration:'weekly',newYearZone:'UTC+20',newYearIntensity:'bright',newYearTimeSource:'ntp',newYearEndpoint:'https://user:pw@example.org/time#sensitive',newYearAcross:'true'}});
  assert.equal(h.nodes.get('newYearCelebration').value,'daily');
  assert.equal(h.nodes.get('newYearZone').value,'Europe/Berlin');
  assert.equal(h.nodes.get('newYearIntensity').value,'party');
  assert.equal(h.nodes.get('newYearTimeSource').value,'ptb');
  assert.equal(h.nodes.get('newYearEndpoint').value,'');
  assert.equal(h.nodes.get('newYearAcross').checked,false);
  change(h,'newYearTimeSource','device');
  change(h,'seasonSetting','newyear');
  change(h,'newYearCelebration','hourly');
  change(h,'newYearIntensity','quiet');
  change(h,'newYearZone','local');
  change(h,'newYearAcross',true);
  const saved=JSON.parse(h.store.get(preferenceKey));
  assert.equal(saved.season,'newyear');
  assert.equal(saved.newYearCelebration,'hourly');
  assert.equal(saved.newYearIntensity,'quiet');
  assert.equal(saved.newYearZone,'local');
  assert.equal(saved.newYearTimeSource,'device');
  assert.equal(saved.newYearAcross,true);
  const restored=harness({storage:{[preferenceKey]:JSON.stringify(saved)}});
  assert.equal(restored.nodes.get('seasonSetting').value,'newyear');
  assert.equal(restored.nodes.get('newYearCelebration').value,'hourly');
  assert.equal(restored.nodes.get('newYearAcross').checked,true);
});

test('PTB sync validates its echoes and chooses the least uncertain sample', async () => {
  const sockets=[];
  class TimeSocket {
    constructor(url,protocol){this.url=url;this.protocol=protocol;this.sent=[];sockets.push(this);}
    send(value){this.sent.push(JSON.parse(value));}
    close(){this.closed=true;}
  }
  const h=harness({preferences:{season:'off',newYearTimeSource:'device'},setupBrowser:({window})=>{window.WebSocket=TimeSocket;}});
  const jump=setWallClock(h,annualMidnight-60000);
  h.step(1);
  change(h,'newYearTimeSource','ptb');
  const synced=h.run('runtime.newYear.clock.sync(performance.now(),true)');
  assert.equal(sockets.length,1);
  const [socket]=sockets;
  assert.equal(socket.url,'wss://uhr.ptb.de/time');
  assert.equal(socket.protocol,'time');
  socket.onopen();
  const epochs=[annualMidnight+3000,annualMidnight+3050,annualMidnight+3100];
  for(const [i,rtt] of [85,15,32].entries()){
    assert.equal(socket.sent.length,i+1);
    assert.deepEqual(Object.keys(socket.sent[i]),['c']);
    assert(Number.isSafeInteger(socket.sent[i].c));
    h.step(rtt);
    const c=i===0?String(socket.sent[i].c):socket.sent[i].c;
    socket.onmessage({data:JSON.stringify({c,s:i===0?String(epochs[i]):epochs[i],e:2,l:0})});
  }
  assert.equal(await synced,true);
  assert(socket.closed);
  assert.equal(socket.onmessage,null);
  assert.equal(new Set(socket.sent.map(({c})=>c)).size,3);
  assert.equal(h.run('runtime.newYear.clock.sample.rtt'),15);
  assert.equal(h.run('runtime.newYear.clock.sample.epoch'),epochs[1]+15/2+32);
  assert.match(h.nodes.get('newYearTimeStatus').textContent,/PTB.*abgeglichen/i);
  const corrected=h.run('runtime.newYear.clock.time(performance.now())');
  h.step(42);
  assert.equal(h.run('runtime.newYear.clock.time(performance.now())'),corrected+42);
  jump(12000);
  assert.equal(h.run('runtime.newYear.clock.time(performance.now())'),h.context.Date.now(),'A device clock jump triggers a fresh sync');

  const rejected=h.run('runtime.newYear.clock.sync(performance.now(),true)');
  assert.equal(sockets.length,2);
  const invalid=sockets[1];
  invalid.onopen();
  invalid.onmessage({data:JSON.stringify({c:'wrong-echo',s:String(annualMidnight)})});
  assert.equal(await rejected,false);
  assert.match(h.nodes.get('newYearTimeStatus').textContent,/Gerätezeit/i);
});

test('A custom HTTPS clock only reads the declared bridge without credentials or redirects', async () => {
  const endpoint='https://time.example.test/utc';
  const h=harness({preferences:{season:'off',newYearTimeSource:'device'},fetcher:(url,_options,response)=>
    url===endpoint ? response({unixMs:annualMidnight,uncertaintyMs:5}) : response(null,204)});
  setWallClock(h,annualMidnight-60000);
  const urls=['http://time.example.test/utc','https://user:pw@time.example.test/utc','https://time.example.test/utc?token=abc','wss://time.example.test/utc#private','javascript:alert(1)'];
  for (const url of urls) assert.equal(h.run(`cleanNewYearEndpoint(${JSON.stringify(url)})`),'');
  assert.equal(h.run(`cleanNewYearEndpoint(${JSON.stringify(endpoint)})`),endpoint);
  change(h,'newYearTimeSource','custom');
  change(h,'newYearEndpoint',endpoint);
  const sync=h.run('runtime.newYear.clock.sync(performance.now(),true)');
  assert.equal(await sync,true);
  const request=h.requests.find(({url})=>url===endpoint);
  assert(request);
  assert.equal(request.options.credentials,'omit');
  assert.equal(request.options.redirect,'error');
  assert.equal(request.options.referrerPolicy,'no-referrer');
  assert.equal(request.options.headers,undefined);
  assert.equal(h.run('runtime.newYear.clock.sample.epoch'),annualMidnight);
  assert.match(h.nodes.get('newYearTimeStatus').textContent,/eigener Zeitserver.*abgeglichen/i);
});

test('Preview shares the animation loop and never changes the active Spotify track or theme', () => {
  const h=harness({width:844,height:390,preferences:{season:'winter',party:true,newYearTimeSource:'device',tempoLookup:false}});
  const canvas=newYearCanvas(h);
  setWallClock(h,annualMidnight-3600000);
  h.run('renderPlayback({item:{type:"track",id:"newyear-fixture",duration_ms:180000},progress_ms:30000,is_playing:true,device:{id:"speaker"}})');
  const settingsBefore = h.store.get(preferenceKey);
  const preview=h.nodes.get('newYearPreview');
  h.event(preview,'click');
  h.step(200);
  assert.equal(h.run('runtime.newYear.state.phase'),'countdown');
  assert.equal(h.run('runtime.newYear.state.preview'),true);
  assert.equal(h.nodes.get('newYearBanner').hidden,false);
  assert.equal(h.nodes.get('newYearDigits').textContent,'00:10');
  assert.equal(h.frames.size,1);
  h.step(10000);
  assert.equal(h.run('runtime.newYear.state.phase'),'finale');
  assert.equal(h.nodes.get('newYearDigits').textContent,'00:00');
  assert.equal(h.run('playback.item.id'), 'newyear-fixture');
  assert.equal(h.run('playback.device.id'), 'speaker');
  assert.equal(h.run('playback.is_playing'), true);
  assert.equal(h.run('activeSeason()'), 'winter');
  assert.equal(h.requests.filter(({options})=>['PUT','POST','DELETE'].includes(options.method)).length,0);
  assert.equal(h.frames.size,1);
  h.step(10000,500);
  assert.equal(h.nodes.get('newYearBanner').dataset.display,'welcome');
  assert.equal(h.nodes.get('newYearLabel').textContent,'Welcome to 2027');
  assert.match(h.nodes.get('newYearDigits').textContent,/^\d{2}:\d{2}:\d{2}$/);
  assert.equal(h.store.get(preferenceKey),settingsBefore);
  assert(h.run('runtime.newYear.confetti.length>0&&runtime.newYear.confetti.every(round=>round.preview)'));
  h.document.visibilityState='hidden';
  h.event(h.document,'visibilitychange');
  assert.equal(h.frames.size,0);
  assert.equal(canvas.hidden,true);
  h.step(30000);
  h.document.visibilityState='visible';
  h.event(h.document,'visibilitychange');
  h.step(100);
  assert.equal(h.nodes.get('newYearBanner').hidden,true);
  assert.equal(h.frames.size,1);
});

test('Hourly show counts up before returning to the persistent clock and bounds old paper rounds', () => {
  const h = harness({width:844,height:390,preferences:{
    season:'newyear',newYearCelebration:'hourly',newYearTimeSource:'device',tempoLookup:false
  }});
  const canvas = newYearCanvas(h);
  const hour = 3600000;
  const anchor = Date.UTC(2026, 11, 4, 17);
  const jump = setWallClock(h,anchor-14000);
  const banner = h.nodes.get('newYearBanner');
  const digits = h.nodes.get('newYearDigits');
  const label = h.nodes.get('newYearLabel');
  const rounds = () => JSON.parse(h.run(`
    JSON.stringify(runtime.newYear.confetti.map(({anchor,seed,preview})=>({anchor,seed,preview})))
  `));
  h.run(`{
    const scene=runtime.newYear.scene;
    const render=scene.render.bind(scene);
    scene.render=(now,state,options)=>{
      globalThis.newYearPaintedPapers=options.confetti;
      render(now,state,options);
    };
  }`);

  h.step(1000,1000);
  assert.equal(banner.hidden,false);
  assert.equal(banner.dataset.display,'clock');
  assert.equal(digits.textContent,'17:59:47');
  h.step(3000,1000);
  assert.equal(banner.dataset.display,'countdown');
  assert.equal(label.textContent,'Wir zählen runter');
  assert.equal(digits.textContent,'00:10');
  h.step(9000,1000);
  assert.equal(digits.textContent,'00:01');
  h.step(1000,1000);
  assert.equal(banner.dataset.display,'countup');
  assert.equal(digits.textContent,'00:00');
  h.step(9000,1000);
  assert.equal(digits.textContent,'00:09');
  assert.deepEqual(rounds().map(({anchor,preview})=>({anchor,preview})),[{anchor,preview:false}]);
  assert(Number.isFinite(rounds()[0].seed));
  assert.equal(h.run('newYearPaintedPapers[0].seed'),rounds()[0].seed);
  assert.equal(h.run('newYearPaintedPapers[0].age'),9);
  h.step(1000,1000);
  assert.equal(banner.dataset.display,'welcome');
  assert.equal(label.textContent,'Welcome to 2027');
  assert.equal(digits.textContent,'18:00:10');

  const firstRound = rounds()[0];
  jump(-12300);
  h.step(100,100);
  jump(2100);
  h.step(150,150);
  assert.deepEqual(rounds(),[firstRound],'Correcting the clock through the same hour does not launch a new round');

  for (const boundary of [anchor+hour,anchor+2*hour]) {
    jump(boundary-h.context.Date.now()-10000);
    h.step(10000,1000);
    const active = rounds();
    assert(active.length<=2);
    assert(active.some(round=>round.anchor===boundary&&!round.preview));
  }
  assert.equal(rounds().some(round=>round.anchor===anchor),false);
  h.step(300000,300000);
  assert.equal(banner.hidden,false);
  assert.equal(banner.dataset.display,'welcome');
  assert.equal(digits.textContent,'20:05:00');
  assert(h.run('newYearPaintedPapers.length')<=2);
  assert(h.run('newYearPaintedPapers.some(({age})=>age>10)'),'Settled paper stays in the scene after the count-up');
  const ground = h.run('runtime.newYear.scene.confettiLayer');
  assert.equal(ground.width,canvas.width);
  assert(ground.height>1&&ground.height<canvas.height/2,'Only the ground is painted into the settled layer');
  const groundPaints = ground.getContext().calls;
  assert(groundPaints>0);
  h.step(1000,1000);
  assert.equal(ground.getContext().calls,groundPaints,'Settled paper is composited without fresh particle painting');
  assert.equal(digits.textContent,'20:05:01');

  const reloaded = harness({storage:Object.fromEntries(h.store)});
  newYearCanvas(reloaded);
  setWallClock(reloaded,h.context.Date.now());
  reloaded.step(100,100);
  assert.equal(reloaded.nodes.get('newYearLabel').textContent,'Welcome to 2027');
  assert.equal(reloaded.nodes.get('newYearDigits').textContent,'20:05:01');
  assert.equal(reloaded.run('runtime.newYear.confetti.length'),0,'Paper does not accumulate in browser storage');
});

test('Daily countdown over the Winter theme respects Show mode, reduced motion and opt-out', () => {
  const h = harness({width:844,height:390,reduced:true,preferences:{
    season:'winter',showMode:true,newYearCelebration:'daily',newYearTimeSource:'device',tempoLookup:false
  }});
  const canvas = newYearCanvas(h);
  const berlinMidnight = Date.UTC(2026, 11, 3, 23);
  setWallClock(h, berlinMidnight - 12000);
  h.step(1);
  const banner = h.nodes.get('newYearBanner');
  assert.equal(banner.hidden, true);
  assert.equal(canvas.hidden, true);

  change(h, 'newYearAcross', true);
  h.step(2000, 1000);
  assert.equal(h.run('runtime.newYear.state.phase'), 'countdown');
  assert.equal(h.run('runtime.newYear.state.preview'), false);
  assert.equal(h.run('runtime.newYear.reservesSky'), true);
  assert.equal(h.nodes.get('newYearDigits').textContent, '00:10');
  assert.equal(canvas.dataset.overlay, 'true');

  h.step(10000, 1000);
  assert.equal(h.run('runtime.newYear.state.phase'), 'finale');
  assert.equal(h.nodes.get('newYearDigits').textContent, '00:00');
  assert.equal(h.nodes.get('vibeFace').dataset.newYearFace, 'false');
  assert.equal(h.nodes.get('app').dataset.controlsHidden, 'true');
  assert.equal(h.run('activeSeason()'), 'winter');
  assert.equal(h.nodes.get('showExit').hidden, false);

  h.step(300000,300000);
  assert.equal(banner.hidden,true,'Clock remains exclusive to the New Year theme');

  change(h, 'newYearCelebration', 'off');
  h.step(100);
  assert.equal(banner.hidden, true);
  assert.equal(canvas.hidden, true);
  assert.equal(h.run('runtime.newYear.reservesSky'), false);
});
