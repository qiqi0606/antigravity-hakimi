'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const state = require('../payload/dist/windows-state');
const {digest} = require('../payload/dist/windows-integrity');
const {checkAsset} = require('../payload/dist/windows-feed');

function cacheFile(root) { return path.join(root,'clean-base.json'); }
function readCache(root) {
  const meta = cacheFile(root);
  if (!state.regular(meta)) return null;
  const record=state.readJson(meta);
  if (record.marker!==state.marker || record.kind!=='official-cache' || !state.uuid.test(record.id)) {
    throw Error('Unrecognized download cache');
  }
  const {version,sha512,size} = checkAsset(record);
  const file=path.join(root,'base-'+record.id+'.exe');
  return {asset:{version,sha512,size},file};
}
function verifyInstaller(file,asset,signature) {
  checkAsset(asset);
  const stat=state.regular(file);
  if (!stat || !stat.size || (asset.size && asset.size!==stat.size) ||
      digest(file,'sha512','base64')!==asset.sha512) throw Error('安装包摘要不匹配');
  signature(file);
}
// Publish only after signature, extracted version and ASAR staging all succeed.
// Nothing outside the previously recorded single file can be removed.
function promote(root,candidate,asset,signature) {
  const {version,sha512,size}=checkAsset(asset);
  const folder=path.dirname(candidate);
  if (path.relative(root,path.dirname(folder)) || !/^incoming-[\w-]+$/.test(path.basename(folder)) ||
      path.basename(candidate)!=='setup.exe') throw Error('Unmanaged download');
  return state.withLock(root,()=>{
    const previous=readCache(root);
    verifyInstaller(candidate,asset,signature);
    const id=randomUUID();
    const file=path.join(root,'base-'+id+'.exe');
    if (state.regular(file)) throw Error('Conflicting cache path');
    fs.renameSync(candidate,file);
    try {
      state.atomic(cacheFile(root),{marker:state.marker,kind:'official-cache',id,version,sha512,size});
    } catch (error) {
      fs.renameSync(file,candidate);
      throw error;
    }
    if (previous) {
      try {
        verifyInstaller(previous.file,previous.asset,signature);
        fs.unlinkSync(previous.file);
      } catch {
        // Changed or locked files belong to the user until reviewed.
        return {file,previousRetained:true};
      }
    }
    return {file,previousRetained:false};
  });
}
module.exports={readCache,verifyInstaller,promote};
