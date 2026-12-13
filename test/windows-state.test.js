'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const assert = require('node:assert/strict');
const test = require('node:test');
const state = require('../payload/dist/windows-state');

function setup(t) {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'哈基米 写入 '));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  const marker = state.marker;
  const before = {marker,active:randomUUID(),previous:null};
  const after = {marker,active:randomUUID(),previous:before.active};
  const journal = {marker,kind:'shortcut',before,after};
  const file = path.join(root,'installation.json');
  state.atomic(file,before);
  return {root,file,before,after,journal};
}

test('one writer at a time, no lock left after throw, foreign lock data preserved', t=>{
  const {root} = setup(t);
  const lock = path.join(root,'.writer');
  state.withLock(root,()=>{
    assert.throws(()=>state.withLock(root,()=>assert.fail('second writer ran')),/正在使用/);
    assert.equal(fs.readdirSync(lock).length,1);
  });
  assert.throws(()=>state.withLock(root,()=>{throw Error('cancel');}),/cancel/);
  assert.equal(fs.existsSync(lock),false);
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock,'personal.txt'),'keep');
  assert.throws(()=>state.withLock(root,()=>false),/Unknown/);
  assert.equal(fs.readFileSync(path.join(lock,'personal.txt'),'utf8'),'keep');
});

test('a crashed owner leaves a reclaimable ticket', t=>{
  const {root} = setup(t);
  const lock = path.join(root,'.writer');
  fs.mkdirSync(lock);
  const dead = require('node:child_process').spawnSync(process.execPath,['--version'],{windowsHide:true});
  assert.equal(dead.status,0);
  fs.writeFileSync(path.join(lock,dead.pid+'.'+randomUUID()),'');
  assert.equal(state.withLock(root,()=>true),true);
  assert.equal(fs.existsSync(lock),false);
});

test('activation refuses stale state, rolls back shortcut on failure and commits together', t=>{
  const {root,before,after} = setup(t);
  let target = before.active;
  const apply = (_,s) => { target = s.active; };
  state.withLock(root,()=>{
    assert.throws(()=>state.commit(root,after,before,apply),/changed/);
    assert.throws(()=>state.commit(root,before,after,(_,s)=>{
      target = s.active;
      if (target===after.active) throw Error('interrupted');
    }),/interrupted/);
    assert.equal(target,before.active);
    assert.deepEqual(state.readState(root),before);
    assert.equal(state.recover(root,apply),false);
    state.commit(root,before,after,apply);
    assert.equal(target,after.active);
    assert.deepEqual(state.readState(root),after);
  });
});

test('replay follows the committed installation only and refuses unrecognized journals', t=>{
  const {root,file,journal,before,after} = setup(t);
  const pending = state.journalFile(root);
  const seen = [];
  const apply = (_,s)=>seen.push(s.active);
  for (const record of [before,after]) {
    state.atomic(pending,journal);
    state.atomic(file,record);
    assert.equal(state.recover(root,apply),true);
    assert.equal(state.recover(root,apply),false);
  }
  assert.deepEqual(seen,[before.active,after.active]);
  state.atomic(pending,journal);
  state.atomic(file,{...before,active:randomUUID()});
  assert.throws(()=>state.recover(root,apply),/changed/);
  state.atomic(pending,{...journal,after:{...after,icon:'../my.ico'}});
  assert.throws(()=>state.recover(root,apply),/Invalid/);
  assert.equal(seen.length,2);
  assert.ok(fs.existsSync(pending));
});

test('journal survives failed rollback and diagnosis refuses to repair it implicitly', t=>{
  const {root,before,after} = setup(t);
  assert.throws(()=>state.commit(root,before,after,()=>{throw Error('link locked');}),/locked/);
  assert.ok(fs.existsSync(state.journalFile(root)));
  assert.deepEqual(state.readState(root),before);
  assert.equal(state.recover(root,(_,s)=>assert.deepEqual(s,before)),true);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
});

test('Windows shortcut journal cleanup failure leaves an authoritative state that can be recovered',t=>{
  const {root,before,after} = setup(t);
  const applied=[];
  const apply=(_,record)=>applied.push(record.active);
  const committed={...after,operation:randomUUID()};
  const result=state.commit(root,before,committed,apply,()=>{throw Error('locked');});
  assert.equal(result.cleanupPending,true);
  assert.equal(state.readState(root).operation,committed.operation);
  assert.ok(fs.existsSync(state.journalFile(root)));
  assert.equal(state.recover(root,apply),true);
  assert.deepEqual(applied,[after.active,after.active]);
  assert.deepEqual(state.readState(root),committed);
});
test('Windows cold worker reserves the rollback version until window observation ends',t=>{
  const {root,before,after}=setup(t);
  const id=state.reserveSwitch(root,before.active,after.active);
  assert.equal(state.checkSwitch(root,id).to,after.active);
  assert.throws(()=>state.checkSwitch(root),/正在切换/);
  assert.throws(()=>state.reserveSwitch(root,before.active,after.active),/正在切换/);
  assert.throws(()=>state.releaseSwitch(root,randomUUID()),/正在切换/);
  state.releaseSwitch(root,id);
  assert.equal(state.checkSwitch(root),null);
  assert.throws(()=>state.checkSwitch(root,id),/Missing/);
});

test('Windows checks desktop ownership before journaling and rechecks the old signature on failed activation',t=>{
  const {root,before,after}=setup(t);
  const {commitShortcut}=require('../windows/deploy');
  const seen=[];
  const check=(_root,id,identity)=>seen.push([id,identity]);
  assert.throws(()=>commitShortcut(root,before,after,'new',{check,apply:(_,record,mode)=>{
    assert.equal(mode,'preflight');
    assert.deepEqual(record,before);
    throw Error('foreign shortcut');
  }}),/foreign/);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
  assert.deepEqual(seen,[]);
  let applied=before.active;
  assert.throws(()=>commitShortcut(root,before,after,'new',{check,apply:(_,record,mode)=>{
    if (mode==='preflight') return;
    if (mode===true) { if (applied!==record.active) throw Error('mismatch'); return; }
    applied=record.active;
    if (applied===after.active) throw Error('interrupted after replace');
  }}),/after replace/);
  assert.deepEqual(seen,[[after.active,'new'],[before.active,undefined]]);
  assert.equal(applied,before.active);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
  assert.deepEqual(state.readState(root),before);
});

test('Windows does not rewrite an unchanged shortcut when the replacement fails before writing',t=>{
  const {root,before,after}=setup(t);
  const {commitShortcut}=require('../windows/deploy');
  const calls=[];
  const apply=(_,record,mode)=>{
    calls.push([record.active,mode]);
    if (!mode) throw Error('locked');
  };
  assert.throws(()=>commitShortcut(root,before,after,null,{apply,check(){}}),/locked/);
  assert.deepEqual(calls,[[before.active,'preflight'],[after.active,undefined],[before.active,true]]);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
});

test('Windows interrupted activation preserves prior link absence only before state commit',t=>{
  const {root,file,before,after,journal}=setup(t);
  const pending=state.journalFile(root);
  state.atomic(pending,{...journal,absentBefore:'yes'});
  assert.throws(()=>state.recover(root,()=>assert.fail('corrupt link snapshot')),/Unknown/);
  for (const installed of [before,after]) {
    state.atomic(file,installed);
    state.atomic(pending,{...journal,absentBefore:true});
    let called=false;
    assert.equal(state.recover(root,(_,record,undoCreation)=>{
      called=true;
      assert.deepEqual(record,installed);
      assert.deepEqual(undoCreation,installed===before ? after : undefined);
    }),true);
    assert.equal(called,true);
    assert.equal(fs.existsSync(pending),false);
    assert.deepEqual(state.readState(root),installed);
  }
});

test('Windows failed launch restores the complete pre-switch state and preserves an older rollback target',t=>{
  const {root,file,before,after}=setup(t);
  const old={...before,previous:randomUUID(),operation:randomUUID(),icon:'b'.repeat(64)+'.ico'};
  state.atomic(file,old);
  const op=state.reserveSwitch(root,old.active,after.active,'1'.repeat(64));
  const row=state.checkSwitch(root,op);
  assert.deepEqual(row.before,old);
  const moved=state.switchTarget(row,old,row.to);
  assert.equal(moved.active,row.to);
  assert.equal(moved.previous,row.from);
  assert.equal(moved.operation,op);
  assert.throws(()=>state.switchTarget(row,{...moved,operation:randomUUID()},row.from),/changed/);
  assert.throws(()=>state.switchTarget(row,{...moved,previous:old.previous},row.from),/changed/);
  state.commit(root,old,moved,()=>{});
  const restored=state.switchTarget(row,moved,row.from);
  state.commit(root,moved,restored,()=>{});
  assert.deepEqual(state.readState(root),old);
  assert.equal(state.releaseSwitch(root,op,r=>require('../windows/publication').finishSwitch(root,r)),true);
  assert.equal(state.readState(root).previous,old.previous);
});

test('Windows cold update and failure recovery never re-create a user-deleted shortcut',t=>{
  const {root,before,after}=setup(t);
  const {commitShortcut,recoverSwitch}=require('../windows/deploy');
  const identity='b'.repeat(64);
  state.reserveSwitch(root,before.active,after.active,identity);
  const row=state.readSwitch(root);
  const moved=state.switchedState(row);
  let checks=0;
  const deps={cold:true,check(){checks++;},apply(_,record,mode) {
    if (mode==='preflight') return 'absent';
    assert.equal(mode,true);
    assert.equal(record.active,null);
  }};
  const change=(a,b)=>state.withLock(root,()=>commitShortcut(root,a,b,null,deps));
  change(before,moved);
  assert.deepEqual(state.readState(root),moved);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
  change(moved,before);
  assert.deepEqual(state.readState(root),before);
  change(before,moved);
  assert.equal(state.withLock(root,()=>recoverSwitch(root,{
    ...deps,alive:()=>false,observe:()=>({count:0}),
  })),true);
  assert.equal(checks,4);
  assert.deepEqual(state.readState(root),before);
  assert.equal(state.readSwitch(root),null);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
});

test('Windows explicit recovery requires a stopped worker, idle builds and the recorded operation',t=>{
  const {root,file,before,after}=setup(t);
  const {recoverSwitch}=require('../windows/deploy');
  const old={...before,previous:randomUUID()};
  state.atomic(file,old);
  const origin='a'.repeat(64);
  const op=state.reserveSwitch(root,old.active,after.active,origin);
  const row=state.readSwitch(root);
  const changed=state.switchedState(row);
  state.atomic(file,changed);
  assert.equal(state.releaseSwitch(root,op,r=>require('../windows/publication').finishSwitch(root,r)),false);
  const calls=[];
  const deps={alive:()=>false,observe:()=>({count:0}),apply:()=>{},
    check:(_root,id,identity)=>calls.push([id,identity])};
  const restore=(opts={})=>state.withLock(root,()=>recoverSwitch(root,{...deps,...opts}));
  assert.throws(()=>restore({alive:()=>true}),/正在切换/);
  assert.throws(()=>restore({observe:()=>({count:1})}),/正常退出/);
  state.atomic(file,{...changed,operation:randomUUID()});
  assert.throws(()=>restore(),/changed/);
  state.atomic(file,changed);
  state.atomic(path.join(root,'switch-result.json'),{
    marker:state.marker,operation:randomUUID(),from:old.active,to:after.active,ok:true,reason:'ready',
  });
  assert.throws(()=>restore({check:()=>{throw Error('changed build');}}),/changed build/);
  assert.ok(state.readSwitch(root));
  assert.equal(restore(),true);
  assert.deepEqual(calls,[[old.active,origin]]);
  assert.deepEqual(state.readState(root),old);
  assert.equal(state.readSwitch(root),null);
  assert.equal(restore(),false);
});

test('Windows concurrent switch and shortcut journals recover a pinned origin even when the unconfirmed candidate is damaged',t=>{
  const {root,file,before,after}=setup(t);
  const {recoverSwitch}=require('../windows/deploy');
  const original={...before,previous:randomUUID(),operation:randomUUID()};
  const identity='4'.repeat(64);
  state.atomic(file,original);
  state.reserveSwitch(root,original.active,after.active,identity);
  const row=state.readSwitch(root);
  const moved=state.switchedState(row);
  const pending=state.journalFile(root);
  const journal={marker:state.marker,kind:'shortcut',before:original,after:moved};
  state.atomic(file,moved);
  let link=moved.active;
  const attempts=[];
  const restore=(overrides={})=>state.withLock(root,()=>recoverSwitch(root,{
    alive:()=>false,observe:()=>({count:0}),
    check:(_,id,pin)=>{
      attempts.push([id,pin]);
      if (id===moved.active) throw Error('damaged candidate');
      assert.equal(pin,identity);
    },
    apply:(_,record,mode)=>{
      if (mode==='preflight') {
        if (record.active!==link) throw Error('foreign link');
      } else link=record.active;
    },
    ...overrides,
  }));
  for (const other of [null,{...journal,before:{...original,previous:randomUUID()}},
    {...journal,after:{...moved,operation:randomUUID()}}]) {
    state.atomic(pending,other);
    assert.throws(()=>restore(),/Unrelated/);
    assert.deepEqual(state.readJson(pending),other);
  }
  assert.deepEqual(attempts,[]);
  state.atomic(pending,journal);
  link=randomUUID();
  assert.throws(()=>restore(),/foreign link/);
  link=moved.active;
  assert.throws(()=>restore({check(){throw Error('origin changed');}}),/origin changed/);
  assert.throws(()=>restore({apply:(_,record,mode)=>{
    if (!mode) {link=record.active;throw Error('interrupted again');}
  }}),/interrupted again/);
  assert.equal(link,original.active);
  assert.deepEqual(state.readState(root),moved);
  assert.deepEqual(state.readJson(pending),journal);
  assert.deepEqual(state.readSwitch(root),row);
  assert.equal(restore(),true);
  assert.ok(attempts.length>0);
  for (const attempt of attempts) assert.deepEqual(attempt,[original.active,identity]);
  assert.equal(link,original.active);
  assert.deepEqual(state.readState(root),original);
  assert.equal(fs.existsSync(pending),false);
  assert.equal(state.readSwitch(root),null);
  assert.equal(state.readJson(path.join(root,'switch-result.json')).recovery,'restored');
  assert.equal(restore(),false);
});

test('Windows confirmed switch with leftover activation journal still verifies the actual destination',t=>{
  const {root,file,before,after}=setup(t);
  const {recoverSwitch}=require('../windows/deploy');
  const operation=state.reserveSwitch(root,before.active,after.active,'5'.repeat(64));
  const row=state.readSwitch(root);
  const moved=state.switchedState(row);
  state.atomic(file,moved);
  state.atomic(state.journalFile(root),{marker:state.marker,kind:'shortcut',before,after:moved});
  state.atomic(path.join(root,'switch-result.json'),{
    marker:state.marker,operation,from:row.from,to:row.to,ok:true,reason:'ready',
  });
  const verified=[];
  const restore=()=>state.withLock(root,()=>recoverSwitch(root,{
    alive:()=>false,observe:()=>({count:0}),
    check:(_,id)=>verified.push(id),apply:(_,record)=>assert.deepEqual(record,moved),
  }));
  assert.equal(restore(),true);
  assert.deepEqual(verified,[moved.active]);
  assert.deepEqual(state.readState(root),moved);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
});

test('Activation waits for shortcut readback and retains recovery evidence if the restored link also differs',t=>{
  const {root,before,after}=setup(t);
  const {commitShortcut}=require('../windows/deploy');
  const writes=[];
  let actual=before.active,failRestore=false;
  const apply=(_,record,mode)=>{
    if (mode==='preflight') return;
    if (mode===true) {
      assert.deepEqual(state.readState(root),before);
      if (actual!==record.active) throw Error('shortcut readback mismatch');
      return;
    }
    writes.push(record.active);
    actual=record.active===after.active || failRestore ? 'different' : record.active;
  };
  const attempt=()=>commitShortcut(root,before,after,null,{apply,check(){}});
  assert.throws(attempt,/readback mismatch/);
  assert.deepEqual(writes,[after.active,before.active]);
  assert.deepEqual(state.readState(root),before);
  assert.equal(actual,before.active);
  assert.equal(fs.existsSync(state.journalFile(root)),false);
  failRestore=true;
  assert.throws(attempt,/readback mismatch/);
  assert.deepEqual(state.readState(root),before);
  assert.deepEqual(state.readJson(state.journalFile(root)).before,before);
});

test('Windows staged setup accepts an explicit empty slot on first install and a fresh operation on reinstall',()=>{
  const marker=state.marker,id=randomUUID(),pointer={base:null,id};
  const initial={marker,active:null,previous:null};
  const first={marker,id,stagedFor:null,stageOperation:null};
  assert.equal(state.currentStage(initial,pointer,first),true);
  const removed={...initial,previous:randomUUID(),operation:randomUUID()};
  const fresh={...first,stageOperation:removed.operation};
  assert.equal(state.currentStage(removed,pointer,fresh),true);
  assert.equal(state.currentStage(removed,pointer,first),false);
  assert.equal(state.currentStage(initial,pointer,fresh),false);
  assert.equal(state.currentStage(null,pointer,first),false);
  assert.equal(state.currentStage({marker},{id},first),false);
  assert.equal(state.currentStage(initial,{id,base:randomUUID()},first),false);
  assert.equal(state.currentStage(initial,pointer,{...first,id:randomUUID()}),false);
});
