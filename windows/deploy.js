'use strict';
// User-owned, side-by-side builds only. Never rewrite a vendor executable.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { randomUUID, createHash } = require('node:crypto');
const state = require('../payload/dist/windows-state');
const {marker,guard,atomic,readJson} = state;
const { builtinAsar, computeAsarHeaderSha256 } = require('../payload/dist/asar-engine');
const { packHakimiAsar } = require('../scripts/pack-hakimi-asar');
const exe = 'Antigravity.exe';
const archive = path.join('resources','app.asar');
function separate(a,b) {
  for (const [x,y] of [[a,b],[b,a]]) {
    const rel = path.relative(x,y);
    if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep)) throw Error('Overlapping source and installation');
  }
}
function digest(file) {
  const hash = createHash('sha256');
  const fd = fs.openSync(file,'r');
  const buf = Buffer.alloc(1024*1024);
  try {
    for (let n; (n=fs.readSync(fd,buf,0,buf.length,null))>0;) hash.update(buf.subarray(0,n));
    return hash.digest('hex');
  } finally { fs.closeSync(fd); }
}
function powershell(script, vars) {
  const result = spawnSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; " + script],
    { windowsHide:true, encoding:'utf8', env:{...process.env,...vars} });
  if (result.status !== 0) throw Error(result.stderr || 'Windows integration failed');
}
function checkSignature(binary) {
  powershell("$s=Get-AuthenticodeSignature -LiteralPath $env:HK_BINARY; if ($s.Status -ne 'Valid' -or $s.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'Google LLC') {throw 'Expected valid Google LLC signature'}", {HK_BINARY:binary});
}

function checkVendor(binary) {
  checkSignature(binary);
  const fd = fs.openSync(binary,'r');
  const header = Buffer.alloc(64);
  try {
    fs.readSync(fd,header,0,64,0);
    const offset = header.readUInt32LE(60);
    fs.readSync(fd,header,0,6,offset);
    if (header.readUInt32LE(0)!==0x4550 || header.readUInt16LE(4)!==0x8664) throw Error('Expected x64 executable');
  } finally { fs.closeSync(fd); }
}
function versionPath(root,id) {
  if (typeof id!=='string' || !state.uuid.test(id)) throw Error('Invalid version ID');
  const dir = path.join(root,id);
  guard(dir);
  return dir;
}
function treeDigest(dir) {
  const hash = createHash('sha256');
  function visit(base, rel) {
    for (const name of fs.readdirSync(base).sort()) {
      if (!rel && name === 'hakimi-build.json') continue;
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
function removeBuild(root,id,state) {
  if (state.active===id) throw Error('Deactivate the running version first');
  const dir = versionPath(root,id);
  if (path.dirname(dir)!==root) throw Error('Unexpected installation path');
  const info = verify(root,id);
  if (!info.tree) throw Error('Unrecognized installation');
  const bin = path.join(dir,exe);
  const parked = path.join(dir,'.pending-remove-'+randomUUID());
  // Check for a locked executable before deleting any files.
  fs.renameSync(bin,parked);
  fs.renameSync(parked,bin);
  guard(dir);
  fs.rmSync(dir,{recursive:true,force:false,maxRetries:3});
}
function verify(root,id) {
  const dir = versionPath(root,id);
  const meta = path.join(dir,'hakimi-build.json');
  guard(meta);
  const info = readJson(meta);
  if (info.id !== id || info.marker !== marker) throw Error('Foreign installation');
  for (const file of [exe,archive]) {
    const target = path.join(dir,file);
    // The copied executable retains its official filename. Validate its managed
    // parent and reject links before read-only hashing.
    guard(path.dirname(target));
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1) throw Error('Invalid managed file');
    if (digest(target) !== info.hashes[file]) throw Error('File changed: ' + file);
  }
  if (info.tree !== treeDigest(dir)) throw Error('Modified installation files');
  return info;
}
function stage(root,source) {
  if (!source || !path.isAbsolute(source)) throw Error('Provide an absolute trusted application directory');
  const src = fs.realpathSync(source);
  separate(src,root);
  const id = randomUUID();
  const destDir = versionPath(root,id);
  const dir = path.join(root,'.stage-'+id);
  guard(dir);
  const original = path.join(src,archive);
  checkVendor(path.join(src,exe));
  const before = digest(original);
  fs.mkdirSync(dir);
  try {
  // Copy ordinary files only, never follow junctions from the source tree.
  function copyTree(from,to) {
    for (const item of fs.readdirSync(from,{withFileTypes:true})) {
      const a = path.join(from,item.name), b = path.join(to,item.name);
      if (item.isSymbolicLink()) throw Error('Links in source tree are unsupported');
      if (item.isDirectory()) { fs.mkdirSync(b); copyTree(a,b); }
      else if (item.isFile()) fs.copyFileSync(a,b,fs.constants.COPYFILE_EXCL);
      else throw Error('Unsupported entry');
    }
  }
  copyTree(src,dir);
  checkVendor(path.join(dir,exe));
  const dest = path.join(dir,archive);
  if (digest(dest) !== before) throw Error('Original changed during copy');
  const pkg = JSON.parse(builtinAsar.extractFile(dest,'package.json').toString('utf8'));
  const packed = path.join(dir,'resources','hakimi.new.asar');
  if (fs.existsSync(packed)) throw Error('Staging conflict');
  const result = packHakimiAsar({srcAsar:dest,destAsar:packed,skipConfig:true,preserveOfficialBootstrap:true,windowsProfile:true});
  if (computeAsarHeaderSha256(packed) !== result.sha256 || digest(original)!==before) throw Error('Archive verification failed');
  fs.renameSync(packed,dest);
  const hashes = {[exe]:digest(path.join(dir,exe)),[archive]:digest(dest)};
  // Keep the exact verified tooling with its version for updates after the checkout moves.
  const tools = path.join(dir,'hakimi-tools');
  fs.mkdirSync(tools);
  fs.mkdirSync(path.join(tools,'windows'));
  fs.mkdirSync(path.join(tools,'scripts'));
  fs.mkdirSync(path.join(tools,'payload'));
  fs.mkdirSync(path.join(tools,'payload','dist'));
  copyTree(path.resolve(__dirname,'../payload/dist'),path.join(tools,'payload','dist'));
  for (const file of ['windows/deploy.js','windows/official.js','windows/desktop.ps1','windows/switch.js','windows/doctor.js','scripts/doctor.js','scripts/pack-hakimi-asar.js']) {
    fs.copyFileSync(path.resolve(__dirname,'..',file),path.join(tools,file));
  }
  const stamp = path.join(__dirname,'commit.txt');
  const revision = fs.existsSync(stamp) ? fs.readFileSync(stamp,'utf8').trim() : '';
  if (/^[a-f0-9]{40}$/.test(revision)) fs.writeFileSync(path.join(tools,'windows','commit.txt'),revision);
  const info = { marker,id,version:pkg.version,sourceSha256:before,header:result.sha256,hashes,
    revision, node:process.execPath,nodeHash:digest(process.execPath),created:new Date().toISOString() };
  info.tree = treeDigest(dir);
  atomic(path.join(dir,'hakimi-build.json'),info);
  fs.renameSync(dir,destDir);
  return verify(root,id);
  } finally {
    if (fs.existsSync(dir) && path.dirname(dir)===root && path.basename(dir)==='.stage-'+id) {
      guard(dir);
      fs.rmSync(dir,{recursive:true,force:true,maxRetries:2});
    }
  }
}
module.exports = { main,treeDigest,removeBuild,checkSignature,guard,separate,versionPath,verify,digest,stage };

function shortcut(root, record) {
  const target = record.active ? path.join(versionPath(root,record.active),exe) : '';
  const profile = path.join(process.env.LOCALAPPDATA,'HakimiProfile');
  guard(profile);
  if (record.icon && !/^[a-f0-9]{64}\.ico$/.test(record.icon)) throw Error('Invalid icon');
  const icon = record.icon ? path.join(root,record.icon) : target;
  if (target && record.icon && (!state.regular(icon) || digest(icon)+'.ico'!==record.icon)) throw Error('Icon changed');
  powershell(fs.readFileSync(path.join(__dirname,'desktop.ps1'),'utf8'),{
    HK_ROOT:root, HK_OWNER:marker, HK_TARGET:target, HK_PROFILE:profile,
    HK_MODE:target ? 'install' : 'remove', HK_ICON:icon,
  });
}
function main(action,input,options={}) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required');
  const root = path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  guard(root);
  if (action === 'doctor') {
    const report = require('./doctor').runWindowsDoctor();
    console.log(JSON.stringify(report));
    if (!report.ok) process.exitCode=1;
    return report;
  }
  const stateFile = path.join(root,'installation.json');
  const installing = ['stage','install'].includes(action);
  if (!fs.existsSync(root) && installing) {
    if (!input || !path.isAbsolute(input)) throw Error('Absolute source directory required');
    separate(fs.realpathSync(input),root);
    const initial = root+'-'+randomUUID();
    guard(initial);
    fs.mkdirSync(initial);
    const record = path.join(initial,'installation.json');
    try {
      atomic(record,{marker,active:null,previous:null});
      fs.renameSync(initial,root);
    } finally {
      if (fs.existsSync(initial)) {
        guard(initial);
        if (state.regular(record)) fs.unlinkSync(record);
        fs.rmdirSync(initial);
      }
    }
  }
  return state.withLock(root,()=>{
    const recovered = state.recover(root,(base,record) => {
      if (record.active) verify(base,record.active);
      shortcut(base,record);
    });
    if (action==='recover') {
      console.log(JSON.stringify({recovered}));
      return {recovered};
    }
    const old = state.readState(root);
    if (Object.hasOwn(options,'expectedActive') && old.active!==options.expectedActive) throw Error('Active version changed');
    if (options.expectedStage) {
      const staged = readJson(path.join(root,'staged.json'));
      if (staged.base!==old.active || staged.id!==options.expectedStage) throw Error('Staged version changed');
    }
    return mutate(root,stateFile,action,input,installing,old);
  });
}
function mutate(root,stateFile,action,input,installing,old) {
  const next = {...old};
  if (installing) {
    const info = stage(root,input);
    const {node, ...summary} = info;
    console.log(JSON.stringify(summary));
    if (action === 'stage') {
      atomic(path.join(root,'staged.json'),{id:info.id,base:old.active});
      return summary;
    }
    next.active = info.id;
    next.previous = old.active;
  } else if (action === 'rollback' || action === 'activate') {
    next.active = action === 'rollback' ? old.previous : input;
    if (!next.active) throw Error('No selected version');
    next.previous = old.active;
  } else if (action === 'icon') {
    if (!old.active) throw Error('No active version');
    next.icon = null;
    if (input !== 'default') {
      const bytes = fs.readFileSync(input);
      if (bytes.length > 4194304 || bytes.readUInt32LE(0)!==65536 || !bytes.readUInt16LE(4)) throw Error('Expected ICO');
      next.icon = createHash('sha256').update(bytes).digest('hex') + '.ico';
      const dest = path.join(root,next.icon);
      guard(dest);
      if (!fs.existsSync(dest)) fs.writeFileSync(dest,bytes,{flag:'wx'});
      if (digest(dest) + '.ico' !== next.icon) throw Error('Icon changed');
    }
  } else if (action === 'remove-version') {
    removeBuild(root,input,old);
    if (next.previous===input) {
      next.previous=null;
      atomic(stateFile,next);
    }
    return;
  } else if (action === 'uninstall') {
    if (!old.active) throw Error('No active installation');
    next.previous = old.active;
    next.active = null;
  } else throw Error('Expected install, stage, activate, rollback, doctor, recover, icon, remove-version or uninstall');
  if (next.active) verify(root,next.active);
  if (action === 'activate' && next.active === old.active) return;
  state.commit(root,old,next,shortcut);
  console.log(JSON.stringify(next));
  return next;
}
if (require.main === module) {
  try { main(process.argv[2],process.argv[3]); }
  catch (error) { console.error(error.message); process.exitCode=1; }
}
