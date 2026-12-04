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
  const canvas = h.nodes.get('newYearCanvas');
  canvas.getContext().createRadialGradient = canvas.getContext().createLinearGradient;
  return canvas;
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

test('Settings migrate safely and persist independent New Year preferences', () => {
  assert.match(html, /id="seasonSetting"[^>]*>[^\n]*<option value="newyear">/);
  const h=harness({preferences:{season:'winter',newYearCelebration:'weekly',newYearZone:'UTC+20',newYearIntensity:'bright',newYearTimeSource:'ntp',newYearEndpoint:'https://user:pw@example.org/time#sensitive',newYearAcross:'true'}});
  assert.equal(h.nodes.get('newYearCelebration').value,'daily');
  assert.equal(h.nodes.get('newYearZone').value,'Europe/Berlin');
  assert.equal(h.nodes.get('newYearIntensity').value,'party');
  assert.equal(h.nodes.get('newYearTimeSource').value,'ptb');
  assert.equal(h.nodes.get('newYearEndpoint').value,'');
  assert.equal(h.nodes.get('newYearAcross').checked,false);
  change(h,'newYearTimeSource','device');
  change(h,'seasonSetting','newyear');
  change(h,'newYearCelebration','annual');
  change(h,'newYearIntensity','quiet');
  change(h,'newYearZone','local');
  change(h,'newYearAcross',true);
  const saved=JSON.parse(h.store.get(preferenceKey));
  assert.equal(saved.season,'newyear');
  assert.equal(saved.newYearCelebration,'annual');
  assert.equal(saved.newYearIntensity,'quiet');
  assert.equal(saved.newYearZone,'local');
  assert.equal(saved.newYearTimeSource,'device');
  assert.equal(saved.newYearAcross,true);
  const restored=harness({storage:{[preferenceKey]:JSON.stringify(saved)}});
  assert.equal(restored.nodes.get('seasonSetting').value,'newyear');
  assert.equal(restored.nodes.get('newYearCelebration').value,'annual');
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
  assert.equal(h.run('playback.item.id'), 'newyear-fixture');
  assert.equal(h.run('playback.device.id'), 'speaker');
  assert.equal(h.run('playback.is_playing'), true);
  assert.equal(h.run('activeSeason()'), 'winter');
  assert.equal(h.requests.filter(({options})=>['PUT','POST','DELETE'].includes(options.method)).length,0);
  assert.equal(h.frames.size,1);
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

  change(h, 'newYearCelebration', 'off');
  h.step(100);
  assert.equal(banner.hidden, true);
  assert.equal(canvas.hidden, true);
  assert.equal(h.run('runtime.newYear.reservesSky'), false);
});
