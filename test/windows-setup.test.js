'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {marker}=require('../payload/dist/windows-state');
const {buildIdentity}=require('../payload/dist/windows-integrity');
const {perform,selection,readableVersion,supportedNode,sourceFolder,progressMessage,failure}=require('../windows/setup');

function scenario(active=true) {
  const current=randomUUID(),previous=randomUUID(),next=randomUUID();
  let record={marker,active:active ? current:null,previous:active ? previous:null};
  const read=id=>({id,version:'2.40.0',revision:'c'.repeat(40),node:'not for display'});
  const events=[];
  const deps={
    snapshot:()=>selection(record,read),read,idle:()=>true,
    acquire:async options=>{events.push(['acquire',options]);return {id:next};},
    main:(action,input,options)=>{
      events.push([action,input,options]);
      if (action==='stage') return {id:next};
      if (action==='recover') return {recovered:true};
      record={...record,active:action==='uninstall' ? null : (input || previous),previous:record.active};
      return record;
    },
    launch:async (item,key)=>{events.push(['launch',item,key]);},
    doctor:()=>({ok:false,counts:{ok:1,warn:2,fail:3},checks:['private']}),
  };
  const initial=deps.snapshot();
  const run=(action,options={})=>perform(action,{stamp:initial.stamp,open:true,...options},deps);
  return {current,previous,next,initial,events,deps,run};
}

test('setup online, local and cached modes bind the confirmed selection and exact staged identity', async()=>{
  for (const action of ['online','local','cached']) {
    const {deps,events,run,initial,next}=scenario(false);
    assert.deepEqual(await run(action),{result:'installed_open'});
    assert.deepEqual(events.map(e=>e[0]),['acquire','activate','launch']);
    const options=events[0][1];
    assert.equal(options.local,action==='local');
    assert.equal(options.cached,action==='cached');
    assert.deepEqual(options.expectedRecord,initial.record);
    const identity=buildIdentity(deps.read(next));
    assert.deepEqual(events[1],['activate',next,{expectedStage:next,expectedRecord:initial.record,expectedIdentity:identity}]);
    assert.deepEqual(events[2],['launch',deps.snapshot().record,identity]);
  }
});

test('setup passes a complete offline path as data without acquisition or implicit launch', async()=>{
  const {events,run,initial}=scenario();
  const source='D:\\独立 路径 & (项目)\\'+ 'a'.repeat(270);
  assert.deepEqual(await run('folder',{source,open:false}),{result:'installed'});
  assert.deepEqual(events.map(e=>e[0]),['stage','activate']);
  assert.equal(events[0][1],source);
  assert.deepEqual(events[0][2].expectedRecord,initial.record);
  assert.equal(sourceFolder('\\\\server\\share\\中文 文件'),true);
  for (const bad of [undefined,'','D:folder','\\relative','..\\app','\\\\.\\pipe\\device','C:\\bad\0name']) {
    assert.equal(sourceFolder(bad),false);
    const denied=scenario();
    await assert.rejects(denied.run('folder',{source:bad}),/offline source/);
    assert.deepEqual(denied.events,[]);
  }
});

test('setup rejects stale selections, occupied versions and broken rollback receipts before activation',async()=>{
  for (const action of ['online','launch','rollback','uninstall']) {
    const tx=scenario();
    await assert.rejects(tx.run(action,{stamp:'a'.repeat(64)}),/selection changed/);
    tx.deps.idle=()=>false;
    await assert.rejects(tx.run(action),/正常退出/);
    assert.deepEqual(tx.events,[]);
  }
  const tx=scenario();
  const inactive=scenario(false);
  inactive.deps.idle=()=>false;
  await assert.rejects(inactive.run('online'),/正常退出/);
  assert.deepEqual(inactive.events,[]);
  const broken=selection(tx.initial.record,()=>{throw Error('invalid receipt');});
  assert.equal(broken.prior,'?');
  tx.deps.snapshot=()=>broken;
  await assert.rejects(tx.run('rollback',{stamp:broken.stamp}),/verified previous/);
  await assert.rejects(tx.run('launch',{stamp:broken.stamp}),/verified active/);
  assert.deepEqual(tx.events,[]);
});

test('setup distinguishes activation failure from an unconfirmed launch without forced rollback',async()=>{
  const failed=scenario();
  failed.deps.main=()=>{throw Error('Staged version changed');};
  await assert.rejects(failed.run('local'),/version changed/);
  assert.deepEqual(failed.events.map(e=>e[0]),['acquire']);
  for (const [message,result] of [
    ['no_window','installed_unconfirmed'],['early_exit','installed_exited'],
    ['Installation selection changed','installed_changed'],['unknown','installed_unconfirmed'],
  ]) {
    const opened=scenario();
    opened.deps.launch=async()=>{throw Error(message);};
    assert.deepEqual(await opened.run('online'),{result});
    assert.deepEqual(opened.events.map(e=>e[0]),['acquire','activate']);
    assert.equal(opened.deps.snapshot().record.active,opened.next);
  }
});

test('setup maintenance uses specific version identities and exposes only diagnostic counts',async()=>{
  const rollback=scenario();
  assert.deepEqual(await rollback.run('rollback'),{result:'restored'});
  assert.deepEqual(rollback.events,[['rollback',undefined,{expectedRecord:rollback.initial.record,
    expectedIdentity:buildIdentity(rollback.initial.previous)}]]);
  const remove=scenario();
  assert.deepEqual(await remove.run('uninstall'),{result:'deactivated'});
  assert.deepEqual(remove.events,[['uninstall',undefined,{expectedRecord:remove.initial.record}]]);
  const current=scenario();
  assert.deepEqual(await current.run('launch'),{result:'opened'});
  assert.deepEqual(current.events,[['launch',current.initial.record,buildIdentity(current.initial.active)]]);
  assert.deepEqual(await current.run('doctor'),{result:'diagnostic',counts:{ok:1,warn:2,fail:3}});
  assert.deepEqual(await current.run('recover'),{result:'recovered'});
  const {recoverySummary}=require('../windows/deploy');
  const removals={restored:0,removed:0,retained:0};
  current.deps.main=()=>recoverySummary(false,false,null,{removed:1,retained:0},removals);
  assert.deepEqual(await current.run('recover'),{result:'recovered'});
  current.deps.main=()=>recoverySummary(false,false,null,{removed:0,retained:0},removals);
  assert.deepEqual(await current.run('recover'),{result:'unchanged'});
  current.deps.main=()=>({recovered:true,removals:{retained:2}});
  assert.deepEqual(await current.run('recover'),{result:'retained'});
});

test('setup status omits private paths and rejects injected labels, phases and messages',async()=>{
  const tx=scenario();
  assert.deepEqual(await tx.run('status'),{result:'status',stamp:tx.initial.stamp,
    current:'2.40.0@ccccccc',prior:'2.40.0@ccccccc'});
  assert.equal(readableVersion({...tx.initial.active,version:'1|result|opened'}),'?');
  assert.equal(progressMessage('bad|result'),null);
  assert.deepEqual(progressMessage('download',222,555),['phase','download',40]);
  assert.deepEqual(progressMessage('download',10,0),['phase','download',-1]);
  assert.equal(failure(Error('private path')),'failed');
  assert.equal(failure(Error('Desktop shortcut is already owned by another installation')),'shortcut');
  assert.equal(failure(Error('没有匹配的缓存安装包')),'cache');
  assert.equal(failure(Error('需要已安装的 64 位 7-Zip')),'seven');
  for (const version of ['22.4.0','22.17.1','24.0.0']) assert.equal(supportedNode(version),true);
  for (const version of ['21.12.1','22.3.1','22.4','22.4.0-dev']) assert.equal(supportedNode(version),false);
});
