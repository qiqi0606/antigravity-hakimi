'use strict';
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {builtinAsar,computeAsarHeaderSha256} = require('../payload/dist/asar-engine');
const {digest,treeDigest} = require('../windows/deploy');
const {runWindowsDoctor} = require('../windows/doctor');

function setup(t) {
  const homeDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'隐私 路径 '));
  t.after(() => fs.rmSync(homeDir,{force:true,recursive:true}));
  const env = {LOCALAPPDATA:path.join(homeDir,'local')};
  const root = path.join(env.LOCALAPPDATA,'HakimiDesktop');
  const run = extra => runWindowsDoctor({env,homeDir,skipCodesign:true,skipProcess:true,...extra});
  return {root,env,homeDir,run};
}

test('pre-installation diagnosis is read-only and does not assume hidden products exist', t => {
  const {homeDir,run} = setup(t);
  assert.equal(run().ok,false);
  const empty = run({allowMissing:true});
  assert.equal(empty.ok,true);
  assert.ok(empty.counts.warn>0);
  assert.equal(empty.checks.find(c=>c.id==='managed_install').level,'WARN');
  assert.deepEqual(fs.readdirSync(homeDir),[]);
  assert.equal(run({allowMissing:true,officialApp:homeDir}).ok,false);
});

test('diagnosis refuses to inspect an unmanaged target or ignore a corrupted state', t => {
  const {run,root,homeDir} = setup(t);
  fs.mkdirSync(root,{recursive:true});
  const state = path.join(root,'installation.json');
  for (const text of ['{','{}','{"marker":"hakimi-windows-x64-v1","active":"../bad"}']) {
    fs.writeFileSync(state,text);
    const report = run({allowMissing:true});
    assert.equal(report.ok,false);
    assert.equal(report.checks[0].id,'install_state');
    assert.equal(fs.readFileSync(state,'utf8'),text);
  }
  fs.writeFileSync(state,'{"marker":"hakimi-windows-x64-v1","active":null}');
  assert.equal(run({appPath:path.join(homeDir,randomUUID()),allowMissing:true}).ok,false);
});

test('diagnostics report actual module gaps separately from header and file integrity', t => {
  const {run,root,homeDir,env} = setup(t);
  const id = randomUUID();
  const dir = path.join(root,id);
  const marker = 'hakimi-windows-x64-v1';
  const binary = 'Antigravity.exe', archive = path.join('resources','app.asar');
  function app(folder,version,managed) {
    const src = path.join(homeDir,version);
    fs.mkdirSync(path.join(folder,'resources'),{recursive:true});
    fs.mkdirSync(path.join(src,'dist'),{recursive:true});
    fs.writeFileSync(path.join(src,'package.json'),JSON.stringify({version,main:'dist/main.js'}));
    fs.writeFileSync(path.join(src,'dist/main.js'),managed
      ? "require('./windows-profile').initialize();require('./hakimi-network').initializeNetwork();" : '');
    for (const file of ['utils.js','preload.js']) fs.writeFileSync(path.join(src,'dist',file),'');
    fs.writeFileSync(path.join(folder,binary),'fixture');
    builtinAsar.createPackageWithOptions(src,path.join(folder,archive));
  }
  app(dir,'2.39.9',true);
  // Build the comparison fixture only in a disposable, non-vendor folder.
  const officialApp=path.join(homeDir,'readonly-source');
  app(officialApp,'2.40.0',false);
  const hashes = Object.fromEntries([binary,archive].map(f=>[f,digest(path.join(dir,f))]));
  fs.writeFileSync(path.join(root,'installation.json'),JSON.stringify({marker,active:id}));
  const build={
    marker,id,version:'2.39.9',hashes,tree:treeDigest(dir),header:computeAsarHeaderSha256(path.join(dir,archive)),
    node:process.execPath,nodeHash:digest(process.execPath),
  };
  fs.writeFileSync(path.join(dir,'hakimi-build.json'),JSON.stringify(build));
  require('../payload/dist/windows-integrity').writeReceipt(root,build);
  const report = run({officialApp});
  const level = key => report.checks.find(c=>c.id===key)?.level;
  assert.equal(report.ok,false);
  assert.equal(report.officialApp,'2.40.0');
  assert.equal(report.hakimiApp,'2.39.9');
  for (const key of ['tree','header','version','worker','startup','official_clean_asar']) assert.equal(level(key),'OK',key);
  for (const key of ['meter','language','markdown','updater','tabs','power']) assert.equal(level(key),'FAIL',key);
  assert.equal(level('version_sync'),'WARN');
  assert.equal(level('vendor_signature'),'WARN');
  assert.equal(JSON.stringify(report).includes(path.basename(homeDir)),false);
  fs.appendFileSync(path.join(dir,binary),'tampered');
  assert.ok(run().checks.some(c=>c.id==='install_integrity' && c.level==='FAIL'));
});
