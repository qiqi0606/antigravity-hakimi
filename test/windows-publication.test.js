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

test('Windows interrupted receipt publication preserves occupied records and never exposes partial metadata',t=>{
  const {root,info,id}=fixture(t);
  const original=fs.readdirSync(root).sort();
  const final=receiptPath(root,id);
  assert.throws(()=>writeReceipt(root,info,(from,to)=>{
    assert.equal(to,final);
    assert.equal(fs.existsSync(to),false);
    assert.equal(readJson(from).id,id);
    throw Error('disk full before move');
  }),/disk full/);
  assert.deepEqual(fs.readdirSync(root).sort(),original);
  const {moveExclusive}=require('../payload/dist/windows-integrity');
  assert.throws(()=>writeReceipt(root,info,(from,to)=>{
    fs.writeFileSync(to,'already present',{flag:'wx'});
    moveExclusive(from,to);
  }),/conflict/);
  assert.equal(fs.readFileSync(final,'utf8'),'already present');
});

test('Windows explicit isolation detaches a corrupt candidate while leaving the previous version usable',t=>{
  const {root,info,old,dir,id}=fixture(t);
  build(root,old.active,null,false);
  build(root,old.previous,null,false);
  pub.begin(root,info);
  const journal=readJson(pub.file(root));
  const corrupt=receiptPath(root,id);
  fs.writeFileSync(corrupt,'{"marker":',{flag:'wx'});
  assert.throws(()=>pub.resume(root,options));
  assert.throws(()=>pub.isolate(root,old.previous),/Cannot isolate/);
  assert.throws(()=>pub.isolate(root,randomUUID()),/Cannot isolate/);
  const result=state.withLock(root,()=>pub.isolate(root,id));
  assert.deepEqual(readJson(path.join(root,result.record)),journal);
  assert.equal(pub.resume(root,options),null);
  assert.equal(fs.readFileSync(corrupt,'utf8'),'{"marker":');
  assert.ok(fs.existsSync(dir));
  assert.deepEqual(readState(root),old);
  assert.equal(verify(root,old.active).id,old.active);
  assert.equal(verify(root,old.previous).id,old.previous);
  const rolledBack={...old,previous:old.active,active:old.previous};
  state.commit(root,old,rolledBack,()=>{});
  assert.deepEqual(readState(root),rolledBack);
});

test('Windows publication accepts installation metadata written without a previous version',t=>{
  const {root,info,old}=fixture(t);
  const legacy={marker,active:old.active};
  atomic(path.join(root,'installation.json'),legacy);
  pub.begin(root,info);
  assert.equal(readJson(pub.file(root)).previous,null);
  assert.equal(pub.resume(root,options).id,info.id);
  assert.deepEqual(readState(root),legacy);
});

test('Windows reports interrupted copies without claiming or changing unsealed directories',t=>{
  const {root,dir,info,id}=fixture(t);
  const extra=path.join(root,'.stage-not-a-managed-build');
  fs.mkdirSync(extra);
  assert.deepEqual(pub.unfinished(root),{incomplete:1,isolated:0});
  assert.equal(pub.resume(root,options),null);
  pub.begin(root,info);
  pub.isolate(root,id);
  assert.deepEqual(pub.unfinished(root),{incomplete:1,isolated:1});
  assert.ok(fs.existsSync(dir));
  assert.ok(fs.existsSync(extra));
});

test('Windows retires only the outgoing auto-update after a confirmed launch and a fresh reference check',t=>{
  const {root,id,old}=fixture(t);
  const copy=build(root,old.previous,randomUUID(),false);
  const operation=state.reserveSwitch(root,old.active,id);
  const prior=pub.outgoingRollback(root,operation);
  assert.equal(prior.id,old.previous);
  const ready={ok:true,reason:'ready'};
  const remove=(root,id,state,opts)=>require('../windows/deploy').removeBuild(root,id,state,{...opts,observe:idle});
  const finish=(result=ready,pinned=prior)=>pub.retireRollback(root,pinned,result,remove);
  const current={marker,active:id,previous:old.active,operation};
  const write=value=>atomic(path.join(root,'installation.json'),value);
  write(current);
  assert.equal(finish(),null); // The reservation is still live.
  state.releaseSwitch(root,operation);
  assert.equal(finish({ok:false,reason:'early_exit'}),null);
  assert.equal(finish({ok:null,reason:'switching'}),null);
  write({...current,operation:randomUUID()});
  assert.equal(finish(),null);
  write(old);
  assert.equal(finish(),null);
  write(current);
  assert.equal(finish(ready,{...prior,identity:'0'.repeat(64)}),null);
  atomic(path.join(root,'staged.json'),{base:id,id:old.previous});
  assert.equal(finish(),null);
  assert.deepEqual(pub.retirements(root),[]);
  assert.equal(fs.existsSync(copy.dir),true);
  fs.unlinkSync(path.join(root,'staged.json'));
  const occupied=(root,id,state,opts)=>require('../windows/deploy').removeBuild(root,id,state,
    {...opts,observe:()=>({count:1})});
  assert.deepEqual(pub.retireRollback(root,prior,ready,occupied),{removed:0,retained:1});
  assert.equal(fs.existsSync(copy.dir),true);
  assert.deepEqual(pub.retirements(root),[old.previous]);
  assert.deepEqual(finish(),{removed:1,retained:0});
  assert.equal(fs.existsSync(copy.dir),false);
  assert.deepEqual(readState(root),current);
  assert.equal(finish(),null);
});

test('Windows never tickets a manual rollback copy or a rollback destination',t=>{
  const {root,id,old}=fixture(t);
  const manual=build(root,old.previous,null,false);
  const operation=state.reserveSwitch(root,old.active,id);
  assert.equal(pub.outgoingRollback(root,operation),null);
  state.releaseSwitch(root,operation);
  const roll=state.reserveSwitch(root,old.active,old.previous);
  assert.equal(pub.outgoingRollback(root,roll),null);
  state.releaseSwitch(root,roll);
  assert.deepEqual(pub.retirements(root),[]);
  assert.equal(fs.existsSync(manual.dir),true);
});

test('Windows writes the retirement ticket before releasing the switch lock and can replay confirmed success',t=>{
  for (const interrupted of [false,true]) {
    const {root,id,old}=fixture(t);
    const copy=build(root,old.previous,randomUUID(),false);
    const operation=state.reserveSwitch(root,old.active,id,'a'.repeat(64));
    const prior=pub.outgoingRollback(root,operation);
    const moved=state.switchedState(state.readSwitch(root));
    atomic(path.join(root,'installation.json'),moved);
    atomic(path.join(root,'switch-result.json'),{
      marker,operation,from:old.active,to:id,ok:true,reason:'ready',prior,
    });
    if (interrupted) {
      const deps={alive:()=>false,observe:idle,apply:()=>assert.fail('already confirmed')};
      assert.equal(state.withLock(root,()=>require('../windows/deploy').recoverSwitch(root,deps)),true);
    } else {
      assert.equal(state.releaseSwitch(root,operation,row=>{
        const complete=pub.finishSwitch(root,row);
        assert.ok(state.readSwitch(root));
        assert.deepEqual(pub.retirements(root),[old.previous]);
        return complete;
      }),true);
    }
    assert.deepEqual(readState(root),moved);
    assert.equal(state.readSwitch(root),null);
    assert.deepEqual(pub.retirements(root),[old.previous]);
    assert.ok(fs.existsSync(copy.dir));
  }
});

test('Windows recovers a partially removed build only from an unchanged subset of the sealed inventory',t=>{
  const {root,old}=fixture(t);
  const removal=require('../windows/removal');
  const id=old.previous;
  const copy=build(root,id,randomUUID(),false);
  const queued={base:old.active,id};
  atomic(path.join(root,'staged.json'),queued);
  let isolated;
  assert.throws(()=>require('../windows/deploy').removeBuild(root,id,old,{observe:idle,remove:dir=>{
    isolated=dir;
    fs.unlinkSync(path.join(dir,'resources','app.asar'));
    throw Error('partial removal');
  }}),/partial removal/);
  assert.equal(fs.existsSync(copy.dir),false);
  assert.deepEqual(readState(root),{...old,previous:null});
  assert.equal(pub.readStage(root),null);
  assert.deepEqual(removal.entries(root),[id]);
  const record=removal.record(root,id);
  const row=readJson(record);
  assert.equal(row.phase,'detached');
  assert.equal(state.withLock(root,()=>true),true);
  const extra=path.join(isolated,'新建 文件.txt');
  const remaining=path.join(isolated,'Antigravity.exe');
  fs.writeFileSync(extra,'preserve');
  assert.throws(()=>removal.resume(root,id,{observe:idle}),/Unknown remaining/);
  assert.equal(fs.readFileSync(extra,'utf8'),'preserve');
  fs.unlinkSync(extra);
  fs.writeFileSync(remaining,'changed');
  assert.deepEqual(removal.recoverAll(root,{observe:idle}),{removed:0,restored:0,retained:1});
  assert.equal(fs.readFileSync(remaining,'utf8'),'changed');
  fs.writeFileSync(remaining,'synthetic');
  atomic(record,{...row,items:row.items.slice(1)});
  assert.throws(()=>removal.resume(root,id,{observe:idle}),/inventory/);
  atomic(record,{...row,queued:{...queued,id:'..'}});
  assert.throws(()=>removal.resume(root,id,{observe:idle}),/record/);
  atomic(record,row);
  assert.throws(()=>removal.resume(root,id,{observe:()=>({count:1})}),/in use/);
  atomic(path.join(root,'installation.json'),old);
  assert.throws(()=>removal.checkReferences(root),/recover/);
  assert.throws(()=>removal.resume(root,id,{observe:idle}),/referenced/);
  assert.equal(fs.existsSync(receiptPath(root,id)),true);
  atomic(path.join(root,'installation.json'),{...old,previous:null});
  assert.deepEqual(removal.recoverAll(root,{observe:idle}),{removed:1,restored:0,retained:0});
  for (const item of [isolated,record,receiptPath(root,id)]) assert.equal(fs.existsSync(item),false);
  assert.deepEqual(removal.recoverAll(root,{observe:idle}),{removed:0,restored:0,retained:0});
});

test('Windows restores an interrupted move only after the exact original contents return',t=>{
  const {root,old}=fixture(t);
  const removal=require('../windows/removal');
  const id=old.previous;
  const copy=build(root,id,null,false);
  let extra;
  assert.throws(()=>require('../windows/deploy').removeBuild(root,id,old,{observe:idle,rename:(from,to)=>{
    fs.renameSync(from,to);
    extra=path.join(to,'foreign.txt');
    fs.writeFileSync(extra,'keep');
    throw Error('interrupted');
  }}),/interrupted/);
  assert.equal(fs.existsSync(copy.dir),false);
  assert.deepEqual(readState(root),old);
  assert.throws(()=>removal.checkReferences(root),/recover/);
  assert.throws(()=>removal.resume(root,id,{observe:idle}),/changed/);
  assert.equal(fs.readFileSync(extra,'utf8'),'keep');
  fs.unlinkSync(extra);
  assert.equal(removal.resume(root,id,{observe:idle}),'restored');
  removal.checkReferences(root);
  assert.deepEqual(verify(root,id),copy.info);
  assert.deepEqual(readState(root),old);
  assert.deepEqual(removal.entries(root),[]);
});

test('Windows cleans only the matching automatic retirement ticket after interrupted deletion',t=>{
  const {root,old,id}=fixture(t);
  const copy=build(root,id,old.active,false);
  assert.equal(pub.remember(root,{id,base:old.active}),true);
  const removal=require('../windows/removal');
  const retire=(base,key,current,options)=>require('../windows/deploy').removeBuild(base,key,current,{
    ...options,observe:idle,remove:dir=>{
      fs.unlinkSync(path.join(dir,'Antigravity.exe'));
      throw Error('interrupted');
    }
  });
  assert.deepEqual(pub.reclaim(root,retire),{removed:0,retained:1});
  assert.deepEqual(pub.retirements(root),[id]);
  assert.equal(fs.existsSync(copy.dir),false);
  assert.equal(removal.resume(root,id,{observe:idle}),'removed');
  assert.deepEqual(pub.retirements(root),[]);
  assert.deepEqual(readState(root),old);
});

test('Windows common lock protects an interrupted move even after both original references were cleared',t=>{
  const {root,old,id}=fixture(t);
  const removal=require('../windows/removal');
  const previous=old.previous;
  const copy=build(root,previous,null,false);
  const staged={id:previous,base:old.active};
  atomic(path.join(root,'staged.json'),staged);
  const file=path.join(root,'installation.json');
  const pending=removal.record(root,previous);
  const detached={...old,previous:null};
  let extra;
  assert.throws(()=>require('../windows/deploy').removeBuild(root,previous,old,{observe:idle,rename:(from,to)=>{
    fs.renameSync(from,to);
    fs.unlinkSync(path.join(root,'staged.json'));
    atomic(file,detached);
    extra=path.join(to,'keep.txt');
    fs.writeFileSync(extra,'unrecognized');
    throw Error('interrupted after reference removal');
  }}),/interrupted/);
  assert.equal(readJson(pending).phase,'moving');
  assert.deepEqual(readState(root),detached);
  assert.equal(pub.readStage(root),null);
  assert.equal(fs.existsSync(copy.dir),false);
  const restoreRemoval=(base,key)=>removal.resume(base,key,{observe:idle});
  const icon={...detached,icon:'1'.repeat(64)+'.ico'};
  const forbidden=()=>assert.fail('another writer ran before recovery');
  assert.throws(()=>state.withLock(root,forbidden),/recover/);
  assert.throws(()=>state.reserveSwitch(root,old.active,id),/recover/);
  assert.throws(()=>state.commit(root,detached,icon,forbidden),/recover/);
  assert.throws(()=>state.withLock(root,forbidden,{restoreRemoval}),/changed/);
  assert.equal(fs.readFileSync(extra,'utf8'),'unrecognized');
  atomic(pending,{...readJson(pending),phase:'restoring'});
  assert.throws(()=>state.withLock(root,forbidden),/recover/);
  fs.unlinkSync(extra);
  state.withLock(root,()=>{
    assert.deepEqual(readState(root),old);
    assert.deepEqual(pub.readStage(root),staged);
    assert.deepEqual(verify(root,previous),copy.info);
    assert.equal(fs.existsSync(pending),false);
  },{restoreRemoval});
  assert.equal(state.withLock(root,()=>true),true);
});

test('Windows keeps a durable retry when retiring a prior rollback copy fails after a confirmed launch',t=>{
  const {root,id,old}=fixture(t);
  const copy=build(root,old.previous,randomUUID(),false);
  const operation=state.reserveSwitch(root,old.active,id,'d'.repeat(64));
  const prior=pub.outgoingRollback(root,operation);
  const current=state.switchedState(state.readSwitch(root));
  atomic(path.join(root,'installation.json'),current);
  atomic(path.join(root,'switch-result.json'),{
    marker,operation,from:old.active,to:id,ok:true,reason:'ready',prior,
  });
  const locked=()=>{throw Error('ticket occupied');};
  const release=()=>state.releaseSwitch(root,operation,row=>pub.finishSwitch(root,row,locked));
  const file=path.join(root,'.retire-retry-'+operation+'.json');
  atomic(file,{unrelated:true});
  assert.throws(release,/conflict/);
  assert.equal(state.readSwitch(root).operation,operation);
  assert.deepEqual(readJson(file),{unrelated:true});
  fs.unlinkSync(file);
  assert.equal(release(),true);
  assert.equal(state.readSwitch(root),null);
  assert.deepEqual(pub.deferred(root),[operation]);
  assert.deepEqual(pub.retirements(root),[]);
  const cleanup=()=>pub.reclaim(root,(base,key,current,options)=>
    require('../windows/deploy').removeBuild(base,key,current,{...options,observe:idle}));
  const retry=readJson(file);
  atomic(file,{...retry,identity:'0'.repeat(64)});
  assert.deepEqual(cleanup(),{removed:0,retained:1});
  assert.ok(fs.existsSync(copy.dir));
  atomic(file,retry);
  atomic(path.join(root,'staged.json'),{base:id,id:old.previous});
  assert.deepEqual(cleanup(),{removed:0,retained:1});
  assert.deepEqual(pub.deferred(root),[operation]);
  fs.unlinkSync(path.join(root,'staged.json'));
  assert.deepEqual(cleanup(),{removed:1,retained:0});
  assert.deepEqual(pub.retirements(root),[]);
  assert.deepEqual(pub.deferred(root),[]);
  assert.equal(fs.existsSync(copy.dir),false);
  assert.deepEqual(readState(root),current);
});
