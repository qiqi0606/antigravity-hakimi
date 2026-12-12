'use strict';

// Runs under the installation writer lock. The only durable outcome is a
// staged candidate. Activation is a separate, explicit shortcut transaction.
const fs = require('node:fs');
const path = require('node:path');
const {isDeepStrictEqual} = require('node:util');
const state = require('../payload/dist/windows-state');
const {buildIdentity,treeDigest,receiptPath,writeReceipt} = require('../payload/dist/windows-integrity');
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
    base:old.active,previous:old.previous,displaced};
  atomic(file(root),record);
}

// Never trust a supplied filesystem path or a changed temporary directory.
// Recovery is idempotent across receipt creation, rename and pointer commit.
function resume(root,{verify,observe,onDisplaced,rename=fs.renameSync,save=atomic}) {
  if (!regular(file(root))) return null;
  const row=readJson(file(root));
  const old=readState(root);
  if (row.marker!==marker || row.kind!=='publication' || !isId(row.id) ||
      !nullableId(row.base) || row.base!==old.active || row.previous!==old.previous ||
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

module.exports={file,readStage,begin,resume};
