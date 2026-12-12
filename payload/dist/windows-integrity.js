'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {guard,regular,readJson,marker,uuid} = require('./windows-state');

function digest(file,algorithm='sha256',encoding='hex') {
  const hash = createHash(algorithm);
  const fd = fs.openSync(file,'r');
  const buf = Buffer.alloc(1024*1024);
  try {
    for (let n; (n=fs.readSync(fd,buf,0,buf.length,null))>0;) hash.update(buf.subarray(0,n));
    return hash.digest(encoding);
  } finally { fs.closeSync(fd); }
}
function treeDigest(dir,{excludeBuildMeta=true}={}) {
  guard(dir);
  const hash = createHash('sha256');
  function visit(base, rel) {
    for (const name of fs.readdirSync(base).sort()) {
      if (excludeBuildMeta && !rel && name === 'hakimi-build.json') continue;
      const file = path.join(base,name);
      const entry = path.join(rel,name);
      const stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) throw Error('Unexpected link in installation');
      if (stat.isDirectory()) {
        hash.update(JSON.stringify(['directory',entry]));
        visit(file,entry);
      } else if (stat.isFile() && stat.nlink===1) {
        hash.update(JSON.stringify(['file',entry,digest(file)]));
      } else throw Error('Unexpected installation entry');
    }
  }
  visit(dir,'');
  return hash.digest('hex');
}

// A build directory is a candidate, not the source of its own identity. Bind
// the complete metadata (including tree hash, tool hashes, branch and source
// revision) to a separate record written from the packer's in-memory result.
// This detects changes inside a version. It is not a signature against someone
// with write access to the entire user's installation and its records.
function receiptPath(root,id) {
  if (typeof id!=='string' || !uuid.test(id)) throw Error('Invalid build ID');
  return path.join(root,'.build-'+id+'.json');
}
function buildIdentity(info) {
  return createHash('sha256').update(JSON.stringify(info)).digest('hex');
}
function writeReceipt(root,info) {
  const file=receiptPath(root,info.id);
  if (info.marker!==marker || regular(file)) throw Error('Build record conflict');
  const record={marker,id:info.id,sha256:buildIdentity(info)};
  fs.writeFileSync(file,JSON.stringify(record),{flag:'wx',flush:true});
}
function readBuild(root,id,expected) {
  const stored=readJson(receiptPath(root,id));
  const info=readJson(path.join(root,id,'hakimi-build.json'));
  if (stored.marker!==marker || stored.id!==id || info.id!==id || info.marker!==marker ||
      stored.sha256!==buildIdentity(info) || (expected!==undefined && expected!==stored.sha256)) {
    throw Error('Build identity changed');
  }
  return info;
}

function sealTools(tools,node,revision,branch) {
  return {schema:1,revision,branch,nodeHash:digest(node),toolsHash:treeDigest(tools,{excludeBuildMeta:false})};
}
function verifyWorker(dir,info,seal,script) {
  if (!seal || seal.schema!==1 || seal.branch!==info.branch || seal.revision!==info.revision || seal.nodeHash!==info.nodeHash ||
      seal.toolsHash!==info.toolsHash || !['official.js','switch.js'].includes(script)) {
    throw Error('更新工具与运行版本不匹配');
  }
  const node = info.node;
  if (typeof node!=='string' || !path.isAbsolute(node) || path.basename(node).toLowerCase()!=='node.exe' ||
      (process.platform==='win32' && !/^[a-z]:[\\/]/i.test(node)) ||
      !regular(node) || digest(node)!==seal.nodeHash) throw Error('Node 运行时已变更，请重新构建');
  const tools = path.join(dir,'hakimi-tools');
  const file = path.join(tools,'windows',script);
  if (!regular(file) || treeDigest(tools,{excludeBuildMeta:false})!==seal.toolsHash) {
    throw Error('更新工具校验失败，请重新构建');
  }
  return {file,node};
}
module.exports = {digest,treeDigest,sealTools,verifyWorker,receiptPath,buildIdentity,writeReceipt,readBuild};
