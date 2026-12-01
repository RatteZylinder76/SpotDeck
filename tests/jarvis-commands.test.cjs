const assert=require("node:assert/strict");
const {harness}=require("./spotdeck.test.cjs");

const h=harness({preferences:{tempoLookup:false}});
function parse(text,options){
  h.context.speech=text;
  h.context.options=options;
  return JSON.parse(h.run("JSON.stringify(JarvisCommands.parse(speech,options))"));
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

assert.deepEqual(parse("Mach mal das nächste Lied an."),{action:"next"});
assert.deepEqual(parse("Mach das nächste Lied."),{action:"next"});
assert.deepEqual(parse("Mach das vorherige Lied an."),{action:"previous"});
assert.deepEqual(parse("Spiele den letzten Song."),{action:"previous"});
assert.deepEqual(parse("Stopp!"),{action:"pause"});
assert.deepEqual(parse("Jarvis, stop."),{action:"pause"});
assert.deepEqual(parse("Abbrechen."),{action:"cancel"});
assert.deepEqual(parse("Mach mal etwas lauter."),{action:"volume",delta:10});
assert.deepEqual(parse("Leiser bitte."),{action:"volume",delta:-10});
assert.deepEqual(parse("Lautstärke auf 40 Prozent."),{action:"volume",value:40});
assert.deepEqual(parse("Stell mal die Lautstärke auf fünfunddreißig Prozent."),{action:"volume",value:35});
assert.equal(parse("Lautstärke auf -40 Prozent.",{allowSongRequest:true}),null);
assert.equal(parse("Lautstärke auf 1,5 Prozent.",{allowSongRequest:true}),null);
assert.equal(parse("Lautstärke auf 101 Prozent.",{allowSongRequest:true}),null);
assert.deepEqual(parse("Pack mal in die Warteschlange: One More Time von Daft Punk."),
  {action:"queue",title:"One More Time",artist:"Daft Punk"});
assert.deepEqual(parse("Pack mal in die Warteschlange."),{action:"clarify",intent:"queue"});
assert.deepEqual(parse("Mach Pretty Ugly von Zara Larsson an."),
  {action:"play",title:"Pretty Ugly",artist:"Zara Larsson"});

const songRequest={allowSongRequest:true};
assert.equal(parse("Pretty Ugly von Zara Larsson"),null,"A bare title needs an active song request");
assert.deepEqual(parse("Ähm, Pretty Ugly von Zara Larsson.",songRequest),
  {action:"play",title:"Pretty Ugly",artist:"Zara Larsson"});
assert.deepEqual(parse("Spiel–Pretty Ugly from Zara Larsson."),
  {action:"play",title:"Pretty Ugly",artist:"Zara Larsson"});
assert.deepEqual(parse("Pretty Ugly von Sara Larson.",{...songRequest,songRequestAction:"queue"}),
  {action:"queue",title:"Pretty Ugly",artist:"Sara Larson"});
assert.deepEqual(parse("One More Time.",songRequest),{action:"play",title:"One More Time"});
assert.deepEqual(parse("Spiel—",songRequest),{action:"clarify",intent:"play"});
assert.deepEqual(parse("Spiel und dann.",songRequest),{action:"clarify",intent:"play"});
assert.deepEqual(parse("Spiel mir das Lied von Zara Larsson.",songRequest),{action:"clarify",intent:"play"});
assert.deepEqual(parse("Such nach.",songRequest),{action:"clarify",intent:"search"});
assert.deepEqual(parse("Pack…",songRequest),{action:"clarify",intent:"queue"});
assert.equal(parse("Ja, okay. Ähm.",songRequest),null);
assert.equal(parse("Kannst du mich hören?",songRequest),null);
assert.deepEqual(parse("Doch nicht.",songRequest),{action:"cancel"});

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
const pretty=track(6,"Pretty Ugly","Zara Larsson",{duration_ms:158000});
const girlsTrip=track(8,"Pretty Ugly - Girls Trip","Zara Larsson",{duration_ms:148000,
  artists:[{name:"Zara Larsson"},{name:"JT"},{name:"Margo XS"}]});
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
const heardNumber=rank("Stresset Out","20 ohne Pilots",[track(7,"Stressed Out","Twenty One Pilots")]);
assert.equal(heardNumber.match,null,"A spoken number homophone is never enough for autoplay");
assert.equal(heardNumber.choices[0]?.name,"Stressed Out");
assert.equal(rank("Pretty Ugly","Zara Larsson",[girlsTrip,pretty]).match?.id,pretty.id);
assert.equal(rank("Pretty Ugly","Zara Larsson",[girlsTrip]).match,null);
assert.equal(rank("Pretty Ugly Girls Trip","Zara Larsson",[pretty,girlsTrip]).match?.id,girlsTrip.id);
assert.equal(rank("Pretty Ugly","Sara Larson",[pretty]).match,null,"An uncertain artist becomes a choice");
const heardArtist=rank("Pretty Ugly","Server Larsen",[girlsTrip,pretty]);
assert.equal(heardArtist.match,null,"A phonetic artist match still requires confirmation");
assert.equal(heardArtist.choices[0]?.id,pretty.id,"A mismatched title variant cannot overtake the original");
const heardTitle=rank("Prititug lief","Zara Larsson",[girlsTrip,pretty]);
assert.equal(heardTitle.match,null);
assert.equal(heardTitle.choices[0]?.id,pretty.id,"Recognizable sounds can recover a misspelled title");
assert.deepEqual(rank("Pretty Ugly","Mika Larson",[pretty]),{match:null,choices:[]},"A similar surname alone does not recover a different artist");
assert.deepEqual(rank("du hast einen Peer derhaben",undefined,[track(10,"Stressed Out","Twenty One Pilots")]),
  {match:null,choices:[]},"Badly garbled speech cannot invent a likely track");

const sonne=track(11,"Sonne","Rammstein",{album:{name:"Mutter"},duration_ms:272000,external_ids:{isrc:"DEUM70100011"}});
const sonneCompilation=track(12,"Sonne","Rammstein",{album:{name:"Made in Germany"},duration_ms:272300,external_ids:{isrc:"DEUM70100011"}});
const sonneRelink=track(13,"Sonne","Rammstein",{album:{name:"Mutter"},duration_ms:271800,linked_from:{id:sonne.id}});
const sonneOther=track(14,"Sonne","Rammstein",{album:{name:"Andere Aufnahme"},duration_ms:273200,external_ids:{isrc:"DEUM70100021"}});
assert.equal(rank("Sonne","Rammstein",[sonne,sonneCompilation,sonneRelink]).match?.id,sonne.id,"Duplicate releases and relinked tracks do not trigger another choice");
const sonneChoices=rank("Sonne","Rammstein",[sonne,sonneCompilation,sonneOther]);
assert.equal(sonneChoices.match,null,"Separate recordings remain choices despite identical titles");
assert.deepEqual(sonneChoices.choices.map(({album,durationMs})=>[album,durationMs]),[["Mutter",272000],["Andere Aufnahme",273200]]);
assert.equal(rank("Sonne","Rammstein",[{...sonne,external_ids:{}},sonneCompilation,sonneOther]).choices.length,2,
  "An unlabelled duplicate does not mask a competing ISRC");
assert.deepEqual(rank("Love Is Gone","David Guetta",[
  {...original,uri:"https://example.invalid"}, {...radio,is_playable:false}, {...remix,type:"episode"}, {...duplicate,restrictions:{reason:"market"}}
]),{match:null,choices:[]});

(async()=>{
  let rateLimited=false;
  let findPrettyUgly=false;
  let findByArtist=false;
  const tested=harness({session:true,preferences:{tempoLookup:false},fetcher:async(url,options,response)=>{
    const parsed=new URL(url);
    if(parsed.pathname==="/v1/search"){
      if(rateLimited)return response({error:{status:429}},429);
      assert(options.headers.Authorization.startsWith("Bearer "));
      assert.equal(parsed.searchParams.get("type"),"track");
      assert.equal(parsed.searchParams.get("limit"),"10");
      assert.deepEqual([...parsed.searchParams.keys()],["q","type","limit"]);
      const q=parsed.searchParams.get("q");
      if(findByArtist)return response({tracks:{items:q==="artist:zara larsson"?[girlsTrip,pretty]:[]}});
      if(findPrettyUgly)return response({tracks:{items:q==="track:pretty ugly"?[girlsTrip,pretty]:[]}});
      return response({tracks:{items:q.startsWith("track:")?[]:[radio,cover]}});
    }
    if(parsed.pathname.endsWith("devices"))return response({devices:[]});
    return response(null,204);
  }});
  tested.context.Response=Response;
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
  findPrettyUgly=true;
  tested.context.request=parse("Ähm, Pretty Ugly von Sara Larson.",songRequest);
  const uncertain=await tested.run("JarvisCommands.searchTracks(request)");
  assert.equal(uncertain.match,null);
  assert.equal(uncertain.choices[0].id,pretty.id,"Title-only fallback recovers a transcribed artist typo without playing automatically");
  assert.deepEqual(tested.requests.filter(request=>new URL(request.url).pathname==="/v1/search").slice(2)
    .map(request=>new URL(request.url).searchParams.get("q")),
    ["track:pretty ugly artist:sara larson","track:pretty ugly"]);

  function queries(){
    return tested.requests.filter(request=>new URL(request.url).pathname==="/v1/search")
      .map(request=>new URL(request.url).searchParams.get("q"));
  }
  findByArtist=true;
  tested.context.request=parse("Prititug lief von Zara Larsson.",songRequest);
  const beforeArtist=queries().length;
  const recovered=await tested.run("JarvisCommands.searchTracks(request)");
  assert.equal(recovered.match,null);
  assert.equal(recovered.choices[0]?.id,pretty.id,"Artist-only search rescues a phonetically plausible title as a choice");
  assert.deepEqual(queries().slice(beforeArtist),["track:prititug lief artist:zara larsson","track:prititug lief","artist:zara larsson"]);

  findByArtist=false;
  tested.context.request=parse("Spiel Prie Dugliva von Server Larsen.");
  let retries=0;
  tested.context.retry=async()=>{
    retries++;
    return [parse("Pretty Ugly from Sarah Larsen.",songRequest)];
  };
  const beforeRetry=queries().length;
  const alternative=await tested.run("JarvisCommands.searchTracks(request,{getAlternatives:retry})");
  assert.equal(retries,1);
  assert.equal(alternative.match,null,"The alternate transcription cannot start playback on its own");
  assert.equal(alternative.choices[0]?.id,pretty.id);
  assert.deepEqual(queries().slice(beforeRetry),["track:prie dugliva artist:server larsen","track:prie dugliva","track:pretty ugly"]);

  tested.context.request=parse("Pretty Ugly.",songRequest);
  const callsBeforeExact=queries().length;
  const confident=await tested.run("JarvisCommands.searchTracks(request,{getAlternatives:retry})");
  assert.equal(confident.match?.id,pretty.id);
  assert.equal(retries,1,"A reliable first result skips alternate inference");
  assert.equal(queries().length-callsBeforeExact,1);

  const abortDuringRetry=new AbortController();
  tested.context.aborting=abortDuringRetry.signal;
  tested.context.request=parse("Spiel Prie Dugliva von Server Larsen.");
  tested.context.retry=async()=>{abortDuringRetry.abort();return [parse("Pretty Ugly.",songRequest)]};
  const beforeAbort=queries().length;
  await assert.rejects(tested.run("JarvisCommands.searchTracks(request,{signal:aborting,getAlternatives:retry})"),{name:"AbortError"});
  assert.equal(queries().length-beforeAbort,2,"An aborted local retry cannot trigger another catalog request");

  findPrettyUgly=false;
  tested.context.recent=pretty;
  tested.run("rememberTrackMetadata(recent)");
  const known=await tested.run("JarvisCommands.searchTracks({title:'Pretty Ugly',artist:'Server Larsen'})");
  assert.equal(known.match,null);
  assert.equal(known.choices[0]?.id,pretty.id,"A relevant cached track is offered without autoplay");

  rateLimited=true;
  const beforeLimit=queries().length;
  await assert.rejects(tested.run("JarvisCommands.searchTracks(request)"),{message:/zu viele Anfragen/,status:429});
  assert.equal(queries().length,beforeLimit+1);
  rateLimited=false;
  await assert.rejects(tested.run("JarvisCommands.searchTracks(request)"),{message:/zu viele Anfragen/,status:429});
  assert.equal(queries().length,beforeLimit+1,"Jarvis respects the cooldown before retrying Spotify");
})().catch(error=>{console.error(error);process.exitCode=1});
