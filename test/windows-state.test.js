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
