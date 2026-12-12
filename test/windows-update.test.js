'use strict';
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const state=require('../payload/dist/windows-state');
const {create}=require('../payload/dist/windows-update');
const {planUpdates,stageArgs,progress}=require('../payload/dist/windows-plan');
const revision='a'.repeat(40),latestSha='b'.repeat(40);
const ag={version:'2.41.0',sha512:Buffer.alloc(64).toString('base64')};
const hk={latestSha,status:'ahead',updateAvailable:true};
const installed={marker:state.marker,version:'2.40.0',revision,branch:'windows-parity',id:randomUUID()};

function fixture(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'双源 Windows '));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  state.atomic(path.join(root,'installation.json'),{marker:state.marker,active:installed.id,previous:null});
  const getContext=()=>({root,info:installed});
  function stage(ctx,target,onProgress) {
    const id=randomUUID();
    fs.mkdirSync(path.join(root,id));
    const build={...installed,id,version:target.version,revision:target.revision};
    state.atomic(path.join(root,id,'hakimi-build.json'),build);
    require('../payload/dist/windows-integrity').writeReceipt(root,build);
    state.atomic(path.join(root,'staged.json'),{base:ctx.info.id,id});
    onProgress({phase:'download',bytes:12,total:48,percent:25});
    return {staged:true,code:0};
  }
  const make=overrides=>create({getContext,stage,latest:async()=>ag,checkSource:async()=>hk,...overrides});
  return {root,stage,make};
}
test('Windows branch is pinned and forced sync only follows a manual request',()=>{
  const local={...hk,status:'local_ahead',updateAvailable:false};
  const none={...ag,version:'2.39.0'};
  for (const opts of [{},{manual:true},{forceMainSync:true}]) {
    const p=planUpdates(installed,none,local,opts);
    assert.equal(p.localDev,true);
    assert.equal(p.tasks.length,0);
  }
  const [target]=planUpdates(installed,none,local,{manual:true,forceMainSync:true}).tasks;
  assert.equal(target.version,installed.version);
  assert.equal(target.revision,latestSha);
  const args=stageArgs(installed,target,{cached:true});
  assert.ok(args.includes('--cached'));
  assert.equal(args[args.indexOf('--branch')+1],installed.branch);
  assert.equal(args[args.indexOf('--base')+1],installed.id);
  assert.equal(planUpdates(installed,none,{...hk,latestSha:'bad'}).tasks.length,0);
});
test('separate manual requests coalesce and a verified stage survives restart without downloading twice',async t=>{
  const f=fixture(t);
  let count=0;
  const checks=[];
  const updater=f.make({stage:(...args)=>{count++;return f.stage(...args);}});
  const first=updater.check(()=>checks.push(updater.status()));
  assert.equal(updater.check(),first);
  const result=await first;
  assert.equal(count,1);
  assert.equal(result.ready,true);
  assert.equal(result.staged.antigravityChanged,true);
  assert.equal(result.staged.hakimiChanged,true);
  assert.ok(checks.some(s=>s.status==='staging' && s.progress?.percent===25 && !s.ready));
  assert.equal(checks[0].status,'checking');
  await updater.check();
  assert.equal(count,1);
  const reloaded=f.make().status();
  assert.equal(reloaded.ready,true);
  assert.ok(reloaded.lastCheckedAt);
});
test('incompatible official version falls back to a source-only stage and the diagnostic persists',async t=>{
  const f=fixture(t);
  const targets=[];
  const updater=f.make({stage:(ctx,target,notify)=>{
    targets.push(target);
    if (target.officialChanged) return {code:1,incompatible:true,phase:'pack'};
    return f.stage(ctx,target,notify);
  }});
  const ready=await updater.check();
  assert.equal(ready.status,'ready');
  assert.equal(ready.staged.antigravityChanged,false);
  assert.equal(ready.staged.hakimiChanged,true);
  assert.equal(targets.length,2);
  assert.equal(f.make().status().incompatible.antigravityVersion,ag.version);
  await updater.check();
  assert.equal(targets.length,2);
  await updater.check(undefined,{manual:true});
  assert.equal(targets.length,3);
});
test('a failed source job never blocks a separately verified official update',async t=>{
  const f=fixture(t);
  let attempts=0;
  const updater=f.make({stage:(ctx,target,notify)=>{
    ++attempts;
    return target.sourceChanged ? {code:1,phase:'source_check'} : f.stage(ctx,target,notify);
  }});
  const result=await updater.check();
  assert.equal(attempts,2);
  assert.equal(result.staged.antigravityChanged,true);
  assert.equal(result.staged.hakimiChanged,false);
  assert.match(result.lastError,/CI/);
});
test('a network exception is not classified as ASAR incompatibility or exposed to the UI',async t=>{
  const f=fixture(t);
  const unavailable=async()=>{throw Error('private detail');};
  const updater=f.make({latest:unavailable,checkSource:unavailable});
  const status=await updater.check();
  assert.equal(status.status,'error');
  assert.equal(status.ready,false);
  assert.equal(status.incompatible,null);
  assert.ok(!JSON.stringify(status).includes('private detail'));
});
test('progress messages are bounded and never pass through process output',()=>{
  assert.equal(progress({type:'progress',phase:'custom'}),null);
  const result=progress({type:'progress',phase:'download',bytes:200,total:120,detail:'private'});
  assert.deepEqual(result,{phase:'download',bytes:200,total:120,percent:100});
  assert.equal(progress({type:'progress',phase:'extract',bytes:-1,total:0}).percent,null);
});
