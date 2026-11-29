const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {harness}=require("./spotdeck.test.cjs");

const trackId="SPOTDECKvoicecheck0001";
function track(name,artist,id=trackId,extra={}){
  return {type:"track",id,uri:"spotify:track:"+id,name,artists:[{name:artist}],duration_ms:193000,...extra};
}
const original=track("Stressed Out","Twenty One Pilots");
const cover=track("Stressed Out","Cover Artist","SPOTDECKvoicecheck0002");
const pretty=track("Pretty Ugly","Zara Larsson","SPOTDECKvoicecheck0003");
const sun=track("Sonne","Rammstein","SPOTDECKvoicecheck0004",{album:{name:"Mutter"},duration_ms:272000,external_ids:{isrc:"DE0002600004"}});
const sunEdition=track("Sonne","Rammstein","SPOTDECKvoicecheck0005",{album:{name:"Konzertmitschnitt"},duration_ms:309000,external_ids:{isrc:"DE0002600005"}});
const playbackData={item:original,device:{id:"living-room",name:"Wohnzimmer",volume_percent:45,supports_volume:true},is_playing:true,progress_ms:7000};
const songs=[original];
let nextTranscript="Spiel Stressed Out von Twenty One Pilots.";
let nextEnglish="";
const streams=[],workers=[],spoken=[],audioNodes=[];
let transientGrant;
class AudioContext {
  constructor(){
    this.sampleRate=48000;
    this.destination={};
    this.audioWorklet={addModule:async url=>assert.match(url.pathname,/\/voice\/microphone\.js$/)};
  }
  resume(){return Promise.resolve()}
  close(){return Promise.resolve()}
  createMediaStreamSource(){return {connect(){},disconnect(){}}}
}
class AudioWorkletNode {
  constructor(){
    this.port={close(){},postMessage:()=>queueMicrotask(()=>this.port.onmessage?.({data:"flushed"}))};
    audioNodes.push(this);
  }
  connect(){}
  disconnect(){}
}
class Worker {
  constructor(url,options){
    assert.match(url.pathname,/\/voice\/whisper-worker\.mjs$/);
    assert.equal(options.type,"module");
    assert(url.searchParams.get("v"));
    this.messages=[];
    workers.push(this);
  }
  postMessage(message,transfer){
    this.messages.push(message);
    if(message.type==="transcribe"){
      assert(message.samples.length>=4800&&message.samples.length<200000,"The microphone clip is converted to bounded 16 kHz PCM");
      assert.equal(transfer[0],message.samples.buffer,"Only PCM is transferred into the local worker");
    }
    queueMicrotask(()=>this.onmessage({data:{id:message.id,type:message.type==="load"?"ready":"transcript",text:nextTranscript,alternatives:message.alternative&&nextEnglish?[nextEnglish]:[]}}));
  }
  terminate(){this.closed=true}
}
class Utterance {constructor(text){this.text=text}}
const speechSynthesis={
  getVoices:()=>[{name:"Teststimme",lang:"de-DE",voiceURI:"test-local",localService:true}],
  addEventListener(){},cancel(){},speak(utterance){spoken.push(utterance.text);utterance.onend()}
};
function createStream(){
  const microphone={stopped:false,stop(){this.stopped=true}};
  const stream={microphone,getTracks:()=>[microphone]};
  streams.push(stream);
  return stream;
}
const h=harness({
  session:true,preferences:{tempoLookup:false},
  setupBrowser({window,navigator,location}){
    Object.assign(window,{AudioContext,AudioWorkletNode,Worker,SpeechSynthesisUtterance:Utterance,speechSynthesis});
    location.href=location.origin+location.pathname;
    navigator.mediaDevices={getUserMedia:({audio,video})=>{
      assert(audio.echoCancellation&&audio.noiseSuppression);
      assert.equal(video,false);
      return transientGrant||Promise.resolve(createStream());
    }};
  },
  fetcher(url,options,response){
    const request=new URL(url);
    if(request.pathname==="/v1/search")return response({tracks:{items:songs}});
    if(request.pathname==="/v1/me/player"&&options.method!=="PUT")return response(playbackData);
    return response(null,204);
  }
});
const press=id=>h.event(h.nodes.get(id),"click");
const sends=(path,method)=>h.requests.filter(x=>x.options.method===method&&new URL(x.url).pathname==="/v1/me/player/"+path);
const played=()=>sends("play","PUT");
const queued=()=>sends("queue","POST");
async function sayByMic(text,{open=true,pause=false,alternate=""}={}){
  nextTranscript=text;
  nextEnglish=alternate;
  if(open)press("jarvisMic");
  await h.flush();
  assert.equal(h.run("jarvis.mode"),"recording");
  h.run("jarvisHandleBlock(jarvis.capture,new Float32Array(14400).fill(.09))");
  if(pause){
    h.run("jarvisHandleBlock(jarvis.capture,new Float32Array(57600))");
    assert.equal(h.run("jarvis.mode"),"recording","A 1.2-second pause no longer ends the recording");
  }
  press("jarvisCapture");
  await h.flush();
}
(async()=>{
  await h.flush();
  assert.equal(streams.length,0,"No microphone access before an explicit action");
  assert.equal(workers.length,0,"The Whisper model is not loaded on startup");
  assert.equal(h.nodes.get("jarvisMic").hidden,false);
  assert.equal(h.nodes.get("jarvisVoice").value,"","New users get the natural voice");
  h.nodes.get("jarvisVoice").value="system";
  h.event(h.nodes.get("jarvisVoice"),"change");
  await sayByMic("Spiel Stressed Out von Twenty One Pilots.");
  assert.equal(played().length,1);
  assert.equal(new URL(played()[0].url).searchParams.get("device_id"),"living-room");
  assert.deepEqual(JSON.parse(played()[0].options.body),{uris:[original.uri]});
  assert(streams[0].microphone.stopped,"The microphone stops before playback");
  assert.match(spoken[0],/Spiele Stressed Out/);
  assert.equal(h.nodes.get("jarvisTranscript").textContent,"Spiel Stressed Out von Twenty One Pilots.");
  assert.equal(h.nodes.get("jarvisHeard").hidden,false);
  assert(![...h.store.values()].some(value=>value.includes("Spiel Stressed Out")),"Spoken transcripts are not saved");

  songs.push(cover);
  await sayByMic("Spiel Stressed Out.");
  assert.equal(played().length,1,"Ambiguous results are never played without confirmation");
  const choices=h.nodes.get("jarvisChoices").children;
  assert.equal(choices.length,2);
  assert(spoken.some(phrase=>/^Eins\. Stressed Out von /.test(phrase)),"Track choices are announced with the song name");
  h.event(choices[0],"click");
  await h.flush();
  assert.equal(played().length,2);
  await sayByMic("Pack Stressed Out von Twenty One Pilots in die Warteschlange.");
  assert.equal(queued().length,1);
  assert.equal(new URL(queued()[0].url).searchParams.get("uri"),original.uri);

  songs.push(pretty);
  await sayByMic("Spiel.",{pause:true});
  assert.equal(played().length,2);
  assert.equal(h.run("jarvis.mode"),"recording","A single follow-up starts after the spoken question");
  assert.equal(h.nodes.get("jarvisTranscript").textContent,"Spiel.","Recognized text remains visible during follow-up");
  assert.equal(spoken.at(-1),"Welchen Song soll ich spielen?");
  await sayByMic("Pretty Ugly von Zara Larsson.",{open:false});
  assert.equal(played().length,3);
  assert.deepEqual(JSON.parse(played().at(-1).options.body),{uris:[pretty.uri]});
  assert.equal(h.nodes.get("jarvisTranscript").textContent,"Pretty Ugly von Zara Larsson.");

  await sayByMic("Du hast einen Peer derhaben.");
  assert.equal(played().length,3);
  assert.equal(h.nodes.get("jarvisCorrection").hidden,false);
  h.nodes.get("jarvisCorrectionText").value="Pretty Ugly von Zara Larsson";
  h.event(h.nodes.get("jarvisCorrection"),"submit");
  await h.flush();
  assert.equal(played().length,4,"A typed correction uses the same track selection");

  await sayByMic("Prititug lief von Server Larsen.",{alternate:"Pretty Ugly from Sarah Larsson."});
  assert.equal(played().length,4,"An alternate transcript cannot start a song on its own");
  assert.equal(h.nodes.get("jarvisTranscript").textContent,"Prititug lief von Server Larsen.");
  assert.match(h.nodes.get("jarvisAlternative").textContent,/Pretty Ugly from Sarah Larsson/);
  assert(h.nodes.get("jarvisChoices").children.some(choice=>choice.textContent.includes("Pretty Ugly")));
  press("jarvisClose");

  songs.push(sun,sunEdition);
  const beforeSunRetry=workers.flatMap(worker=>worker.messages).filter(message=>message.alternative).length;
  await sayByMic("Sonne von Rammstein.");
  assert.equal(played().length,4);
  const sunChoices=h.nodes.get("jarvisChoices").children.map(choice=>choice.textContent);
  assert(sunChoices.some(choice=>choice.includes("Mutter")&&choice.includes("4:32")));
  assert(sunChoices.some(choice=>choice.includes("Konzertmitschnitt")&&choice.includes("5:09")));
  assert(spoken.some(phrase=>phrase.includes("Sonne von Rammstein")&&phrase.includes("Album Mutter")));
  assert.equal(workers.flatMap(worker=>worker.messages).filter(message=>message.alternative).length,beforeSunRetry,"Clear same-title variants skip another decoding pass");
  press("jarvisClose");

  await sayByMic("Lauter.");
  const volume=sends("volume","PUT");
  assert.equal(volume.length,1);
  assert.equal(new URL(volume[0].url).searchParams.get("volume_percent"),"55");
  await sayByMic("Stopp.");
  assert.equal(sends("pause","PUT").length,1);
  await sayByMic("Mach mal das nächste Lied an.");
  assert.equal(sends("next","POST").length,1);
  await sayByMic("Mach das vorherige Lied an.");
  assert.equal(sends("previous","POST").length,1);

  const wake=h.nodes.get("jarvisWakeSetting");
  assert.equal(wake.checked,false);
  wake.checked=true;
  h.event(wake,"change");
  await h.flush();
  assert.equal(h.run("jarvis.wakeInput.ready"),true);
  const trainingStream=streams.at(-1);
  const beforeWake=workers.flatMap(worker=>worker.messages).filter(message=>message.type==="transcribe").length;
  press("settingsBtn");
  const tone=(offset,gain=.13,noise=0,sampleCount=55296)=>h.run(`{
    const input=jarvis.wakeInput;
    let seed=17;
    const clip=Float32Array.from({length:${sampleCount}},(_,i)=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const t=i-10240;
      const wave=t>=0&&t<18000?${gain}*Math.sin(2*Math.PI*t*(190+${offset}+t*.007)/48000):0;
      return wave+${noise}*(seed/2**31-1);
    });
    for(let i=0;i<clip.length;i+=1024)jarvisWakeBlock(input,clip.slice(i,i+1024));
  }`);
  for(const offset of [0,220,2])tone(offset);
  assert.equal(h.run("jarvis.profiles.length"),3);
  assert.match(h.nodes.get("jarvisWakeStatus").textContent,/noch einmal.*testen/);
  const stored=JSON.parse(h.store.get("spotdeck.jarvis.wakeProfiles"));
  assert(stored.every(({duration,values})=>duration<2&&values.length===336),"Enrollment retains compact features only");
  tone(0,0,.025,96256);
  assert.equal(h.run("jarvis.wakeInput.heard"),false,"Steady background noise does not keep the listener stuck in an utterance");
  tone(850);
  assert.equal(h.run("jarvis.mode"),"idle","An unrelated sound does not open the command microphone");
  assert.match(h.nodes.get("jarvisWakeStatus").textContent,/passte noch nicht/);
  assert.equal(h.nodes.get("settings").classList.contains("open"),true);
  tone(1,.009);
  await h.flush();
  assert.equal(trainingStream.microphone.stopped,true);
  assert.equal(workers.flatMap(worker=>worker.messages).filter(message=>message.type==="transcribe").length,beforeWake,"Wake detection uses no Whisper inference over background speech");
  assert.equal(h.run("jarvis.mode"),"recording");
  assert.equal(h.nodes.get("settings").classList.contains("open"),false,"A recognized wake word reveals the active voice panel even when settings were open");
  assert.equal(h.nodes.get("jarvisTranscript").textContent,"Jarvis");
  const wakingStream=streams.at(-1);
  h.document.visibilityState="hidden";
  h.event(h.document,"visibilitychange");
  assert.equal(h.run("jarvis.mode"),"idle");
  assert.equal(wake.checked,false);
  assert(wakingStream.microphone.stopped);
  assert(workers.at(-1).closed);
  h.document.visibilityState="visible";

  let resolveGrant;
  transientGrant=new Promise(resolve=>{resolveGrant=resolve});
  press("jarvisMic");
  press("jarvisClose");
  const lateStream=createStream();
  resolveGrant(lateStream);
  await h.flush();
  assert(lateStream.microphone.stopped,"Permissions resolving after cancellation release the stream");
  assert.equal(h.run("jarvis.mode"),"idle");
  transientGrant=null;
  const model=h.nodes.get("jarvisRecognition");
  assert.equal(model.value,"tiny");
  model.value="small";
  h.event(model,"change");
  assert.equal(h.store.get("spotdeck.jarvis.model"),"small");
  await sayByMic("Pretty Ugly von Zara Larsson.");
  assert(workers.at(-1).messages.some(message=>message.type==="load"&&message.model==="small"));
  assert(!workers.at(-1).messages.some(message=>message.alternative),"The optional larger model does a single pass");
  assert(audioNodes.length>=4);
  assert(h.requests.every(r=>!r.url.includes("whisper")&&!r.url.includes("huggingface")),"The app thread never sends spoken audio over fetch");

  let Worklet,posted=[];
  const source=fs.readFileSync(path.join(__dirname,"../voice/microphone.js"),"utf8");
  vm.runInNewContext(source,{registerProcessor(name,cls){assert.equal(name,"spotdeck-mic");Worklet=cls},
    AudioWorkletProcessor:class {constructor(){this.port={postMessage:data=>posted.push(data)}}}});
  const input=new Worklet();
  input.process([[new Float32Array(1300).fill(.25)]]);
  input.port.onmessage({data:"flush"});
  assert.equal(posted[0].length,1024);
  assert.equal(posted[1].length,276);
  assert.equal(posted[1][0],.25);
  assert.equal(posted[2],"flushed");
  console.log("PASS opt-in microphone, two-turn requests, transcripts and corrections, Spotify controls, local speech and trained wake cleanup.");
})().catch(error=>{console.error(error);process.exitCode=1});
