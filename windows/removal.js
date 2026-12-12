'use strict';

// All changes run under the existing installation writer lock. A deletion
// record is private to this installation. It never enters CI artifacts.
const fs=require('node:fs');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const state=require('../payload/dist/windows-state');
const {marker,uuid,guard,regular,atomic,readJson,readState}=state;
const {treeDigest,digest,receiptPath,buildIdentity}=require('../payload/dist/windows-integrity');
const {readStage,validStage,retirementFile}=require('./publication');
const {inspectLocal}=require('../payload/dist/windows-local');
const limit=32*1024*1024;
const valid=id=>typeof id==='string' && uuid.test(id);
function record(root,id) {
  if (!valid(id)) throw Error('Unknown removal ID');
  return path.join(root,'.removal-'+id+'.json');
}
function paths(root,row) {
  if (!valid(row.id) || !valid(row.token)) throw Error('Invalid removal record');
  const original=path.join(root,row.id);
  const isolated=path.join(root,'.removing-'+row.id+'-'+row.token);
  guard(original);
  guard(isolated);
  return {original,isolated};
}
function entries(root) {
  guard(root);
  return fs.readdirSync(root).filter(name=>name.startsWith('.removal-') && name.endsWith('.json'))
    .map(name=>name.slice('.removal-'.length,-5)).filter(valid);
}
function directory(dir) {
  guard(dir);
  const stat=fs.lstatSync(dir,{throwIfNoEntry:false});
  if (stat && !stat.isDirectory()) throw Error('Foreign removal path');
  return !!stat;
}
function write(root,row) {
  if (Buffer.byteLength(JSON.stringify(row,null,2))>limit) throw Error('Removal inventory too large');
  atomic(record(root,row.id),row);
}
function receipt(root,row) {
  const file=receiptPath(root,row.id);
  if (!regular(file)) return false;
  const identity=buildIdentity(row.info);
  if (!equal(readJson(file),{marker,id:row.id,sha256:identity})) throw Error('Changed removal receipt');
  return true;
}
function read(root,id) {
  const file=record(root,id);
  const stat=regular(file);
  if (!stat || stat.size>limit) throw Error('Unknown removal record');
  const row=JSON.parse(fs.readFileSync(file,'utf8'));
  if (row.marker!==marker || row.id!==id || row.info?.marker!==marker || row.info.id!==id ||
      !valid(row.token) || !['moving','detached','restoring'].includes(row.phase) ||
      row.before?.marker!==marker || row.before.active===id || !Array.isArray(row.items) ||
      (row.queued!==null && !validStage(row.queued))) {
    throw Error('Invalid removal record');
  }
  state.stateRecord(row.before);
  const hash=createHash('sha256');
  for (const item of row.items) hash.update(JSON.stringify(item));
  if (hash.digest('hex')!==row.info.tree) throw Error('Changed removal inventory');
  return row;
}
function snapshot(root,row) {
  const current=readState(root),stage=readStage(root);
  const detached=row.before.previous===row.id ? {...row.before,previous:null} : row.before;
  const queued=row.queued;
  const removeStage=!!queued && (queued.id===row.id || queued.base===row.id);
  if ((!equal(current,row.before) && !equal(current,detached)) ||
      (!equal(stage,queued) && !(removeStage && stage===null))) throw Error('Removal references changed');
  return {current,stage,detached,removeStage};
}
function verifyComplete(root,row,dir) {
  if (!receipt(root,row) || !equal(readJson(path.join(dir,'hakimi-build.json')),row.info) ||
      treeDigest(dir)!==row.info.tree) throw Error('Incomplete or changed removal candidate');
}
function restore(root,row,rename=fs.renameSync) {
  const {original,isolated}=paths(root,row);
  if (directory(original)===directory(isolated)) throw Error('Ambiguous removal paths');
  const {current,stage,removeStage}=snapshot(root,row);
  const moved=directory(isolated);
  verifyComplete(root,row,moved?isolated:original);
  if (moved || !equal(current,row.before) || !equal(stage,row.queued)) {
    write(root,{...row,phase:'restoring'});
  }
  if (moved) {
    if (directory(original)) throw Error('Removal restoration conflict');
    rename(isolated,original);
  }
  verifyComplete(root,row,original);
  if (removeStage && !stage) atomic(path.join(root,'staged.json'),row.queued);
  if (!equal(current,row.before)) atomic(path.join(root,'installation.json'),row.before);
  fs.unlinkSync(record(root,row.id));
}

// Never resolve a deletion path from the journal. Enumerate current children,
// reject additions or edits first, then remove only the matched files and
// empty directories. After interruption, an intact subset can be retried.
function erase(dir,row) {
  const expected=new Map(row.items.map(item=>[item[1],item]));
  const actual=[];
  treeDigest(dir,{onEntry:item=>actual.push(item)});
  const meta=path.join(dir,'hakimi-build.json');
  if (regular(meta) && !equal(readJson(meta),row.info)) throw Error('Changed removal metadata');
  if (!actual.every(item=>equal(expected.get(item[1]),item))) throw Error('Unknown remaining files');
  for (const [kind,relative,sha] of actual.reverse()) {
    const file=path.join(dir,relative);
    // The guarded installation includes the original Antigravity.exe name.
    // Resolve only entries enumerated below the isolated directory and reject
    // links in their entire ancestry, also immediately before each deletion.
    guard(kind==='file' && relative==='Antigravity.exe' ? dir : file);
    const stat=inspectLocal(file);
    if (kind==='directory') {
      if (!stat?.isDirectory()) throw Error('Changed removal directory');
      fs.rmdirSync(file);
    } else {
      if (!stat?.isFile() || stat.nlink!==1 || digest(file)!==sha) throw Error('Changed removal file');
      fs.unlinkSync(file);
    }
  }
  if (regular(meta)) {
    if (!equal(readJson(meta),row.info)) throw Error('Changed removal metadata');
    fs.unlinkSync(meta);
  }
  fs.rmdirSync(dir);
}
function finish(root,row,{observe,remove=erase}) {
  const {original,isolated}=paths(root,row);
  const id=row.id;
  const current=readState(root),stage=readStage(root);
  if (row.phase!=='detached' || directory(original) ||
      [current.active,current.previous,stage?.id,stage?.base].includes(id)) throw Error('Removal still referenced');
  if (directory(isolated)) {
    if (!receipt(root,row)) throw Error('Missing removal receipt');
    if (observe(isolated).count!==0) throw Error('Version in use');
    remove(isolated,row);
    if (directory(isolated)) throw Error('Incomplete removal');
  }
  if (valid(row.info.stagedFor)) {
    const ticket=retirementFile(root,id);
    const expected={marker,id,base:row.info.stagedFor,identity:buildIdentity(row.info)};
    if (regular(ticket) && equal(readJson(ticket),expected)) fs.unlinkSync(ticket);
  }
  if (receipt(root,row)) fs.unlinkSync(receiptPath(root,id));
  fs.unlinkSync(record(root,id));
}
function resume(root,id,{observe=require('./observe').observe}={}) {
  state.checkSwitch(root);
  const row=read(root,id);
  if (row.phase==='detached') {
    finish(root,row,{observe});
    return 'removed';
  }
  const {original,isolated}=paths(root,row);
  if (observe(directory(isolated)?isolated:original).count!==0) throw Error('Version in use');
  restore(root,row);
  return 'restored';
}
function begin(root,info,before,{observe,remove,rename=fs.renameSync}) {
  const {id}=info;
  const file=record(root,id);
  if (regular(file)) throw Error('Unfinished removal, run recover first');
  const items=[];
  const row={marker,id,token:randomUUID(),phase:'moving',info,before,queued:readStage(root),items};
  const {original,isolated}=paths(root,row);
  if (directory(isolated) || !receipt(root,row) ||
      !equal(readJson(path.join(original,'hakimi-build.json')),info) ||
      treeDigest(original,{onEntry:item=>items.push(item)})!==info.tree) throw Error('Modified installation files');
  if (observe(original).count!==0) throw Error('Version in use');
  if (!equal(readState(root),before) || !equal(readStage(root),row.queued)) throw Error('Installation changed before removal');
  write(root,row);
  try {
    if (directory(isolated)) throw Error('Removal isolation conflict');
    rename(original,isolated);
    verifyComplete(root,row,isolated);
    const {detached,removeStage}=snapshot(root,row);
    if (removeStage) fs.unlinkSync(path.join(root,'staged.json'));
    if (!equal(before,detached)) atomic(path.join(root,'installation.json'),detached);
    row.phase='detached';
    write(root,row);
    finish(root,row,{observe,remove});
  } catch (error) {
    // Restore the original entry points only for an intact, still-owned copy.
    // A partially removed directory remains isolated for explicit recovery.
    try { restore(root,row); } catch {}
    throw error;
  }
}
function recoverAll(root,options) {
  const result={removed:0,restored:0,retained:0};
  for (const id of entries(root)) {
    try { result[resume(root,id,options)]++; }
    catch { result.retained++; }
  }
  return result;
}
function checkReferences(root) {
  const pending=entries(root);
  if (!pending.length) return;
  const current=readState(root),stage=readStage(root);
  const refs=[current.active,current.previous,stage?.base,stage?.id];
  if (pending.some(id=>refs.includes(id))) throw Error('Unfinished removal, run recover first');
}
module.exports={begin,resume,entries,record,recoverAll,checkReferences};
