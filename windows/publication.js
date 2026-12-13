'use strict';

// Runs under the installation writer lock. The only durable outcome is a
// staged candidate. Activation is a separate, explicit shortcut transaction.
const fs = require('node:fs');
const path = require('node:path');
const {isDeepStrictEqual} = require('node:util');
const state = require('../payload/dist/windows-state');
const {buildIdentity,treeDigest,receiptPath,writeReceipt,readBuild,moveExclusive} = require('../payload/dist/windows-integrity');
const {guard,regular,marker,uuid,readJson,atomic,readState} = state;
const file = root => path.join(root,'publication.json');
const pointer = root => path.join(root,'staged.json');
const isId = id => typeof id === 'string' && uuid.test(id);
const nullableId = id => id === null || isId(id);
const validStage = row => row && isId(row.id) && nullableId(row.base) && row.id!==row.base &&
  Object.keys(row).length===2;

function readStage(root) {
  const target=pointer(root);
  if (!regular(target)) return null;
  const row=readJson(target);
  if (!validStage(row)) throw Error('Unknown stage record');
  return row;
}

// Never unlink a newer or unrelated pointer. An activation is already
// committed by this point, so a sharing violation can be retried by recover.
function clearConsumed(root,installed) {
  if (!installed.active) return true;
  try {
    const staged=readStage(root);
    if (staged && staged.id===installed.active && staged.base===installed.previous) {
      if (!isDeepStrictEqual(readState(root),installed)) return false;
      fs.unlinkSync(pointer(root));
    }
    return true;
  } catch { return false; }
}

function begin(root,info) {
  const old=readState(root);
  const displaced=readStage(root);
  if (regular(file(root)) || info.marker!==marker || !isId(info.id) ||
      [old.active,old.previous,displaced?.id,displaced?.base].includes(info.id) ||
      regular(receiptPath(root,info.id))) throw Error('Publication conflict');
  const dest=path.join(root,info.id);
  guard(dest);
  if (fs.lstatSync(dest,{throwIfNoEntry:false})) throw Error('Existing candidate path');
  const record={marker,kind:'publication',id:info.id,identity:buildIdentity(info),
    base:old.active,previous:old.previous ?? null,displaced};
  atomic(file(root),record);
}

// Never trust a supplied filesystem path or a changed temporary directory.
// Recovery is idempotent across receipt creation, rename and pointer commit.
function resume(root,{verify,observe,onDisplaced,rename=fs.renameSync,save=atomic}) {
  if (!regular(file(root))) return null;
  const row=readJson(file(root));
  const old=readState(root);
  if (row.marker!==marker || row.kind!=='publication' || !isId(row.id) ||
      !nullableId(row.base) || row.base!==old.active || row.previous!==(old.previous ?? null) ||
      (row.displaced!==null && !validStage(row.displaced)) ||
      [old.active,old.previous,row.displaced?.id,row.displaced?.base].includes(row.id) ||
      typeof row.identity!=='string' || !/^[a-f0-9]{64}$/.test(row.identity) ||
      Object.keys(row).length!==7) throw Error('Unknown or stale publication');
  const {id,identity,base}=row;
  const target={id,base};
  const queued=readStage(root);
  const committed=isDeepStrictEqual(queued,target);
  if (!committed && !isDeepStrictEqual(queued,row.displaced)) throw Error('Stage changed during publication');
  const dir=path.join(root,'.stage-'+id);
  const dest=path.join(root,id);
  guard(dir);
  guard(dest);
  const tmp=fs.lstatSync(dir,{throwIfNoEntry:false});
  const final=fs.lstatSync(dest,{throwIfNoEntry:false});
  if (tmp ? !tmp.isDirectory() || final || committed : !final?.isDirectory()) {
    throw Error('Ambiguous publication paths');
  }
  if (tmp) {
    const data=readJson(path.join(dir,'hakimi-build.json'));
    if (data.marker!==marker || data.id!==id || buildIdentity(data)!==identity ||
        !data.tree || treeDigest(dir)!==data.tree) throw Error('Modified publication');
    const receipt=receiptPath(root,id);
    if (!regular(receipt)) writeReceipt(root,data);
    const stored=readJson(receipt);
    if (!isDeepStrictEqual(stored,{marker,id,sha256:identity})) throw Error('Unknown publication receipt');
    if (observe(dir).count!==0) throw Error('Candidate in use');
    guard(dest);
    rename(dir,dest);
  }
  const info=verify(root,id,identity);
  if (!committed) {
    if (!isDeepStrictEqual(readStage(root),queued) || !isDeepStrictEqual(readState(root),old)) {
      throw Error('Installation changed during publication');
    }
    save(pointer(root),target);
  }
  if (row.displaced) onDisplaced?.(root,row.displaced);
  fs.unlinkSync(file(root));
  return info;
}

// Explicit recovery for a damaged candidate. Keep its bytes, receipt and
// staged pointer unchanged. Detach only the recognized publication journal
// after the operator supplies its exact ID, under the same writer lock.
function isolate(root,id) {
  state.checkSwitch(root);
  if (!isId(id) || regular(state.journalFile(root))) throw Error('Cannot isolate this publication');
  const old=readState(root);
  const row=readJson(file(root));
  if (row.marker!==marker || row.kind!=='publication' || row.id!==id ||
      [old.active,old.previous].includes(id) || typeof row.identity!=='string' ||
      !/^[a-f0-9]{64}$/.test(row.identity)) throw Error('Cannot isolate this publication');
  const target=path.join(root,'.isolated-publication-'+id+'-'+require('node:crypto').randomUUID()+'.json');
  moveExclusive(file(root),target);
  return {isolated:id,record:path.basename(target)};
}

// A displaced background update is disposable. Manually prepared versions,
// unknown directories, the current version and rollback copies never are.
function retirementFile(root,id) {
  if (!isId(id)) throw Error('Invalid retirement ID');
  return path.join(root,'.superseded-'+id+'.json');
}
function remember(root,displaced,expected) {
  if (!validStage(displaced) || !displaced.base) return false;
  const {base,id}=displaced;
  const old=readState(root);
  if ([old.active,old.previous].includes(id)) return false;
  let info;
  try { info=readBuild(root,id,expected); }
  catch (error) {
    if (error.code && error.code!=='ENOENT') throw error;
    return false; // Missing, manual or changed builds cannot be claimed.
  }
  if (info.stagedFor!==base) return false;
  const record={marker,id,base,identity:buildIdentity(info)};
  const ticket=retirementFile(root,id);
  if (regular(ticket)) {
    if (!isDeepStrictEqual(readJson(ticket),record)) throw Error('Unknown retirement record');
  } else {
    atomic(ticket,record);
  }
  return true;
}

// Pin the outgoing rollback version while this process owns the switch.
function outgoingRollback(root,operation) {
  const reservation=state.checkSwitch(root,operation);
  if (!reservation) return null;
  const {from,to}=reservation;
  const {active,previous:id}=readState(root);
  if (active!==from || !isId(id) || id===from || id===to) return null;
  const info=readBuild(root,id);
  if (!isId(info.stagedFor) || info.stagedFor===id) return null;
  return {operation,from,to,id,base:info.stagedFor,identity:buildIdentity(info)};
}

// Called with the writer lock, before removing the durable reservation. A
// restart can finish the same step from switch-result.json without trusting
// an arbitrary version ID, path or stale success marker.
function finishSwitch(root,row,queue=remember) {
  const current=readState(root);
  if (isDeepStrictEqual(current,row.before)) return true;
  if (!isDeepStrictEqual(current,state.switchedState(row))) throw Error('Switch state changed');
  const file=path.join(root,'switch-result.json');
  if (!regular(file)) return false;
  const result=readJson(file);
  if (result.marker!==marker || result.from!==row.from || result.to!==row.to ||
      result.operation!==row.operation || result.ok!==true || result.reason!=='ready') return false;
  const prior=result.prior;
  if (prior && prior.operation===row.operation && prior.from===row.from && prior.to===row.to &&
      prior.id===row.before.previous && isId(prior.id) && isId(prior.base) &&
      typeof prior.identity==='string' && /^[a-f0-9]{64}$/.test(prior.identity)) {
    // Keep the successful launch independent of cleanup. If the ordinary
    // ticket is locked, retain a separate replay record before releasing the
    // switch. Failure of both writes leaves the original reservation intact.
    try { queue(root,{base:prior.base,id:prior.id},prior.identity); }
    catch {
      const file=retryFile(root,row.operation);
      const retry={marker,operation:row.operation,id:prior.id,base:prior.base,identity:prior.identity};
      if (regular(file)) {
        if (!isDeepStrictEqual(readJson(file),retry)) throw Error('Retirement retry record conflict');
      } else atomic(file,retry);
    }
  }
  return true;
}

// The newly started app may have changed state since the reservation was
// released. Only our own confirmed, still-current switch can retire a copy.
function retireRollback(root,prior,result,removeBuild) {
  if (!prior || result?.ok!==true || result.reason!=='ready') return null;
  const {from,to,id,operation,base,identity}=prior;
  if (![from,to,id,operation,base].every(isId) || !/^[a-f0-9]{64}$/.test(identity) ||
      new Set([from,to,id]).size!==3) return null;
  return state.withLock(root,()=>{
    if (regular(file(root)) || regular(state.journalFile(root)) || regular(state.switchFile(root))) return null;
    const current=readState(root);
    const staged=readStage(root);
    if (current.operation!==operation || current.active!==to || current.previous!==from ||
        staged?.id===id || staged?.base===id || !remember(root,{base,id},identity)) return null;
    return reclaim(root,removeBuild);
  });
}

function unfinished(root) {
  guard(root);
  // A crash during the initial copy has no trusted digest yet. Count only,
  // never follow links, recurse into, or remove an unsealed directory.
  let incomplete=0,isolated=0;
  for (const entry of fs.readdirSync(root,{withFileTypes:true})) {
    if (entry.isSymbolicLink()) continue;
    if (entry.name.startsWith('.stage-') && entry.isDirectory() && isId(entry.name.slice(7))) incomplete++;
    if (entry.name.startsWith('.isolated-publication-') && entry.isFile() && entry.name.endsWith('.json')) isolated++;
  }
  return {incomplete,isolated};
}
function retryFile(root,operation) {
  if (!isId(operation)) throw Error('Invalid retirement operation');
  return path.join(root,'.retire-retry-'+operation+'.json');
}
function deferred(root) {
  guard(root);
  return fs.readdirSync(root).filter(name=>name.startsWith('.retire-retry-') && name.endsWith('.json'))
    .map(name=>name.slice('.retire-retry-'.length,-5)).filter(isId);
}
function retryRetirement(root,operation) {
  const file=retryFile(root,operation);
  const row=readJson(file);
  if (row?.marker!==marker || row.operation!==operation || Object.keys(row).length!==5 ||
      !validStage({id:row.id,base:row.base}) || !isId(row.base) ||
      typeof row.identity!=='string' || !/^[a-f0-9]{64}$/.test(row.identity)) return false;
  const queued=readStage(root);
  if ([queued?.id,queued?.base].includes(row.id) ||
      !remember(root,{id:row.id,base:row.base},row.identity)) return false;
  if (!isDeepStrictEqual(readJson(file),row)) throw Error('Retirement retry changed');
  fs.unlinkSync(file);
  return true;
}
function retirements(root) {
  guard(root);
  return fs.readdirSync(root).filter(name=>name.startsWith('.superseded-') && name.endsWith('.json'))
    .map(name=>name.slice('.superseded-'.length,-5)).filter(isId);
}
function reclaim(root,removeBuild) {
  if (regular(file(root)) || regular(state.journalFile(root)) || regular(state.switchFile(root))) {
    throw Error('Installation in progress');
  }
  const result={removed:0,retained:0};
  for (const operation of deferred(root)) {
    try { if (!retryRetirement(root,operation)) result.retained++; }
    catch { result.retained++; }
  }
  for (const id of retirements(root)) {
    const ticket=retirementFile(root,id);
    try {
      const record=readJson(ticket);
      if (record.marker!==marker || id!==record.id || !isId(record.base) ||
          !/^[a-f0-9]{64}$/.test(record.identity) || Object.keys(record).length!==4) {
        throw Error('Unknown retirement record');
      }
      const old=readState(root);
      const queued=readStage(root);
      const refs=[old.active,old.previous,queued?.id,queued?.base];
      if (refs.includes(id)) throw Error('Candidate is referenced');
      const info=readBuild(root,id,record.identity);
      if (info.stagedFor!==record.base) throw Error('Manual or changed candidate');
      // removeBuild rechecks receipts, complete tree digest, state and live
      // processes. Do not follow links or attempt to salvage a partial tree.
      removeBuild(root,id,old,{expectedIdentity:record.identity});
      // A completed removal may already have consumed this exact ticket.
      if (regular(ticket)) {
        if (!isDeepStrictEqual(readJson(ticket),record)) throw Error('Retirement record changed');
        fs.unlinkSync(ticket);
      }
      result.removed++;
    } catch { result.retained++; }
  }
  return result;
}

module.exports={file,validStage,readStage,clearConsumed,retirementFile,begin,resume,isolate,remember,reclaim,deferred,retirements,unfinished,outgoingRollback,retireRollback,finishSwitch};
