'use strict';
// CI-only inventory of a fresh hosted installation. Return counts and build
// digests, never absolute locations, file names, or user profile contents.
const fs=require('node:fs');
const path=require('node:path');
const {guard,regular,uuid,marker,readState,readJson}=require('../payload/dist/windows-state');
const {readBuild,buildIdentity,receiptPath}=require('../payload/dist/windows-integrity');

function inventory(root,phase) {
  guard(root);
  const state=readState(root);
  const identity=id=>id===null ? null : buildIdentity(readBuild(root,id));
  const active=identity(state.active),previous=identity(state.previous);
  const entries=fs.readdirSync(root,{withFileTypes:true});
  const known=new Set(['installation.json','switch-result.json','hakimi-upgrade.json']);
  const versions=[],receipts=[];
  let unexpected=0,staged=false;
  for (const entry of entries) {
    const name=entry.name,file=path.join(root,name);
    if (name==='staged.json') { staged=true; continue; }
    if (entry.isDirectory() && uuid.test(name)) {
      guard(file);
      versions.push(identity(name));
      continue;
    }
    const id=name.slice(7,-5);
    if (entry.isFile() && uuid.test(id) && file===receiptPath(root,id)) {
      receipts.push(identity(id));
      continue;
    }
    if (!known.has(name) || !entry.isFile() || !regular(file) || readJson(file).marker!==marker) unexpected++;
  }
  return {phase,active,previous,staged,unexpected,versions:versions.sort(),receipts:receipts.sort()};
}

// Track the helper before the handshake. Keep the deadline separate from the
// time allowed for checking the old window and closing it normally.
function observeWorker(worker) {
  const finished=new Promise(resolve=>{
    worker.once('error',()=>resolve(null));
    worker.once('exit',(code,signal)=>resolve(signal?null:code));
  });
  // Never keep a failed observation alive or terminate the updater to finish CI.
  worker.unref();
  worker.channel?.unref();
  return async (timeout=330000)=>{
    let timer;
    try {
      return await Promise.race([finished,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Object.assign(Error('Switch helper still running'),{code:'HELPER_TIMEOUT'})),timeout);
      })]);
    } finally {clearTimeout(timer);}
  };
}
module.exports={inventory,observeWorker};
