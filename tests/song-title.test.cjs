const assert = require('node:assert/strict');
const test = require('node:test');
const { harness, html } = require('./spotdeck.test.cjs');

const longTitle = 'Somewhere In My Memory (Home Alone Theme) - Extended Orchestral Version';
const fitProperty = '--song-title-fit';

function fixture(season='off') {
  const h = harness({width:844,height:390,preferences:{season,tempoLookup:false,surprises:false}});
  const title = h.nodes.get('title');
  const summary = h.nodes.get('trackSummary');
  const artist = h.nodes.get('artists');
  const notice = h.nodes.get('spotifySyncNotice');
  const progress = h.nodes.get('partyProgress');
  const context = h.document.createElement('div');
  const radio = h.document.createElement('div');
  const wall = h.nodes.get('bunkerLedWall');
  const metrics = {width:198,maxHeight:139,preferred:36,artistHeight:21,noticeHeight:0};
  radio.hidden = true;
  const wrap = (node,key) => node.style[key] ?? '';
  for (const node of [title,summary,wall]) {
    node.style.getPropertyValue = key=>wrap(node,key);
    node.style.removeProperty = key=>{const before=wrap(node,key);delete node.style[key];return before;};
  }
  const font = () => parseFloat(wrap(title,fitProperty)) || metrics.preferred;
  const textBox = () => {
    const words = title.textContent.trim().split(/\s+/);
    const letter = font()*.53;
    let rows = 1;
    let line = 0;
    let longest = 0;
    for (const word of words) {
      const length = word.length*letter;
      longest = Math.max(longest,length);
      if (line && line+letter+length>metrics.width) { rows++;line=0; }
      line += (line ? letter : 0)+length;
    }
    return {width:Math.ceil(Math.max(longest,metrics.width)),height:Math.ceil(rows*font()*1.07)};
  };
  const peers = new Map([
    [context,{height:()=>19,bottom:4}], [radio,{height:()=>0}],
    [artist,{height:()=>metrics.artistHeight,top:6}],
    [notice,{height:()=>metrics.noticeHeight,top:0}], [progress,{height:()=>0,bottom:0,position:'absolute'}],
  ]);
  const children = [context,radio,title,artist,notice,progress];
  summary.replaceChildren(...children);
  for (const [index, node] of children.entries()) {
    Object.assign(node,{parentElement:summary,parentNode:summary,nextElementSibling:children[index+1]??null});
  }
  const reserved = () => [...peers.values()].reduce((sum,peer)=>sum+peer.height()+(peer.top??0)+(peer.bottom??0),0);
  const naturalHeight = () => textBox().height+reserved();
  const rectangle = (width,height,top=0) => ({x:0,y:top,left:0,top,right:width,bottom:top+height,width,height});
  for (const [node, peer] of peers) {
    Object.defineProperty(node,'offsetHeight',{get:peer.height});
    node.getBoundingClientRect = () => rectangle(metrics.width,peer.height());
  }
  Object.defineProperties(title,{
    clientWidth:{get:()=>metrics.width},offsetWidth:{get:()=>metrics.width},scrollWidth:{get:()=>textBox().width},
    clientHeight:{get:()=>textBox().height},offsetHeight:{get:()=>textBox().height},scrollHeight:{get:()=>textBox().height},
  });
  Object.defineProperties(summary,{
    clientWidth:{get:()=>metrics.width},offsetWidth:{get:()=>metrics.width},scrollWidth:{get:()=>textBox().width},
    clientHeight:{get:()=>Math.min(metrics.maxHeight,naturalHeight())},offsetHeight:{get:()=>Math.min(metrics.maxHeight,naturalHeight())},scrollHeight:{get:naturalHeight},
  });
  title.getBoundingClientRect = () => rectangle(metrics.width,textBox().height,23);
  summary.getBoundingClientRect = () => rectangle(metrics.width,summary.clientHeight);
  wall.getBoundingClientRect = () => rectangle(metrics.width*2,metrics.maxHeight+28);
  Object.defineProperty(wall,'clientHeight',{get:()=>metrics.maxHeight+28});
  const styles = node => {
    const peer=peers.get(node);
    return {
      fontSize:`${node===title ? font() : 14}px`,lineHeight:`${node===title ? font()*1.07 : 16}px`,
      boxSizing:'border-box',position:peer?.position??'static',display:node.hidden?'none':'block',visibility:'visible',
      maxHeight:node===summary ? `${metrics.maxHeight}px` : 'none',
      marginTop:`${peer?.top??0}px`,marginBottom:`${peer?.bottom??0}px`,
      marginBlockStart:`${peer?.top??0}px`,marginBlockEnd:`${peer?.bottom??0}px`,
      paddingTop:'0px',paddingBottom:'0px',borderTopWidth:'0px',borderBottomWidth:'0px',
      getPropertyValue:key=>key==='--song-title-size' ? `${metrics.preferred}px` : wrap(node,key),
    };
  };
  h.window.getComputedStyle=h.context.getComputedStyle=styles;
  summary.querySelector=selector=>({'.context':context,'.vice-radio':radio,'#artists':artist,'#spotifySyncNotice':notice,'#partyProgress':progress}[selector]??null);
  h.document.querySelector=selector=>({'.meta':summary,'.context':context,'.vice-radio':radio}[selector]??null);
  let trackNumber=0;
  const play = name => {
    h.context.titleTestPlayback={item:{type:'track',id:`title-${++trackNumber}`,name,duration_ms:120000,artists:[{name:'Test Artist'}],album:{name:'Test Album',images:[]}},
      device:{id:'speaker'},progress_ms:3000,is_playing:true};
    h.run('renderPlayback(titleTestPlayback,{forceClock:true})');
    h.step(160,34);
  };
  const resize = (width,maxHeight) => {
    metrics.width=width;
    metrics.maxHeight=maxHeight;
    h.window.innerWidth=width*3;
    h.event(h.window,'resize');
    h.step(160,34);
  };
  return {h,title,summary,wall,metrics,notice,play,resize,font,naturalHeight};
}

test('Track metadata has no scrollbar or title clipping in any theme', () => {
  const css = html.match(/<style\b[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? '';
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const summary = rules.filter(([,selector])=>selector.trim()==='.meta');
  assert(summary.some(([,,body])=>/overflow\s*:\s*hidden/.test(body)));
  assert(summary.every(([,,body])=>!/overflow(?:-y|-x)?\s*:\s*(auto|scroll)/.test(body)));
  const title = rules.filter(([,selector])=>/#title\b/.test(selector));
  assert(title.some(([,,body])=>/font-size\s*:[^;]*--song-title-fit/.test(body)));
  assert(title.every(([,,body])=>!/(?:-webkit-)?line-clamp\s*:|text-overflow\s*:\s*ellipsis/.test(body)));
});

test('Track changes shrink long titles and roomier layout restores the preferred size', () => {
  const box=fixture();
  box.play('Ride');
  assert.equal(box.font(),box.metrics.preferred);
  box.play(longTitle);
  assert.equal(box.title.textContent,longTitle);
  assert(box.font()<box.metrics.preferred,'The playback update shrinks a long title');
  assert(box.summary.scrollHeight<=box.summary.clientHeight+1,'The full title and supporting lines fit the summary');
  assert(box.title.scrollWidth<=box.title.clientWidth+1);

  box.resize(680,190);
  assert.equal(box.font(),box.metrics.preferred,'Resize tries the normal responsive size again');
  box.resize(198,139);
  assert(box.font()<box.metrics.preferred);
  box.play('Sonne');
  assert.equal(box.font(),box.metrics.preferred,'The next shorter track does not inherit the shrink');
});

test('Bunker can fit a title around metadata while preserving the Smiley and LED wall layout', () => {
  const box = fixture('bunker');
  box.play(longTitle);
  const face = box.h.nodes.get('vibeFace');
  const panel = box.h.nodes.get('playerFacePanel');
  const snapshot = () => [face,panel,box.wall].map(node=>({style:{...node.style},dataset:{...node.dataset}}));
  const before = snapshot();
  const beforeSize = box.font();
  box.metrics.artistHeight += 15;
  box.notice.hidden = false;
  box.metrics.noticeHeight = 7;
  box.h.run('fitSongTitle()');
  assert(box.font()<beforeSize,'Extra supporting text reserves vertical space');
  assert(box.naturalHeight()<=box.metrics.maxHeight+1);
  assert.equal(box.title.textContent,longTitle);
  assert.deepEqual(snapshot(),before,'Only the title fit is altered');
});

test('Home lyrics share one fit across full current and outgoing rows, then restore their normal scale', () => {
  const css = html.match(/<style\b[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? '';
  const rowRule = css.match(/\.home-lyrics-lines\s*>\s*div\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(rowRule,/white-space\s*:\s*nowrap/);
  assert(!/text-overflow\s*:\s*ellipsis/.test(rowRule));
  assert.match(css,/\.home-lyric-current\s*\{[^}]*font-weight\s*:\s*750/);
  assert.match(css,/\.home-lyric-context\s*\{[^}]*font-size\s*:\s*\.78em/);
  const h=harness({preferences:{season:'off',homeLyrics:true,tempoLookup:false}});
  const node=id=>h.nodes.get(id);
  const box=node('homeLyrics'),current=node('homeLyricsLines'),outgoing=node('homeLyricsOutgoing');
  const present=['homeLyricPrev','homeLyricCurrent','homeLyricNext'].map(node);
  const moving=['homeLyricOldPrev','homeLyricOldCurrent','homeLyricOldNext','homeLyricIncoming'].map(node);
  current.replaceChildren(...present);
  outgoing.replaceChildren(...moving);
  box.replaceChildren(current,outgoing);
  outgoing.hidden=true;
  const property='--home-lyric-fit';
  const preferred=22;
  let width=166;
  box.style.getPropertyValue=key=>box.style[key]??'';
  box.style.removeProperty=key=>{delete box.style[key];};
  const font=()=>{
    const fit=box.style.getPropertyValue(property);
    const numeric=parseFloat(fit);
    return numeric>0 ? (fit.endsWith('px') ? numeric : preferred*numeric) : preferred;
  };
  const rowFont=row=>font()*(row===present[1]||row===moving[1]?1:.78);
  const widths=element=>Object.defineProperty(element,'clientWidth',{get:()=>width-16});
  for(const element of [box,current,outgoing,...present,...moving]) widths(element);
  for(const row of [...present,...moving]) {
    Object.defineProperty(row,'scrollWidth',{get:()=>Math.ceil(Math.max(row.clientWidth,row.textContent.length*rowFont(row)*.53))});
  }
  h.window.getComputedStyle=h.context.getComputedStyle=element=>({
    fontSize:`${[...present,...moving].includes(element)?rowFont(element):font()}px`,
    display:element.hidden?'none':'block',
    getPropertyValue:key=>key==='--line-size'?`${preferred}px`:box.style.getPropertyValue(key),
  });
  const fillRows=texts=>{
    h.context.titleTestLyricRows=texts.map((text,index)=>({time:1000+index*1000,text}));
    h.run('syncedLyrics=titleTestLyricRows;updateHomeLyrics(2200)');
    assert.deepEqual(present.map(row=>row.textContent),texts);
  };
  const assertFit=rows=>assert(rows.every(row=>row.scrollWidth<=row.clientWidth+1),'Every displayed lyric fits on its own line');

  const lines=['Wir warten heute Nacht gemeinsam vor dem letzten offenen Fenster','Und weiter','Bis der Morgen kommt'];
  fillRows(lines);
  const presentSize=font();
  assert(presentSize<preferred);
  assertFit(present);
  assert(rowFont(present[1])>rowFont(present[0]),'The active line keeps its larger font within the common fit');

  outgoing.hidden=false;
  moving[1].textContent='Eine noch viel längere vorherige Zeile gleitet für einen Augenblick zusammen mit den anderen durch das Fenster';
  h.run('fitHomeLyricLines()');
  assert(font()<presentSize,'The outgoing animation participates in the same bound');
  assertFit([...present,...moving]);
  outgoing.hidden=true;
  h.run('fitHomeLyricLines()');
  assert(Math.abs(font()-presentSize)<.1,'Hidden animation rows release space');

  width=1000;
  h.run('fitHomeLyricLines()');
  assert.equal(font(),preferred);
  assertFit(present);
  width=166;
  fillRows(['Vorher','Jetzt','Danach']);
  assert.equal(font(),preferred);
  assertFit(present);

  h.run('syncedLyrics=[{time:1000,text:"Diese lange einzelne Zeile bleibt beim Aufrücken vollständig sichtbar"}];updateHomeLyrics(500)');
  const upcomingOnly=font();
  assertFit(present);
  h.run('updateHomeLyrics(1500)');
  assert(font()<upcomingOnly,'The same text is refit when it becomes the emphasized current line');
  assertFit(present);
});
