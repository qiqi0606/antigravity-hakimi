'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {EventEmitter} = require('node:events');
const {transition,waitForExit,waitForWindow} = require('../windows/switch');
const {prepared,switchResult} = require('../payload/dist/windows-update');
const {marker} = require('../payload/dist/windows-state');

function clock() {
  let n=0;
  return {now:()=>n,delay:async ms=>{n+=ms;},timeout:9000,stable:3000};
}
function transaction(overrides={}) {
  let active='A';
  const seen=[];
  const options = {
    from:'A',to:'B',active:()=>active,empty:()=>true,
    verifyPair:()=>seen.push('verify'),requestExit:()=>seen.push('request'),
    waitClosed:()=>seen.push('closed'),save:()=>seen.push('pending'),
    activate:(base,id,checkStage)=>{
      assert.equal(active,base);
      assert.equal(checkStage,id==='B');
      active=id;
      seen.push('switch '+id);
    },
    launch:id=>seen.push('launch '+id),
    ...overrides,
  };
  return {options,seen,run:()=>transition(options)};
}

test('updates request a normal exit only after verification and wait for complete closure',async()=>{
  const ok=transaction();
  assert.deepEqual(await ok.run(),{ok:true,reason:'ready'});
  assert.deepEqual(ok.seen,['verify','request','closed','pending','switch B','launch B']);
  for (const [key,phase] of [['verifyPair','preflight'],['requestExit','handshake'],['waitClosed','exit_timeout']]) {
    const failed=transaction({[key]:()=>{throw Error('private detail');}});
    assert.deepEqual(await failed.run(),{ok:false,reason:phase,recovery:'unchanged'});
    assert.equal(failed.options.active(),'A');
    if (key==='verifyPair') assert.deepEqual(failed.seen,[]);
  }
});
test('failed launch and early exit restore the previous version only when the profile is free',async()=>{
  for (const empty of [false,true]) {
    const launches=[];
    const tx=transaction({
      launch:id=>{launches.push(id); if (id==='B') throw Error('early_exit');},
      empty:()=>empty,
    });
    assert.deepEqual(await tx.run(),{ok:false,reason:'early_exit',recovery:empty?'restored':'close_first'});
    assert.deepEqual(launches,empty?['B','A']:['B']);
    assert.equal(tx.options.active(),'A');
  }
});
test('another installer winning the race is never undone by the losing switch',async()=>{
  const tx=transaction({active:()=>'B',activate:()=>{throw Error('changed');}});
  assert.deepEqual(await tx.run(),{ok:false,reason:'activate',recovery:'state_changed'});
  assert.equal(tx.seen.includes('launch A'),false);
});
test('a responsive splash alone is insufficient and cancellation never forces a process closed',async()=>{
  const c=clock();
  await waitForWindow(()=>({running:true,responding:c.now()!==1500}),c);
  assert.equal(c.now(),5250);
  await assert.rejects(()=>waitForWindow(()=>({running:false}),clock()),/early_exit/);
  await assert.rejects(()=>waitForWindow(()=>({running:true,responding:false}),clock()),/no_window/);
  await assert.rejects(()=>waitForExit(()=>false,clock()),/exit_timeout/);
});
test('the running app waits for explicit acknowledgement from its own helper',async()=>{
  function child() {
    return Object.assign(new EventEmitter(),{
      connected:true,disconnect(){this.connected=false;},
      send(message,cb){this.sent=message;cb();},
    });
  }
  const good=child(),ok=prepared(good);
  assert.equal(good.sent,undefined);
  good.emit('message',{type:'prepared'});
  await ok;
  assert.deepEqual(good.sent,{type:'continue'});
  for (const event of ['message','exit','error']) {
    const proc=child(),result=prepared(proc);
    proc.emit(event,{type:'unexpected'});
    await assert.rejects(result);
    assert.equal(proc.sent,undefined);
    assert.equal(proc.connected,false);
  }
  await assert.rejects(prepared(child(),5));
});
test('persisted status is tied to this version and excludes untrusted free-form fields',t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'switch-record-'));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  const from=randomUUID(),to=randomUUID();
  const read=id=>switchResult({root,info:{id}});
  assert.equal(read(from),null);
  fs.writeFileSync(path.join(root,'switch-result.json'),JSON.stringify({
    marker,from,to,ok:false,reason:'no_window',recovery:'close_first',error:'private',
  }));
  assert.equal(read(randomUUID()),null);
  assert.deepEqual(read(to),{ok:false,reason:'no_window',recovery:'close_first'});
  assert.deepEqual(read(from),read(to));
});

test('only this switch transaction can proceed after a post-commit error',async()=>{
  for (const failedLaunch of [false,true]) {
    const tx=transaction();
    const activate=tx.options.activate;
    tx.options.activate=(before,after,staged)=>{
      activate(before,after,staged);
      throw Error('post-commit cleanup');
    };
    tx.options.committed=(before,after)=>tx.options.active()===after && before!==after;
    tx.options.launch=id=>{
      tx.seen.push('launch '+id);
      if (id==='B' && failedLaunch) throw Error('no_window');
    };
    const result=await tx.run();
    assert.equal(result.ok,!failedLaunch);
    assert.equal(tx.options.active(),failedLaunch?'A':'B');
    if (failedLaunch) assert.equal(result.recovery,'restored');
    assert.ok(tx.seen.includes('launch B'));
  }
});

test('Interrupted window confirmation does not report a perpetual switch after its owner is gone',t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'switch-ack-'));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  const from=randomUUID(),to=randomUUID(),operation=randomUUID();
  const read=id=>switchResult({root,info:{id}});
  const pending={marker,from,to,operation,ok:null,reason:'switching'};
  fs.writeFileSync(path.join(root,'switch-result.json'),JSON.stringify(pending));
  assert.deepEqual(read(from),{ok:false,reason:'launch',recovery:'unchanged'});
  assert.deepEqual(read(to),{ok:false,reason:'launch',recovery:'manual'});
  fs.writeFileSync(path.join(root,'switch-operation.json'),JSON.stringify({marker,from,to,operation,pid:process.pid}));
  assert.deepEqual(read(to),{ok:null,reason:'switching',recovery:null});
});
