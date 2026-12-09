const assert = require('node:assert/strict');
const test = require('node:test');
const { harness } = require('./spotdeck.test.cjs');

const deviceId = 'living-room';
const cover = 'https://i.scdn.co/image/search-cover';

function track(character, name) {
  const id = character.repeat(22);
  return {
    id, uri: `spotify:track:${id}`, type: 'track', name, duration_ms: 195000, is_playable: true,
    artists: [{name:'David Guetta'}, {name:'Chris Willis'}],
    album: {name:'Pop Life', images:[{url:cover, width:64, height:64}]},
    external_urls: {spotify:`https://open.spotify.com/track/${id}`},
  };
}

function fixture(search, {session = true} = {}) {
  const playing = {
    is_playing: true, progress_ms: 800, device: {id:deviceId, name:'Wohnzimmer'},
    item: track('R', 'Jetzt läuft'),
  };
  const h = harness({session, preferences:{season:'off', tempoLookup:false}, fetcher:(raw, options, response) => {
    const url = new URL(raw, 'https://spotdeck.test');
    if (url.pathname === '/v1/search') return search(url, options, response);
    if (url.pathname === '/v1/me/player' && (!options.method || options.method === 'GET')) return response(playing);
    if (url.pathname === '/v1/me/playlists' || url.pathname === '/v1/me/tracks') return response({items:[], total:0});
    if (url.pathname === '/v1/me/library/contains') return response([false]);
    return response(null, 204);
  }});
  Object.assign(h.context, {Headers, Response});
  const node = id => h.nodes.get(id);
  const click = target => h.event(typeof target === 'string' ? node(target) : target, 'click');
  const query = node('librarySearchQuery');
  const results = node('librarySearchResults');
  const status = node('librarySearchStatus');
  const type = value => {
    query.value = value;
    h.event(query, 'input');
  };
  const submit = value => {
    if (value !== undefined) type(value);
    const event = h.event(node('librarySearch'), 'submit');
    assert(event.defaultPrevented, 'The form searches in place');
  };
  const requests = pathname => h.requests.filter(request => new URL(request.url, 'https://spotdeck.test').pathname === `/v1${pathname}`);
  const open = async () => { click('libraryBtn'); await h.flush(); };
  return {h, node, click, type, submit, results, query, status, requests, open};
}

const descendants = element => element.children.flatMap(child => [child, ...descendants(child)]);
const resultTexts = target => descendants(target).map(element => element.textContent).filter(Boolean).join(' | ');
const hasClass = (node, name) => node.classList.contains(name) || String(node.className ?? '').split(/\s+/).includes(name);
const resultButton = (target, name, label) => descendants(target).find(node => hasClass(node, name) ||
  (node.handlers.click?.length && label.test(node.getAttribute('aria-label') ?? node.textContent)));

test('Submit searches tracks in Spotify and each real result can play or queue on the current device', async () => {
  const found = track('A', 'Love <em>Is</em> Gone');
  const {h, open, type, submit, requests, results, node, click} = fixture((_url, _options, response) =>
    response({tracks:{items:[found], total:1, offset:0, limit:10, next:null}}));
  await open();
  assert.equal(requests('/search').length, 0, 'Opening the library does not search the catalog');
  submit('   ');
  await h.flush();
  assert.equal(requests('/search').length, 0, 'A whitespace-only query does not search the catalog');
  const typed = 'Love Is Gone & David Guetta / Édition';
  type(` ${typed} `);
  h.step(1200, 100);
  await h.flush();
  assert.equal(requests('/search').length, 0, 'Typing does not contact Spotify');

  submit();
  await h.flush();
  const [request] = requests('/search');
  assert.equal(requests('/search').length, 1);
  const url = new URL(request.url);
  assert.equal(url.hostname, 'api.spotify.com');
  assert.equal(url.searchParams.get('q'), typed);
  assert.equal(url.searchParams.get('type'), 'track');
  assert.equal(url.searchParams.get('limit'), '10');
  assert.equal(request.options.method ?? 'GET', 'GET');
  assert.equal(request.options.headers.Authorization, 'Bearer TEST_ONLY');
  const text = resultTexts(results);
  assert(text.includes(found.name), 'Spotify names are inserted as literal text');
  for (const value of ['David Guetta', 'Chris Willis', 'Pop Life', '3:15']) assert(text.includes(value));
  assert(descendants(results).some(element => element.src === cover || element.getAttribute('src') === cover));
  assert([results, ...descendants(results)].every(element => !element.innerHTML.includes(found.name)), 'Metadata never enters an HTML string');
  assert.equal(node('moreLibrarySearch').hidden, true);
  assert.equal(requests('/me/player/play').length, 0);
  assert.equal(requests('/me/player/queue').length, 0);

  const queue = resultButton(results, 'library-search-queue', /warteschlange|einreihen/i);
  const play = resultButton(results, 'library-search-play', /abspielen|wiedergabe starten/i);
  assert(queue && play && queue !== play);
  click(queue);
  await h.flush();
  const [queued] = requests('/me/player/queue');
  assert(queued, 'Queue action sends the track to Spotify');
  assert.equal(queued.options.method, 'POST');
  assert.equal(new URL(queued.url).searchParams.get('device_id'), deviceId);
  assert.equal(new URL(queued.url).searchParams.get('uri'), found.uri);
  assert(node('library').classList.contains('open'), 'Queueing leaves results available');

  h.run('renderPlayback({...playback,device:{id:"headphones",name:"Kopfhörer"}})');
  click(play);
  await h.flush();
  const [played] = requests('/me/player/play');
  assert(played, 'Play action sends the track to Spotify');
  assert.equal(played.options.method, 'PUT');
  assert.equal(new URL(played.url).searchParams.get('device_id'), 'headphones', 'Play uses the device selected after the search');
  assert.deepEqual(JSON.parse(played.options.body), {uris:[found.uri]});
});

test('More results uses a bounded offset for the same query and clear resets the view', async () => {
  const firstPage = Array.from({length:10}, (_,i) => track(String.fromCharCode(65+i), `Treffer ${i+1}`));
  const last = track('K', 'Letzter Treffer');
  const {h, open, submit, click, requests, query, results, node} = fixture((url,_options,response) => {
    const following = url.searchParams.get('offset') === '10';
    const next = new URL(url);
    next.searchParams.set('offset','10');
    return response({tracks:{items:following?[last]:firstPage, total:11, offset:following?10:0, limit:10, next:following?null:next.href}});
  });
  await open();
  submit('David Guetta');
  await h.flush();
  assert.equal(node('moreLibrarySearch').hidden, false);
  click('moreLibrarySearch');
  await h.flush();
  assert.equal(requests('/search').length, 2);
  const next = new URL(requests('/search').at(-1).url);
  assert.equal(next.searchParams.get('q'), 'David Guetta');
  assert.equal(next.searchParams.get('offset'), '10');
  assert.equal(next.searchParams.get('limit'), '10');
  assert(resultTexts(results).includes(firstPage[0].name));
  assert(resultTexts(results).includes(last.name));
  assert.equal(node('moreLibrarySearch').hidden,true);
  click('clearLibrarySearch');
  await h.flush();
  assert.equal(query.value,'');
  assert.equal(results.children.length,0);
  assert.equal(requests('/search').length,2);
});

test('A later submit replaces an in-flight search even when its fetch resolves late', async () => {
  const pending = new Map();
  const {h, open, submit, results, status, requests} = fixture((url, options, response) => new Promise(resolve => {
    pending.set(url.searchParams.get('q'), {signal:options.signal, reply:found=>resolve(response({tracks:{items:[found],total:1,next:null}}))});
  }));
  await open();
  submit('Frühere Suche');
  await h.flush();
  assert(pending.has('Frühere Suche'));
  submit('Aktuelle Suche');
  await h.flush();
  assert.equal(requests('/search').length,2);
  assert.equal(pending.get('Frühere Suche').signal.aborted,true);
  pending.get('Aktuelle Suche').reply(track('B','Aktueller Treffer'));
  await h.flush();
  const after = status.textContent;
  assert.match(resultTexts(results), /Aktueller Treffer/);
  pending.get('Frühere Suche').reply(track('C','Überholter Treffer'));
  await h.flush();
  assert.match(resultTexts(results), /Aktueller Treffer/);
  assert(!resultTexts(results).includes('Überholter Treffer'));
  assert.equal(status.textContent,after);
});

test('Closing the library and disconnecting Spotify both discard pending search results', async () => {
  for (const control of ['closeLibrary','logoutBtn']) {
    let reply;
    const {h, open, submit, click, requests, query, results} = fixture((_url,_options,response) => new Promise(resolve => {
      reply = () => resolve(response({tracks:{items:[track('U','Verspätet')],total:1,next:null}}));
    }));
    await open();
    submit('Langsame Suche');
    await h.flush();
    const [request] = requests('/search');
    click(control);
    assert.equal(request.options.signal.aborted,true);
    reply();
    await h.flush();
    assert.equal(query.value,'');
    assert.equal(results.children.length,0);
  }
});

test('Empty results and Spotify Retry-After preserve the shared request policy', async () => {
  let limited = false;
  const {h, open, submit, requests, results, status} = fixture((_url,_options,response) => limited ?
    {...response(null,429),headers:new Headers({'Retry-After':'120'})} : response({tracks:{items:[],total:0,next:null}}));
  await open();
  submit('Ohne Treffer');
  await h.flush();
  assert.equal(results.children.length,0);
  assert.match(status.textContent,/kein|0 treffer/i);

  limited = true;
  submit('Gedrosselt');
  await h.flush();
  const deadline = Number(h.store.get('spotdeck.spotifyRetryUntil'));
  assert(deadline > Date.now(),'Search participates in the shared Spotify Retry-After clock');
  submit('Weitere Suche');
  await h.flush();
  assert.equal(requests('/search').length,2,'A second search observes the shared cooldown');
  assert.match(status.textContent,/wart|begrenz|429|limit/i);
});
