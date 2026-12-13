'use strict';
const path = require('node:path');
const {spawn} = require('node:child_process');
const {main,verifyForActivation,versionPath,removeBuild} = require('./deploy');
const {outgoingRollback,retireRollback,finishSwitch} = require('./publication');
const {isDeepStrictEqual} = require('node:util');
const {guard,withLock,regular,journalFile,readState,currentStage,readJson,atomic,marker,uuid,alive,reserveSwitch,releaseSwitch,checkSwitch,switchedState} = require('../payload/dist/windows-state');
const {observe,startIfIdle} = require('./observe');

const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
async function waitForWindow(probe,{now=Date.now,delay=pause,timeout=45000,stable=5000}={}) {
  const start = now();
  let since = null;
  while (now()-start<timeout) {
    const {running,responding} = probe();
    if (!running) throw Error('early_exit');
    if (!responding) since = null;
    else if (since===null) since = now();
    else if (now()-since>=stable) return;
    await delay(750);
  }
  throw Error('no_window');
}
async function waitForExit(closed,{now=Date.now,delay=pause,timeout=90000}={}) {
  const start = now();
  while (!closed()) {
    if (now()-start>=timeout) throw Error('exit_timeout');
    await delay(500);
  }
}

// The order of operations is kept free of Electron and OS dependencies so
// cancellation, early exit and a still-running faulty version can be simulated.
async function transition({from,to,verifyPair,requestExit,waitClosed,activate,launch,active,empty,save,committed=()=>false}) {
  function change(before,after,staged) {
    try { activate(before,after,staged); }
    catch (error) {
      // A post-commit cleanup failure can outlive the writer. Only recognize
      // this helper's durable transaction, never a competing activation.
      if (!committed(before,after)) throw error;
    }
  }
  let phase = 'preflight', exited = false, activated = false;
  try {
    verifyPair();
    phase = 'handshake';
    await requestExit();
    phase = 'exit_timeout';
    await waitClosed();
    exited = true;
    phase = 'activate';
    save({ok:null,reason:'switching'});
    change(from,to,true);
    activated = true;
    phase = 'launch';
    await launch(to);
    return {ok:true,reason:'ready'};
  } catch (error) {
    if (phase==='launch' && ['early_exit','no_window'].includes(error.message)) phase=error.message;
    const failed = {ok:false,reason:phase,recovery:'unchanged'};
    if (!exited) return failed;
    try {
      if (activated && active()===to) change(to,from,false);
      if (active()!==from) return {...failed,recovery:'state_changed'};
      // A non-responding process may still own the profile. Never launch a
      // second instance over it or force-close a window on someone's behalf.
      if (!empty(to) || !empty(from)) return {...failed,recovery:'close_first'};
      await launch(from);
      return {...failed,recovery:'restored'};
    } catch { return {...failed,recovery:'manual'}; }
  }
}
function requestExit() {
  if (!process.connected || !process.send) throw Error('Updater IPC required');
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(Error('No acknowledgement')),30000);
    const onMessage = message=>finish(message?.type==='continue' ? null : Error('Cancelled'));
    const disconnected = ()=>finish(Error('Parent disconnected'));
    function finish(error) {
      clearTimeout(timer);
      process.off('disconnect',disconnected);
      process.off('message',onMessage);
      if (process.connected) process.disconnect();
      if (error) reject(error);
      else resolve();
    }
    process.once('message',onMessage);
    process.once('disconnect',disconnected);
    process.send({type:'prepared'});
  });
}

// Hold the writer through the last identity check and process creation.
// Window observation must not keep a writer locked across an async wait.
async function launchVerified(root,id,identity,{switchId,expectedRecord,start=spawn}={}) {
  if (process.platform!=='win32' || typeof identity!=='string' || !/^[a-f0-9]{64}$/.test(identity)) {
    throw Error('Invalid launch identity');
  }
  const cwd=versionPath(root,id);
  const profile=path.join(process.env.LOCALAPPDATA,'HakimiProfile');
  guard(profile);
  const proc=withLock(root,()=>{
    checkSwitch(root,switchId);
    const current=readState(root);
    if (current.active!==id || expectedRecord && !isDeepStrictEqual(current,expectedRecord)) {
      throw Error('Installation selection changed');
    }
    if (!switchId && regular(journalFile(root))) throw Error('Unfinished activation, run recover first');
    verifyForActivation(root,id,identity);
    const child=startIfIdle(root,()=>start(path.join(cwd,'Antigravity.exe'),['--user-data-dir='+profile],{
      cwd,detached:true,stdio:'ignore',shell:false,
    }));
    // In case releasing the lock itself fails, never leave an unhandled
    // async error or a child keeping the helper alive.
    child.once('error',()=>{});
    child.unref();
    return child;
  });
  await new Promise((resolve,reject)=>{proc.once('spawn',resolve);proc.once('error',reject);});
  await waitForWindow(()=>{
    if (proc.exitCode!==null || !alive(proc.pid)) return {running:false};
    return {running:true,responding:observe(cwd,proc.pid).responding};
  });
}

async function switchBuild(root,from,to,pid,originIdentity,targetIdentity) {
  if (process.platform!=='win32' || !process.connected || !Number.isSafeInteger(pid) || pid<1 ||
      from===to || !uuid.test(from) || !uuid.test(to) ||
      ![originIdentity,targetIdentity].every(v=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v))) throw Error('Invalid switch');
  const expected = id=>id===from ? originIdentity : targetIdentity;
  guard(root);
  const dir = id=>versionPath(root,id);
  const active = ()=>readState(root).active;
  const save = result=>atomic(path.join(root,'switch-result.json'),{
    marker,from,to,operation:switchId,...result,prior:result.ok===true ? prior : null,at:new Date().toISOString(),
  });
  const empty = id=>observe(dir(id)).count===0;
  const launch = id=>launchVerified(root,id,expected(id),{switchId});
  const switchId=reserveSwitch(root,from,to,originIdentity);
  let prior=null,result=null;
  try {
    // Unknown, manual and damaged rollback copies must survive a later upgrade.
    try { prior=outgoingRollback(root,switchId); } catch {}
    result = await transition({
      from,to,active,save,empty,launch,requestExit,
      committed(before,after) {
        const row=checkSwitch(root,switchId);
        return isDeepStrictEqual(readState(root),after===to ? switchedState(row) : row.before);
      },
      verifyPair() {
        const pending = readJson(path.join(root,'staged.json'));
        if (active()!==from || pending.base!==from || pending.id!==to || !alive(pid)) throw Error('Changed versions');
        verifyForActivation(root,from,expected(from));
        const target=verifyForActivation(root,to,expected(to));
        if (!currentStage(readState(root),pending,target)) throw Error('Staged operation changed');
        if (!empty(to)) throw Error('Target in use');
      },
      waitClosed:()=>waitForExit(()=>!alive(pid) && empty(from)),
      activate:(old,id,staged)=>main('activate',id,{switchId,expectedActive:old,expectedStage:staged ? id : null,expectedIdentity:expected(id)}),
    });
    save(result);
    return result;
  } finally {
    // If the shortcut moved but launch was never confirmed, keep the
    // reservation for explicit recovery after both versions are closed.
    releaseSwitch(root,switchId,row=>finishSwitch(root,row));
    // Cleanup can fail independently of the already committed launch.
    try { retireRollback(root,prior,result,removeBuild); } catch {}
  }
}
if (require.main===module) {
  const root=path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  const [from,to,pid,origin,target]=process.argv.slice(2);
  switchBuild(root,from,to,Number(pid),origin,target).then(result=>{
    if (!result.ok) process.exitCode=1;
  },()=>{process.exitCode=1;}).finally(()=>{
    if (process.connected) process.disconnect();
  });
}
module.exports = {switchBuild,launchVerified,transition,waitForWindow,waitForExit};
