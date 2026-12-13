'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {guard, separate, versionPath} = require('../windows/deploy');
test('reject traversal and overlapping installation directories', () => {
  assert.throws(() => versionPath('root','../target'));
  assert.throws(() => separate('app','app/child'));
  assert.throws(() => separate('app/child','app'));
  assert.throws(() => separate('app','app'));
  separate('app','app2');
});
test('Windows official guards handle case and directory boundaries', {skip:process.platform !== 'win32'}, () => {
  for (const p of [
    'C:\\Programs\\ANTIGRAVITY\\resources\\app.asar','C:\\Apps\\Google Antigravity\\resources',
    '/Applications/Antigravity.app','/Applications/Antigravity.app.orig',
    'C:\\中文 空格\\ANTIGRAVITY.APP.ORIG\\Contents','C:\\Apps\\Antigravity. \\resources',
  ]) {
    assert.throws(() => guard(p), /official/i);
    assert.ok(require('../payload/dist/hakimi-upgrade-helper').isOfficialAntigravityBundle(p));
    assert.ok(require('../payload/dist/meter-account-cold-helper').isOfficialAntigravityBundle(p));
  }
});
test('ICO directory points to the single 256px PNG frame', () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10]);
  const ico = require('../payload/dist/windows-icon').toIco(png);
  assert.equal(ico.readUInt16LE(2),1);
  assert.equal(ico.readUInt16LE(4),1);
  assert.equal(ico.readUInt16LE(6),0);
  assert.equal(ico.readUInt32LE(14),png.length);
  assert.deepEqual(ico.subarray(ico.readUInt32LE(18)),png);
});
test('managed copy retains the vendor filename, rejects changed trees and preserves unknown files', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const {digest,verify,treeDigest,removeBuild} = require('../windows/deploy');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'中文 安装 '));
  const id = require('node:crypto').randomUUID();
  const dir = versionPath(root,id);
  try {
    fs.mkdirSync(path.join(dir,'resources'),{recursive:true});
    const hashes = {};
    for (const name of ['Antigravity.exe',path.join('resources','app.asar')]) {
      const file = path.join(dir,name);
      fs.writeFileSync(file,'fixture');
      hashes[name] = digest(file);
    }
    const data = {marker:'hakimi-windows-x64-v1',id,hashes,tree:treeDigest(dir)};
    fs.writeFileSync(path.join(dir,'hakimi-build.json'), JSON.stringify(data));
    const {writeReceipt,buildIdentity,receiptPath}=require('../payload/dist/windows-integrity');
    assert.throws(()=>verify(root,id));
    writeReceipt(root,data);
    assert.throws(()=>writeReceipt(root,data),/conflict/);
    assert.equal(verify(root,id,buildIdentity(data)).id,id);
    assert.throws(()=>verify(root,id,'0'.repeat(64)),/identity/);
    const manifest=path.join(dir,'hakimi-build.json');
    const asar=path.join(dir,'resources','app.asar');
    fs.writeFileSync(asar,'replacement');
    const replacement={...data,hashes:{...hashes,[path.join('resources','app.asar')]:digest(asar)},tree:treeDigest(dir)};
    fs.writeFileSync(manifest,JSON.stringify(replacement));
    assert.throws(()=>verify(root,id),/identity/);
    fs.writeFileSync(asar,'fixture');
    fs.writeFileSync(manifest,JSON.stringify(data));
    const state=require('../payload/dist/windows-state');
    const old={marker:state.marker,active:null,previous:id};
    const queued=path.join(root,'staged.json');
    state.atomic(path.join(root,'installation.json'),old);
    state.atomic(queued,{base:null,id});
    const idle=()=>({count:0});
    assert.throws(()=>removeBuild(root,id,{active:id}));
    assert.throws(()=>removeBuild(root,id,old,{observe:()=>({count:1})}),/in use/);
    assert.equal(state.readState(root).previous,id);
    assert.equal(state.readJson(queued).id,id);
    const extra = path.join(dir,'personal.txt');
    fs.writeFileSync(extra,'keep me');
    assert.throws(()=>removeBuild(root,id,old,{observe:idle}),/Modified/);
    assert.equal(fs.readFileSync(extra,'utf8'),'keep me');
    fs.unlinkSync(extra);
    const removal=require('../windows/removal');
    const intact=()=>{
      assert.equal(verify(root,id).id,id);
      assert.deepEqual(state.readState(root),old);
      assert.deepEqual(state.readJson(queued),{base:null,id});
      assert.deepEqual(removal.entries(root),[]);
    };
    for (const busy of [2,3]) {
      let calls=0;
      assert.throws(()=>removeBuild(root,id,old,{observe:()=>({count:Number(++calls===busy)})}),/in use/);
      intact();
    }
    assert.throws(()=>removeBuild(root,id,old,{observe:idle,rename:()=>{throw Error('file occupied');}}),/occupied/);
    intact();
    assert.throws(()=>removeBuild(root,id,old,{observe:idle,remove:()=>{
      assert.equal(fs.existsSync(queued),false);
      assert.equal(state.readState(root).previous,null);
      throw Error('locked');
    }}),/locked/);
    intact();
    removeBuild(root,id,state.readState(root),{observe:idle});
    assert.deepEqual(removal.entries(root),[]);
    assert.equal(state.readState(root).previous,null);
    assert.equal(fs.existsSync(queued),false);
    assert.equal(fs.existsSync(dir),false);
    assert.equal(fs.existsSync(receiptPath(root,id)),false);
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});

test('Windows detects an independently running nested backend without counting another installation',
  {skip:process.platform!=='win32'},async t=>{
    const fs=require('node:fs');
    const path=require('node:path');
    const {once}=require('node:events');
    const {spawn}=require('node:child_process');
    const {observe,imageNames}=require('../windows/observe');
    const parent=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'后台 占用 '));
    t.after(()=>fs.rmSync(parent,{recursive:true,force:true,maxRetries:8,retryDelay:150}));
    const name='hk-worker-'+require('node:crypto').randomUUID().slice(0,8);
    const dirs=['version','version-extra'].map(n=>path.join(parent,n));
    const file=dir=>path.join(dir,'resources','bin',name+'.exe');
    for (const dir of dirs) {
      fs.mkdirSync(path.dirname(file(dir)),{recursive:true});
      fs.copyFileSync(process.execPath,file(dir));
      assert.deepEqual(imageNames(dir),['antigravity',name]);
    }
    // The fixture only holds an executable open and exits on IPC disconnect.
    const child=spawn(file(dirs[1]),['-e',
      "const stop=setTimeout(()=>process.exit(2),45000); process.on('disconnect',()=>clearTimeout(stop)); process.send('ready');"],
      {windowsHide:true,shell:false,stdio:['ignore','ignore','ignore','ipc']});
    // A locally disconnected IPC channel can finish after process exit on Windows.
    // Observe process lifetime independently of the channel's close event.
    const closed=once(child,'exit');
    try {
      const ready=await Promise.race([once(child,'message'),closed]);
      assert.equal(ready[0],'ready');
      assert.deepEqual(observe(dirs[0]),{count:0,responding:false});
      assert.deepEqual(observe(dirs[1]),{count:1,responding:false});
      // The first version is idle, but the failed candidate is still using
      // the shared profile. Neither setup nor post-install launch may start.
      const {backend}=require('../windows/setup');
      const {startIfIdle}=require('../windows/observe');
      assert.equal(backend(parent).idle(),false);
      assert.throws(()=>startIfIdle(parent,()=>assert.fail('launched')),/正常退出/);
    } finally {
      if (child.connected) child.disconnect();
      const [code]=await closed;
      assert.equal(code,0);
    }
    assert.equal(observe(dirs[1]).count,0);
    assert.equal(require('../windows/observe').startIfIdle(parent,()=>true),true);
  });

test('Windows package guard follows a junction to an official-shaped mock directory even for new descendants',
  {skip:process.platform!=='win32'},t=>{
    const path=require('node:path'),fs=require('node:fs');
    const engine=require('../payload/dist/asar-engine');
    const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'受保护 路径 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    for (const [index,name] of ['Antigravity','Google Antigravity','Antigravity.app.orig'].entries()) {
      const source=path.join(root,name),alias=path.join(root,'alias-'+index);
      fs.mkdirSync(path.join(source,'resources'),{recursive:true});
      fs.symlinkSync(source,alias,'junction');
      assert.equal(engine.matchesOfficialBundlePath(alias),false);
      for (const file of [alias,path.join(alias,'resources'),path.join(alias,'resources','new','app.asar')]) {
        assert.equal(engine.isOfficialAntigravityPath(file),true);
        assert.throws(()=>engine.assertNotOfficialAntigravityApp(file,'write'),/official/);
        assert.throws(()=>guard(file),/Linked/);
      }
      assert.deepEqual(fs.readdirSync(path.join(source,'resources')),[]);
    }
  });

test('Windows CLI signing resolver reports non-Darwin mode without creating or selecting a certificate',
  {skip:process.platform!=='win32'},()=>{
    const cmd=require('node:path').resolve(__dirname,'../payload/dist/hakimi-codesign.js');
    const run=require('node:child_process').spawnSync(process.execPath,
      [cmd,'resolve','--identity','__NON_EXISTENT_HAKIMI_CERT__','--json'],
      {encoding:'utf8',windowsHide:true,shell:false,timeout:10000});
    assert.ifError(run.error);
    assert.equal(run.status,0);
    assert.equal(run.stderr.trim(),'');
    const result=JSON.parse(run.stdout);
    assert.equal(result.ok,true);
    assert.equal(result.source,'non-darwin');
    assert.equal(result.isAdhoc,true);
    assert.equal(result.created,false);
    assert.equal(result.hash,null);
    assert.equal(result.name,null);
  });
