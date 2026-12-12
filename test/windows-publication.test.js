'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const pub=require('../windows/publication');
const {verify}=require('../windows/deploy');
const state=require('../payload/dist/windows-state');
const {marker,atomic,readState,readJson}=state;
const {treeDigest,digest,receiptPath,writeReceipt}=require('../payload/dist/windows-integrity');
const idle=()=>({count:0});
const options={verify,observe:idle};
function build(root,id,stagedFor,temporary=true) {
  const dir=path.join(root,(temporary ? '.stage-' : '')+id);
  const asar=path.join('resources','app.asar');
  fs.mkdirSync(path.join(dir,'resources'),{recursive:true});
  const hashes={};
  for (const name of ['Antigravity.exe',asar]) {
    const file=path.join(dir,name);
    fs.writeFileSync(file,'synthetic');
    hashes[name]=digest(file);
  }
  const info={marker,id,stagedFor,tree:treeDigest(dir),hashes};
  atomic(path.join(dir,'hakimi-build.json'),info);
  if (!temporary) writeReceipt(root,info);
  return {dir,info};
}
function fixture(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'暂存 事务 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const old={marker,active:randomUUID(),previous:randomUUID()};
  atomic(path.join(root,'installation.json'),old);
  const id=randomUUID();
  const {dir,info}=build(root,id,old.active);
  return {root,old,id,info,dir,final:path.join(root,id)};
}

test('Windows publication creates a separate receipt before rename and recovers without activation',t=>{
  const {root,id,info,dir,old,final}=fixture(t);
  pub.begin(root,info);
  assert.throws(()=>pub.resume(root,{...options,rename:(from,to)=>{
    assert.equal(from,dir);
    assert.equal(to,final);
    assert.equal(readJson(receiptPath(root,id)).id,id);
    throw Error('interrupted rename');
  }}),/interrupted rename/);
  assert.equal(fs.existsSync(final),false);
  assert.equal(pub.readStage(root),null);
  assert.throws(()=>pub.resume(root,{...options,save:()=>{throw Error('pointer interrupted');}}),/pointer interrupted/);
  assert.ok(fs.existsSync(final));
  assert.equal(verify(root,id).id,id);
  assert.equal(pub.readStage(root),null);
  assert.equal(pub.resume(root,options).id,id);
  assert.deepEqual(pub.readStage(root),{base:old.active,id});
  assert.deepEqual(readState(root),old);
  assert.equal(pub.resume(root,options),null);
});

test('Windows publication rejects modified partial data, foreign files and changed references',t=>{
  const {root,id,info,dir,old,final}=fixture(t);
  pub.begin(root,info);
  const extra=path.join(dir,'personal.txt');
  fs.writeFileSync(extra,'retain');
  assert.throws(()=>pub.resume(root,options),/Modified/);
  assert.equal(fs.readFileSync(extra,'utf8'),'retain');
  fs.unlinkSync(extra);
  fs.mkdirSync(final);
  assert.throws(()=>pub.resume(root,options),/Ambiguous/);
  fs.rmdirSync(final);
  atomic(path.join(root,'installation.json'),{...old,previous:id});
  assert.throws(()=>pub.resume(root,options),/stale/);
  atomic(path.join(root,'installation.json'),old);
  assert.throws(()=>pub.resume(root,{...options,observe:()=>({count:1})}),/in use/);
  atomic(receiptPath(root,id),{marker,id,sha256:'0'.repeat(64)});
  assert.throws(()=>pub.resume(root,options),/receipt/);
  assert.ok(fs.existsSync(dir));
  assert.equal(fs.existsSync(final),false);
  assert.equal(pub.readStage(root),null);
});

test('Windows publication checks the committed pointer and retries interrupted retirement recording',t=>{
  const {root,id,old,info}=fixture(t);
  const displaced={base:old.active,id:randomUUID()};
  atomic(path.join(root,'staged.json'),displaced);
  pub.begin(root,info);
  assert.throws(()=>pub.resume(root,{...options,onDisplaced:()=>{throw Error('ticket interrupted');}}),/interrupted/);
  assert.deepEqual(pub.readStage(root),{base:old.active,id});
  let retired;
  pub.resume(root,{...options,onDisplaced:(_root,row)=>{retired=row;}});
  assert.deepEqual(retired,displaced);
  assert.deepEqual(readState(root),old);
});

test('Windows only retires idle, intact, superseded background candidates with matching records',t=>{
  const {root,id,info,old}=fixture(t);
  const displaced={base:old.active,id:randomUUID()};
  const manual={base:old.active,id:randomUUID()};
  const auto=build(root,displaced.id,old.active,false);
  const offline=build(root,manual.id,null,false);
  assert.equal(pub.remember(root,manual),false);
  atomic(path.join(root,'staged.json'),displaced);
  pub.begin(root,info);
  pub.resume(root,{...options,onDisplaced:pub.remember});
  assert.deepEqual(pub.retirements(root),[displaced.id]);
  const retire=observe=>(root,id,record,opts)=>require('../windows/deploy').removeBuild(root,id,record,{...opts,observe});
  const fail={removed:0,retained:1};
  const success={removed:1,retained:0};
  assert.deepEqual(pub.reclaim(root,retire(()=>({count:1}))),fail);
  atomic(path.join(root,'installation.json'),{...old,previous:displaced.id});
  assert.deepEqual(pub.reclaim(root,retire(idle)),fail);
  atomic(path.join(root,'installation.json'),old);
  atomic(path.join(root,'staged.json'),displaced);
  assert.deepEqual(pub.reclaim(root,retire(idle)),fail);
  atomic(path.join(root,'staged.json'),{base:old.active,id});
  const extra=path.join(auto.dir,'personal.txt');
  fs.writeFileSync(extra,'preserve');
  assert.deepEqual(pub.reclaim(root,retire(idle)),fail);
  assert.equal(fs.readFileSync(extra,'utf8'),'preserve');
  fs.unlinkSync(extra);
  assert.deepEqual(pub.reclaim(root,retire(idle)),success);
  assert.equal(fs.existsSync(auto.dir),false);
  assert.equal(fs.existsSync(offline.dir),true);
  assert.deepEqual(pub.retirements(root),[]);
  assert.deepEqual(readState(root),old);
  assert.equal(pub.readStage(root).id,id);
  assert.equal(verify(root,id).id,id);
});

test('Windows startup cleanup only requests a verified worker when a retirement ticket exists',t=>{
  const {root,old}=fixture(t);
  const {reclaimSuperseded}=require('../payload/dist/windows-update');
  const ctx={root,info:{id:old.active}};
  const calls=[];
  const start=(...args)=>{calls.push(args);return {once(){},unref(){}};};
  const check=()=>reclaimSuperseded(()=>ctx,start);
  assert.equal(check(),false);
  atomic(path.join(root,'.superseded-foreign.json'),{});
  assert.equal(check(),false);
  const stray=path.join(root,'.superseded-'+randomUUID()+'.json');
  atomic(stray,{marker:'foreign'});
  assert.equal(check(),true);
  assert.deepEqual(calls,[[ctx,'official.js',['--retire-superseded',old.active],false]]);
  let removed=0;
  assert.deepEqual(pub.reclaim(root,()=>removed++),{removed:0,retained:1});
  assert.equal(removed,0);
  assert.equal(fs.existsSync(stray),true);
});
