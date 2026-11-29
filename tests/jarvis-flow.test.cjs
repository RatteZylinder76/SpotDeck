const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {harness}=require("./spotdeck.test.cjs");

const trackId="SPOTDECKvoicecheck0001";
function track(name,artist,id=trackId,extra={}){
  return {type:"track",id,uri:"spotify:track:"+id,name,artists:[{name:artist}],duration_ms:193000,...extra};
}
const original=track("Stressed Out","Twenty One Pilots");
const cover=track("Stressed Out","Cover Artist","SPOTDECKvoicecheck0002");
const playbackData={item:original,device:{id:"living-room",name:"Wohnzimmer"},is_playing:true,progress_ms:7000};
const songs=[original];
let nextTranscript="Spiel Stressed Out von Twenty One Pilots.";
const streams=[],workers=[],recognizers=[],spoken=[],audioNodes=[];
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
      assert.equal(message.samples.length,4800,"The microphone clip is converted to 16 kHz");
      assert.equal(transfer[0],message.samples.buffer,"Only PCM is transferred into the local worker");
    }
    queueMicrotask(()=>this.onmessage({data:{id:message.id,type:message.type==="load"?"ready":"transcript",text:nextTranscript}}));
  }
  terminate(){this.closed=true}
}
class Recognition {
  static available(){return Promise.resolve("available")}
  set processLocally(value){this.local=value}
  start(){assert.equal(this.local,true);recognizers.push(this)}
  abort(){this.closed=true}
  hear(transcript){this.onresult?.({resultIndex:0,results:[Object.assign([{transcript}],{isFinal:true})]})}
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
    Object.assign(window,{AudioContext,AudioWorkletNode,Worker,SpeechRecognition:Recognition,SpeechSynthesisUtterance:Utterance,speechSynthesis});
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
const played=()=>h.requests.filter(x=>x.options.method==="PUT"&&new URL(x.url).pathname==="/v1/me/player/play");
const queued=()=>h.requests.filter(x=>x.options.method==="POST"&&new URL(x.url).pathname==="/v1/me/player/queue");
async function sayByMic(text){
  nextTranscript=text;
  press("jarvisMic");
  await h.flush();
  assert.equal(h.run("jarvis.mode"),"recording");
  h.run("jarvisHandleBlock(jarvis.capture,new Float32Array(14400).fill(.09))");
  press("jarvisCapture");
  await h.flush();
}
(async()=>{
  await h.flush();
  assert.equal(streams.length,0,"No microphone access before an explicit action");
  assert.equal(workers.length,0,"The Whisper model is not loaded on startup");
  assert.equal(h.nodes.get("jarvisMic").hidden,false);
  await sayByMic("Spiel Stressed Out von Twenty One Pilots.");
  assert.equal(played().length,1);
  assert.equal(new URL(played()[0].url).searchParams.get("device_id"),"living-room");
  assert.deepEqual(JSON.parse(played()[0].options.body),{uris:[original.uri]});
  assert(streams[0].microphone.stopped,"The microphone stops before playback");
  assert.match(spoken[0],/Spiele Stressed Out/);
  assert(![...h.store.values()].some(value=>value.includes("Spiel Stressed Out")),"Spoken transcripts are not saved");

  songs.push(cover);
  await sayByMic("Spiel Stressed Out.");
  assert.equal(played().length,1,"Ambiguous results are never played without confirmation");
  const choices=h.nodes.get("jarvisChoices").children;
  assert.equal(choices.length,2);
  h.event(choices[0],"click");
  await h.flush();
  assert.equal(played().length,2);
  await sayByMic("Pack Stressed Out von Twenty One Pilots in die Warteschlange.");
  assert.equal(queued().length,1);
  assert.equal(new URL(queued()[0].url).searchParams.get("uri"),original.uri);

  const wake=h.nodes.get("jarvisWakeSetting");
  assert.equal(wake.checked,false);
  wake.checked=true;
  h.event(wake,"change");
  await h.flush();
  const listener=recognizers.at(-1);
  assert.equal(listener.local,true);
  listener.hear("Hallo Jarvis spiel Stressed Out.");
  assert.equal(listener.closed,undefined);
  listener.hear("Jarvis.");
  await h.flush();
  assert.equal(listener.closed,true);
  assert.equal(h.run("jarvis.mode"),"recording");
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
  console.log("PASS opt-in microphone, local worker transport, Spotify play and queue, confirmation, local speech and wake cleanup.");
})().catch(error=>{console.error(error);process.exitCode=1});
