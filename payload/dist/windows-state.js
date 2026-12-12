'use strict';

// The installer and the running client share a single, per-installation writer.
// A lock is a non-empty directory published by rename. Only the holder's
// unique entry may be removed. A dead writer leaves a recoverable journal.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const {assertNotOfficialAntigravityApp} = require('./asar-engine');
const marker = 'hakimi-windows-x64-v1';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

function guard(file) {
  assertNotOfficialAntigravityApp(file,'manage Windows installation');
  for (let p=path.resolve(file); ; p=path.dirname(p)) {
    const st = fs.lstatSync(p,{throwIfNoEntry:false});
    if (st?.isSymbolicLink()) throw Error('Linked installation path rejected');
    if (p===path.dirname(p)) break;
  }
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
      [data.active,data.previous].some(id=> id != null && (typeof id!=='string' || !uuid.test(id))) ||
      (data.icon!=null && (typeof data.icon!=='string' || !/^[a-f0-9]{64}\.ico$/.test(data.icon)))) {
    throw Error('Invalid Windows installation state');
  }
  return data;
}
function readState(root) {
  return stateRecord(readJson(path.join(root,'installation.json')));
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
function withLock(root,work) {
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

function journalFile(root) { return path.join(root,'activation.json'); }
function recover(root,apply) {
  const file = journalFile(root);
  if (!regular(file)) return false;
  const journal = readJson(file);
  if (journal.marker!==marker || journal.kind!=='shortcut') throw Error('Unknown activation journal');
  const current = readState(root);
  const before = stateRecord(journal.before), after = stateRecord(journal.after);
  if (![before,after].some(snapshot=>isDeepStrictEqual(snapshot,current))) {
    throw Error('State changed during interrupted activation');
  }
  // Only the committed installation record is authoritative. Never copy a
  // path out of a journal into a shortcut.
  apply(root,current);
  fs.unlinkSync(file);
  return true;
}
function commit(root,before,after,apply) {
  const file = journalFile(root);
  if (regular(file)) throw Error('需要先恢复上次安装');
  if (!isDeepStrictEqual(readState(root),stateRecord(before))) throw Error('Active version changed');
  stateRecord(after);
  atomic(file,{marker,kind:'shortcut',before,after});
  try {
    apply(root,after);
    atomic(path.join(root,'installation.json'),after);
  } catch (error) {
    // If undoing the shortcut fails, leave the journal for explicit recovery.
    try { recover(root,apply); } catch {}
    throw error;
  }
  fs.unlinkSync(file);
}
module.exports = {marker,uuid,guard,regular,atomic,readJson,readState,alive,withLock,recover,commit,journalFile};
