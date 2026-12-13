'use strict';

// The installer and the running client share a single, per-installation writer.
// A lock is a non-empty directory published by rename. Only the holder's
// unique entry may be removed. A dead writer leaves a recoverable journal.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const {matchesOfficialBundlePath,assertNotOfficialAntigravityApp} = require('./asar-engine');
const marker = 'hakimi-windows-x64-v1';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

function guard(file) {
  // Reject known official names lexically before any filesystem operation.
  // Check the ancestry before doing the additional real-path comparison.
  if (matchesOfficialBundlePath(file)) throw Error('Refusing to manage an official Antigravity path');
  require('./windows-local').inspectLocal(file);
  assertNotOfficialAntigravityApp(file,'manage Windows installation');
}
function regular(file) {
  guard(file);
  const st = fs.lstatSync(file,{throwIfNoEntry:false});
  if (st && (!st.isFile() || st.nlink!==1)) throw Error('Expected a single managed file');
  return st;
}
function readJson(file) {
  const stat = regular(file);
  if (!stat || stat.size>1024*1024) throw Error('Missing or oversized installation record');
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function atomic(file,data) {
  regular(file);
  const temp = file+'.'+randomUUID();
  let created = false;
  try {
    fs.writeFileSync(temp,JSON.stringify(data,null,2),{flag:'wx',flush:true});
    created = true;
    fs.renameSync(temp,file);
    created = false;
  } finally {
    if (created) fs.unlinkSync(temp);
  }
}
function stateRecord(data) {
  if (data?.marker!==marker || !Object.hasOwn(data,'active') ||
      (data.operation!=null && (typeof data.operation!=='string' || !uuid.test(data.operation))) ||
      [data.active,data.previous].some(id=> id != null && (typeof id!=='string' || !uuid.test(id))) ||
      (data.icon!=null && (typeof data.icon!=='string' || !/^[a-f0-9]{64}\.ico$/.test(data.icon)))) {
    throw Error('Invalid Windows installation state');
  }
  return data;
}
function readState(root) {
  return stateRecord(readJson(path.join(root,'installation.json')));
}
// Rollback can reactivate the same UUID under a new operation. A locked
// staged.json must never make the consumed candidate eligible a second time.
// Legacy records without an operation can only match a legacy installation.
function currentStage(installed,pointer,build) {
  // A first installation and a reinstall after removal both stage against
  // an explicitly empty slot. A missing record is never an empty slot.
  return Boolean(installed?.marker===marker && (installed.active===null ||
      (typeof installed.active==='string' && uuid.test(installed.active))) &&
    pointer?.base===installed.active && build?.marker===marker &&
    typeof build.id==='string' && uuid.test(build.id) && build.id===pointer.id && build.id!==installed.active &&
    (build.stagedFor==null || build.stagedFor===installed.active) &&
    (build.stageOperation ?? null)===(installed.operation ?? null));
}
function alive(pid) {
  if (!Number.isSafeInteger(pid) || pid<1 || pid>0x7fffffff) throw Error('Invalid owner');
  try { process.kill(pid,0); return true; }
  catch (e) { if (e.code==='ESRCH') return false; throw e; }
}
function discardStale(dir) {
  guard(dir);
  const names = fs.readdirSync(dir);
  if (names.length>1) throw Error('Unknown writer lock');
  if (names.length) {
    const [pid,id,...extra] = names[0].split('.');
    if (!/^[1-9]\d*$/.test(pid) || !uuid.test(id) || extra.length) throw Error('Unknown writer lock');
    const ticket = path.join(dir,names[0]);
    if (regular(ticket)?.size!==0 || alive(Number(pid))) throw Error('安装目录正在使用，请稍后重试');
    fs.unlinkSync(ticket);
  }
  // If another writer won the race its ticket prevents rmdir.
  fs.rmdirSync(dir);
}
function removalEntries(root) {
  guard(root);
  return fs.readdirSync(root).filter(name=>name.startsWith('.removal-') && name.endsWith('.json'))
    .map(name=>name.slice('.removal-'.length,-5)).filter(id=>uuid.test(id));
}
// A move remains reversible until the detached record is durable. Its
// references may already have been cleared. Guard every writer, including
// the in-app icon action and the cold switch reservation, under one lock.
function checkRemovals(root,restoreRemoval) {
  for (const id of removalEntries(root)) {
    const file=path.join(root,'.removal-'+id+'.json');
    let row;
    try {
      const stat=regular(file);
      if (!stat || stat.size>32*1024*1024) continue;
      row=JSON.parse(fs.readFileSync(file,'utf8'));
    } catch (error) {
      // Do not claim unrelated malformed files. I/O errors on a potentially
      // valid record must be resolved before moving any more versions.
      if (error instanceof SyntaxError) continue;
      throw error;
    }
    if (row?.marker!==marker || row.id!==id || !['moving','restoring'].includes(row.phase)) continue;
    if (!restoreRemoval || restoreRemoval(root,id)!=='restored' || regular(file)) {
      throw Error('Unfinished version move, run recover first');
    }
  }
}
function withLock(root,work,{restoreRemoval}={}) {
  const lock = path.join(root,'.writer');
  const candidate = path.join(root,'.writer-'+randomUUID());
  const ticket = process.pid+'.'+randomUUID();
  guard(lock);
  guard(candidate);
  fs.mkdirSync(candidate);
  let acquired = false, created = false;
  try {
    fs.writeFileSync(path.join(candidate,ticket),'',{flag:'wx'});
    created = true;
    try { fs.renameSync(candidate,lock); }
    catch (error) {
      if (!['EPERM','EACCES','EEXIST','ENOTEMPTY'].includes(error.code) || !fs.existsSync(lock)) throw error;
      discardStale(lock);
      fs.renameSync(candidate,lock);
    }
    acquired = true;
    checkRemovals(root,restoreRemoval);
    const value = work();
    if (value && typeof value.then==='function') throw Error('Installation mutation must be synchronous');
    return value;
  } finally {
    const owned = acquired ? lock : candidate;
    guard(owned);
    if (created) fs.unlinkSync(path.join(owned,ticket));
    fs.rmdirSync(owned);
  }
}

// The cold worker releases the short writer lock during normal shutdown and
// window observation. Reserve both installations across this longer interval.
function switchFile(root) { return path.join(root,'switch-operation.json'); }
function readSwitch(root) {
  const file=switchFile(root);
  if (!regular(file)) return null;
  const row=readJson(file);
  if (row.marker!==marker || ![row.operation,row.from,row.to].every(v=>typeof v==='string' && uuid.test(v)) ||
      row.from===row.to || !Number.isSafeInteger(row.pid) || row.pid<1 ||
      (Object.hasOwn(row,'before') && stateRecord(row.before).active!==row.from) ||
      (row.originIdentity!=null && (typeof row.originIdentity!=='string' || !/^[a-f0-9]{64}$/.test(row.originIdentity)))) throw Error('Invalid switch reservation');
  return row;
}
function switchedState(row) {
  if (!row.before || row.before.active!==row.from) throw Error('Missing pre-switch state');
  return stateRecord({...row.before,active:row.to,previous:row.from,operation:row.operation});
}
function switchTarget(row,old,id) {
  const moved=switchedState(row);
  if (id===row.to && isDeepStrictEqual(old,row.before)) return moved;
  if (id===row.from && isDeepStrictEqual(old,moved)) return {...row.before};
  throw Error('Switch state changed');
}
function checkSwitch(root,operation) {
  const row=readSwitch(root);
  if (!row) {
    if (operation) throw Error('Missing switch reservation');
    return null;
  }
  if (operation && operation===row.operation && row.pid===process.pid) return row;
  if (alive(row.pid)) throw Error('安装版本正在切换，请稍后再试');
  if (operation) throw Error('Switch reservation changed');
  if (row.before && !isDeepStrictEqual(readState(root),row.before)) {
    throw Error('上次切换中断，请正常退出后运行 recover');
  }
  fs.unlinkSync(switchFile(root));
  return null;
}
function reserveSwitch(root,from,to,originIdentity=null) {
  return withLock(root,()=>{
    checkSwitch(root);
    const before=readState(root);
    if (![from,to].every(v=>typeof v==='string' && uuid.test(v)) ||
        from===to || before.active!==from ||
        (originIdentity!==null && (typeof originIdentity!=='string' || !/^[a-f0-9]{64}$/.test(originIdentity)))) {
      throw Error('Active version changed');
    }
    const operation=randomUUID();
    atomic(switchFile(root),{marker,operation,from,to,pid:process.pid,before,originIdentity});
    return operation;
  });
}
function releaseSwitch(root,operation,finish) {
  return withLock(root,()=>{
    const row=operation && checkSwitch(root,operation);
    if (!row) throw Error('Unknown switch reservation');
    if (finish && finish(row)===false) return false;
    fs.unlinkSync(switchFile(root));
    return true;
  });
}

function journalFile(root) { return path.join(root,'activation.json'); }
function recover(root,apply) {
  const file = journalFile(root);
  if (!regular(file)) return false;
  const journal = readJson(file);
  if (journal.marker!==marker || journal.kind!=='shortcut' ||
      (Object.hasOwn(journal,'absentBefore') && journal.absentBefore!==true)) throw Error('Unknown activation journal');
  const current = readState(root);
  const before = stateRecord(journal.before), after = stateRecord(journal.after);
  if (![before,after].some(snapshot=>isDeepStrictEqual(snapshot,current))) {
    throw Error('State changed during interrupted activation');
  }
  // Only the committed installation record is authoritative. Never copy a
  // path out of a journal into a shortcut.
  const undoCreation=journal.absentBefore===true && isDeepStrictEqual(before,current);
  apply(root,current,undoCreation ? after : undefined);
  fs.unlinkSync(file);
  return true;
}
function commit(root,before,after,apply,cleanup=fs.unlinkSync,absentBefore=false) {
  checkRemovals(root);
  const file = journalFile(root);
  if (regular(file)) throw Error('需要先恢复上次安装');
  if (!isDeepStrictEqual(readState(root),stateRecord(before))) throw Error('Active version changed');
  stateRecord(after);
  atomic(file,{marker,kind:'shortcut',before,after,...(absentBefore ? {absentBefore:true} : {})});
  try {
    apply(root,after);
    atomic(path.join(root,'installation.json'),after);
  } catch (error) {
    // If undoing the shortcut fails, leave the journal for explicit recovery.
    try { recover(root,apply); } catch {}
    throw error;
  }
  try { cleanup(file); }
  catch (error) {
    // The durable record and shortcut have both committed. Cleanup can be
    // retried by recover() without treating this as a failed activation.
    if (!isDeepStrictEqual(readState(root),after)) throw error;
    return {cleanupPending:true};
  }
  return {cleanupPending:false};
}
module.exports = {marker,uuid,guard,regular,atomic,readJson,stateRecord,readState,currentStage,alive,removalEntries,checkRemovals,withLock,recover,commit,journalFile,
  switchFile,checkSwitch,reserveSwitch,releaseSwitch,readSwitch,switchedState,switchTarget};
