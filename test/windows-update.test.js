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
const installed={marker:state.marker,version:'2.40.0',revision,branch:'windows-parity',id:randomUUID(),
  sourceSha256:'1'.repeat(64),sourceTree:'2'.repeat(64)};

function fixture(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'双源 Windows '));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  state.atomic(path.join(root,'installation.json'),{marker:state.marker,active:installed.id,previous:null});
  const getContext=()=>({root,info:installed});
  function stage(ctx,target,onProgress) {
    const id=randomUUID();
    const dir=path.join(root,id);
    fs.mkdirSync(dir);
    fs.mkdirSync(path.join(dir,'resources'));
    fs.mkdirSync(path.join(dir,'hakimi-tools'));
    fs.writeFileSync(path.join(dir,'Antigravity.exe'),'synthetic');
    fs.writeFileSync(path.join(dir,'resources','app.asar'),'fixture');
    const build={...installed,id,version:target.version,revision:target.revision,installerSha512:target.sha512};
    state.atomic(path.join(root,id,'hakimi-build.json'),build);
    require('../payload/dist/windows-integrity').writeReceipt(root,build);
    state.atomic(path.join(root,'staged.json'),{base:ctx.info.id,id});
    onProgress({phase:'download',bytes:12,total:48,percent:25});
    return {staged:true,code:0};
  }
  const verifyStage=async(ctx,target,identity)=>{
    const {verifyStage:verify}=require('../windows/official');
    const result=verify(ctx.root,ctx.info.id,target.id,identity,require('../payload/dist/windows-integrity').readBuild);
    return result.type==='verified';
  };
  const make=overrides=>create({getContext,stage,verifyStage,latest:async()=>ag,checkSource:async()=>hk,...overrides});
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
  assert.ok(!args.includes('--cached'));
  assert.ok(!args.includes('--local'));
  const pinned='A'.repeat(86)+'==';
  const pinnedArgs=stageArgs({...installed,installerSha512:pinned},target,{cached:true});
  assert.equal(pinnedArgs[pinnedArgs.indexOf('--sha512')+1],pinned);
  const localArgs=stageArgs(installed,target,{local:true});
  assert.ok(localArgs.includes('--prefer-local'));
  assert.equal(require('../windows/official').parseOptions(localArgs).preferLocal,true);
  assert.ok(!stageArgs({...installed,sourceTree:null},target,{local:true}).includes('--prefer-local'));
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
  const reloaded=f.make({stage:()=>assert.fail('unexpected download')});
  assert.equal(reloaded.status().ready,false);
  assert.ok(reloaded.status().lastCheckedAt);
  assert.equal((await reloaded.check()).ready,true);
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

test('Windows update withdraws stale offers when both checks fail, the candidate disappears or files change',async t=>{
  const f=fixture(t);
  let fail=false,withdraw=false;
  const updater=f.make({
    latest:async()=>{if (fail) throw Error('offline');return withdraw ? {...ag,version:installed.version} : ag;},
    checkSource:async()=>{if (fail) throw Error('offline');return withdraw ? {status:'current'} : hk;}
  });
  assert.equal((await updater.check()).ready,true);
  fail=true;
  assert.equal((await updater.check()).status,'error');
  assert.equal(updater.status().staged,null);
  fail=false;
  withdraw=true;
  assert.equal((await updater.check()).ready,false);
  withdraw=false;
  assert.equal((await updater.check()).ready,true);
  const {id}=state.readJson(path.join(f.root,'staged.json'));
  fs.appendFileSync(path.join(f.root,id,'resources','app.asar'),'changed');
  assert.equal(updater.status().status,'error');
  assert.equal((await updater.install(()=>{})).ok,false);
});

test('Windows refuses stages when the signed asset digest changes or the worker declines verification',async t=>{
  const f=fixture(t);
  const first=f.make();
  assert.equal((await first.check()).ready,true);
  const replacement = f.make({
    latest:async()=>({...ag,sha512:Buffer.alloc(64,1).toString('base64')}),
    stage:()=>({code:1,staged:false}),
  });
  assert.equal((await replacement.check()).ready,false);
  const declined=f.make({verifyStage:async()=>false});
  const status=await declined.check();
  assert.equal(status.ready,false);
  assert.equal(status.status,'error');
  assert.equal(status.staged,null);
  const failed=f.make({verifyStage:async()=>false,stage:(...args)=>({...f.stage(...args),code:1})});
  assert.equal((await failed.check()).ready,false);
});
test('Windows verification rejects a changed staged pointer even while the installed build is unchanged',async t=>{
  const f=fixture(t);
  await f.make().check();
  const {id,base}=state.readJson(path.join(f.root,'staged.json'));
  const {readBuild,buildIdentity}=require('../payload/dist/windows-integrity');
  const {verifyStage}=require('../windows/official');
  const build=readBuild(f.root,id);
  assert.throws(()=>verifyStage(f.root,base,id,buildIdentity(build),()=>{
    state.atomic(path.join(f.root,'staged.json'),{base,id:randomUUID()});
    return build;
  }),/changed during/);
});

test('Windows stage inspection uses the physical ASAR and restores Electron mode on failure',async t=>{
  const f=fixture(t);
  const {stamp}=require('../payload/dist/windows-update');
  const previous=process.noAsar;
  const lstat=fs.lstatSync;
  let physical=false;
  try {
    process.noAsar=false;
    await f.make().check();
    const {id}=state.readJson(path.join(f.root,'staged.json'));
    fs.lstatSync=(file,options)=>{
      if (file===path.join(f.root,id,'resources','app.asar')) {
        physical=process.noAsar===true;
        throw Error('simulated lock');
      }
      return lstat(file,options);
    };
    assert.throws(()=>stamp({root:f.root},{id}),/simulated lock/);
    assert.equal(physical,true);
    assert.equal(process.noAsar,false);
  } finally {
    fs.lstatSync=lstat;
    process.noAsar=previous;
  }
});
