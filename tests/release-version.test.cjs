const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const repo=path.resolve(__dirname,'..'),release=JSON.parse(fs.readFileSync(path.join(repo,'release.json'),'utf8'));
const html=fs.readFileSync(path.join(repo,'index.html'),'utf8'),settings=html.slice(html.indexOf('<div class="settings"'),html.indexOf('<div class="toast"'));
assert(settings.indexOf('id="appVersion"')>settings.indexOf('id="logoutBtn"'),'Version appears below the last settings action');
assert(settings.includes('Version '+release.version),'The visible footer identifies this embedded release');
assert(!/fetch\([^)]*(?:commits|release\.json)/.test(html),'The version does not substitute a newer remote version for a cached document');
function command(root,...args){return cp.spawnSync(process.execPath,[path.join(root,'scripts/prepare-release.cjs'),...args],{cwd:root,encoding:'utf8'})}
const crowdBuild=cp.spawnSync(process.execPath,[path.join(repo,'scripts/crowd-design/build-bunker-cast.cjs'),'--check'],{cwd:repo,encoding:'utf8'});
assert.equal(crowdBuild.status,0,crowdBuild.stderr);
assert.equal(command(repo,'--check').status,0,'The repository release stamp and CSP hashes are current');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spotdeck-release-check-'));
try{
  fs.mkdirSync(path.join(dir,'scripts'));
  fs.mkdirSync(path.join(dir,'voice'));
  fs.mkdirSync(path.join(dir,'assets'));
  for(const file of ['assets/bunker-cast.js','index.html','mouth-preview.html','indexOLD.html','indexnoclock.html','release.json','scripts/prepare-release.cjs','voice/microphone.js','voice/whisper-worker.mjs','voice/natural-voice.mjs'])fs.copyFileSync(path.join(repo,file),path.join(dir,file));
  assert.equal(command(dir,'--check').status,0,'Fixture contains every release input');
  const crowd=path.join(dir,'assets/bunker-cast.js');
  fs.appendFileSync(crowd,'\n// changed crowd drawing\n');
  assert.notEqual(command(dir,'--check').status,0,'A changed crowd renderer cannot ship as a stale inline bundle');
  fs.copyFileSync(path.join(repo,'assets/bunker-cast.js'),crowd);
  const worker=path.join(dir,'voice/whisper-worker.mjs');
  fs.appendFileSync(worker,'\n// changed voice worker\n');
  assert.notEqual(command(dir,'--check').status,0,'An updated voice worker needs a new release');
  fs.copyFileSync(path.join(repo,'voice/whisper-worker.mjs'),worker);
  fs.appendFileSync(path.join(dir,'index.html'),'\n<!-- changed application document -->\n');
  assert.notEqual(command(dir,'--check').status,0,'Changed code cannot pass with a stale release');
  assert.notEqual(command(dir).status,0,'Ordinary regeneration cannot silently reuse the old release for changed code');
  const result=command(dir,'--bump','--date='+release.releasedAt);assert.equal(result.status,0,result.stderr);
  const next=JSON.parse(fs.readFileSync(path.join(dir,'release.json'),'utf8'));
  assert.equal(Number(next.version.split('.').at(-1)),Number(release.version.split('.').at(-1))+1,'Same-day releases increment their sequence');
  assert.notEqual(next.sourceId,release.sourceId);
  assert.equal(command(dir,'--check').status,0,'A prepared release passes without access to Git or the network');
  const preview=path.join(dir,'mouth-preview.html');fs.writeFileSync(preview,fs.readFileSync(preview,'utf8').replace(/'sha256-[A-Za-z0-9+/=]+'/g,"'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='"));
  assert.notEqual(command(dir,'--check').status,0,'A stale script hash cannot ship unnoticed');
  assert.equal(command(dir).status,0,'Hash-only preparation is idempotent and needs no new application version');
  assert.equal(command(dir,'--check').status,0);
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('PASS visible final settings version, embedded release identity, voice asset fingerprint, stale-source rejection, same-day sequence and CSP hash verification.');
