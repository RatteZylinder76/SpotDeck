const assert=require("node:assert/strict");
const {harness}=require("./spotdeck.test.cjs");

const h=harness({preferences:{tempoLookup:false}});
function parse(text){
  h.context.speech=text;
  return JSON.parse(h.run("JSON.stringify(JarvisCommands.parse(speech))"));
}

assert.deepEqual(parse("Jarvis, mach bitte das Lied Stressed Out von Twenty One Pilots an!"),
  {action:"play",title:"Stressed Out",artist:"Twenty One Pilots"});
assert.deepEqual(parse("Jarvis, spiel Love Is Gone Radio Edit von David Guetta."),
  {action:"play",title:"Love Is Gone Radio Edit",artist:"David Guetta"});
assert.deepEqual(parse("Jarvis, spiel Love Is Gone von David Guetta als Radio Edit."),
  {action:"play",title:"Love Is Gone Radio Edit",artist:"David Guetta"});
assert.deepEqual(parse("Spiel „Freunde von früher“ von Künstler Eins."),
  {action:"play",title:"Freunde von früher",artist:"Künstler Eins"});
assert.deepEqual(parse("Pack Never Gonna Give You Up von Rick Astley in die Warteschlange."),
  {action:"queue",title:"Never Gonna Give You Up",artist:"Rick Astley"});
assert.deepEqual(parse("Spiel als nächstes One More Time."),{action:"queue",title:"One More Time"});
assert.deepEqual(parse("Suche nach P!nk."),{action:"search",title:"P!nk"});
assert.deepEqual(parse("Jarvis, mach Pause."),{action:"pause"});
assert.deepEqual(parse("Jarvis, weiter."),{action:"resume"});
assert.deepEqual(parse("Spiel den nächsten Titel."),{action:"next"});
assert.deepEqual(parse("Überspring den Titel."),{action:"next"});
assert.deepEqual(parse("Wähle die zweite Version"),{action:"choose",choice:2});
assert.deepEqual(parse("Jarvis, doch nicht"),{action:"cancel"});
assert.equal(parse("Morgens spiele ich Jazz"),null);
assert.equal(parse("Jarvis"),null);
assert.equal(parse("Spiel "+"X".repeat(400)),null);

function track(index,name,artist,opts={}){
  const id=String(index).padStart(22,"x");
  return {type:"track",id,uri:"spotify:track:"+id,name,artists:[{name:artist}],duration_ms:200000,...opts};
}
function rank(title,artist,items){
  h.context.command={title,artist};
  h.context.items=items;
  return JSON.parse(h.run("JSON.stringify(JarvisCommands.chooseTrack(command,items))"));
}
const original=track(1,"Love Is Gone","David Guetta");
const duplicate=track(2,"Love Is Gone","David Guetta");
const radio=track(3,"Love Is Gone - Radio Edit","David Guetta",{duration_ms:188000});
const remix=track(4,"Love Is Gone (Alex D Remix)","David Guetta",{duration_ms:310000});
const cover=track(5,"Love Is Gone","Unrelated Cover Artist");
assert.equal(rank("Love Is Gone Radio Edit","David Guetta",[original,radio,remix]).match?.id,radio.id);
assert.equal(rank("Love Is Gone","David Guetta",[cover,radio,original,remix]).match?.id,original.id);
const ambiguous=rank("Love Is Gone",undefined,[original,duplicate,cover,radio]);
assert.equal(ambiguous.match,null);
assert.deepEqual(ambiguous.choices.map(value=>value.id).sort(),[original.id,cover.id,radio.id].sort());
assert.equal(rank("Love Is Gone Radio Edit","David Guetta",[original,remix]).match,null,"A missing requested version needs a choice");
assert.equal(rank("Love Is Gone","David Guetta",[remix]).match,null,"An unspecified song does not automatically use a remix");
assert.equal(rank("Love Is Gone","David Guetta",[
  {...original,external_ids:{isrc:"DE0012600001"}},
  {...duplicate,external_ids:{isrc:"DE0012600002"}}
]).choices.length,2,"Different recording IDs keep unlike recordings distinct");
assert.equal(rank("Love / Is Gone","David Guetta",[original]).match?.id,original.id);
assert.equal(rank("Stressed Out","21 Pilots",[track(7,"Stressed Out","Twenty One Pilots")]).match?.name,"Stressed Out");
assert.deepEqual(rank("Love Is Gone","David Guetta",[
  {...original,uri:"https://example.invalid"}, {...radio,is_playable:false}, {...remix,type:"episode"}, {...duplicate,restrictions:{reason:"market"}}
]),{match:null,choices:[]});

(async()=>{
  let rateLimited=false;
  const tested=harness({session:true,preferences:{tempoLookup:false},fetcher:async(url,options,response)=>{
    const parsed=new URL(url);
    if(parsed.pathname==="/v1/search"){
      if(rateLimited)return response({error:{status:429}},429);
      assert(options.headers.Authorization.startsWith("Bearer "));
      assert.equal(parsed.searchParams.get("type"),"track");
      assert.equal(parsed.searchParams.get("limit"),"10");
      assert.deepEqual([...parsed.searchParams.keys()],["q","type","limit"]);
      const q=parsed.searchParams.get("q");
      return response({tracks:{items:q.startsWith("track:")?[]:[radio,cover]}});
    }
    if(parsed.pathname.endsWith("devices"))return response({devices:[]});
    return response(null,204);
  }});
  await tested.flush();
  tested.context.request={title:"Love Is Gone Radio Edit",artist:"David Guetta"};
  const result=await tested.run("JarvisCommands.searchTracks(request,{signal:new AbortController().signal})");
  assert.equal(result.match?.id,radio.id);
  const searches=tested.requests.filter(request=>new URL(request.url).pathname==="/v1/search");
  assert.deepEqual(searches.map(request=>new URL(request.url).searchParams.get("q")),[
    "track:love is gone artist:david guetta","love is gone radio edit david guetta"
  ]);
  const cancelled=new AbortController();
  cancelled.abort();
  tested.context.cancelled=cancelled.signal;
  await assert.rejects(tested.run("JarvisCommands.searchTracks(request,{signal:cancelled})"),{name:"AbortError"});
  assert.equal(tested.requests.filter(request=>new URL(request.url).pathname==="/v1/search").length,2);
  rateLimited=true;
  await assert.rejects(tested.run("JarvisCommands.searchTracks(request)"),/zu viele Anfragen/);
  assert.equal(tested.requests.filter(request=>new URL(request.url).pathname==="/v1/search").length,3);
})().catch(error=>{console.error(error);process.exitCode=1});
