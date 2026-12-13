'use strict';
// User-owned, side-by-side builds only. Never rewrite a vendor executable.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { randomUUID, createHash } = require('node:crypto');
const state = require('../payload/dist/windows-state');
const {marker,guard,atomic,readJson} = state;
const publication = require('./publication');
const removal = require('./removal');
const {isDeepStrictEqual}=require('node:util');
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
const {digest,treeDigest,sourceMatches,sealTools,readBuild} = require('../payload/dist/windows-integrity');
function powershell(script, vars) {
  const env={...process.env,...vars};
  // PowerShell 7 or an IDE can export an incompatible module search path to
  // Windows PowerShell 5.1. Use its system modules for native integration.
  for (const key of Object.keys(env)) if (key.toUpperCase()==='PSMODULEPATH') delete env[key];
  const result = spawnSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; " + script],
    { windowsHide:true, encoding:'utf8',timeout:60000, env });
  if (result.status !== 0 || result.error || result.signal) {
    if (Object.hasOwn(vars,'HK_BINARY')) {
      const detail=result.error?.code==='ETIMEDOUT' ? 'Timeout' : result.error ? 'Start' : 'Exit';
      throw Object.assign(Error('Windows signature provider failed'),{code:'SIGNATURE_'+detail});
    }
    throw Error(result.stderr || 'Windows integration failed');
  }
  return result.stdout.trim();
}
function checkSignature(binary) {
  const status=powershell(`
    try {
      if (![IO.File]::Exists($env:HK_BINARY)) { 'MissingFile'; return }
      $s=Microsoft.PowerShell.Security\\Get-AuthenticodeSignature -LiteralPath $env:HK_BINARY
      if (!$s) { 'Indeterminate'; return }
      if ($s.Status -ne 'Valid') { [string]$s.Status; return }
      $publisher=$s.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName,$false)
      if ($publisher -cne 'Google LLC') { 'UnexpectedPublisher'; return }
      'Valid'
    } catch { $_.Exception.GetType().Name }
  `, {HK_BINARY:binary});
  if (status!=='Valid') {
    const code=['NotSigned','UnknownError','HashMismatch','NotTrusted','NotSupportedFileFormat','Incompatible','UnexpectedPublisher',
      'MissingFile','CommandNotFoundException','FileNotFoundException','PSArgumentException',
      'CryptographicException','UnauthorizedAccessException','ParameterBindingException','MethodInvocationException',
      'RuntimeException','ProviderInvocationException','InvalidOperationException'].includes(status)
      ? status : 'Indeterminate';
    throw Object.assign(Error('Expected valid Google LLC signature'),{code:'SIGNATURE_'+code});
  }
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

function removeBuild(root,id,old,{observe=require('./observe').observe,remove,rename,expectedIdentity}={}) {
  if (old.active===id) throw Error('Deactivate the running version first');
  const dir=versionPath(root,id);
  if (path.dirname(dir)!==root) throw Error('Unexpected installation path');
  const info=verify(root,id,expectedIdentity);
  if (!info.tree) throw Error('Unrecognized installation');
  if (observe(dir).count!==0) throw Error('Version in use');
  state.checkSwitch(root);
  const current=state.readState(root);
  if (!isDeepStrictEqual(current,old) || current.active===id) throw Error('Installation changed before removal');
  return removal.begin(root,info,current,{observe,remove,rename});
}
function verify(root,id,expected) {
  const dir = versionPath(root,id);
  const info = readBuild(root,id,expected);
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
function verifyForActivation(root,id,expected) {
  const info=verify(root,id,expected);
  checkVendor(path.join(versionPath(root,id),exe));
  return info;
}
function finishPublication(root) {
  const info=publication.resume(root,{
    verify:verifyForActivation,observe:require('./observe').observe,onDisplaced:publication.remember,
  });
  try {
    if (publication.reclaim(root,removeBuild).retained) console.warn('Some older candidates were retained');
  } catch { console.warn('Deferred cleanup of superseded candidates'); }
  return info;
}
function stage(root,source,toolRoot=path.resolve(__dirname,'..'),expected={}) {
  if (!source || !path.isAbsolute(source)) throw Error('Provide an absolute trusted application directory');
  const src = fs.realpathSync(source);
  separate(src,root);
  const id = randomUUID();
  if (state.regular(publication.file(root))) throw Error('Unfinished publication');
  let publishing=false;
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
  const sourceTree=treeDigest(dir,{excludeBuildMeta:false});
  const provenance={version:pkg.version,sourceSha256:before,sourceTree,installerSha512:expected.sha512 || null};
  if (expected.expectedActive) {
    const current=readBuild(root,expected.expectedActive);
    if (!sourceMatches(current,provenance)) {
      const error=Error('官方来源与原始受管记录不匹配，请重新检查安装包');
      error.code='SOURCE_CHANGED';
      throw error;
    }
    if (!provenance.installerSha512 && current.installerSha512) {
      provenance.installerSha512=current.installerSha512;
    }
  }
  const packed = path.join(dir,'resources','hakimi.new.asar');
  if (fs.existsSync(packed)) throw Error('Staging conflict');

  // Keep the exact verified tooling with its version for updates after the checkout moves.
  const tools = path.join(dir,'hakimi-tools');
  const {revision,branch} = require('./toolset').copyTools(toolRoot,tools);
  if ((expected.revision && expected.revision!==revision) || (expected.branch && expected.branch!==branch) ||
      (expected.target && pkg.version!==expected.target)) throw Error('Unexpected source version or revision');
  const seal = sealTools(tools,process.execPath,revision,branch);
  // The running trusted packer treats downloaded modules as data. No program
  // from the staged version runs before the user confirms the switch.
  let result;
  try {
    result=packHakimiAsar({
      srcAsar:dest,destAsar:packed,skipConfig:true,preserveOfficialBootstrap:true,windowsProfile:true,
      windowsToolSeal:seal,payloadDistDir:path.join(tools,'payload','dist'),
    });
  } catch (error) {
    if (!error.code && /anchor|failed inspectDiskModules|main entrypoint|injection|unexpected.*structure|missing.*(?:preload|utils)/i.test(error.message)) {
      error.code='INCOMPATIBLE_ASAR';
    }
    throw error;
  }
  if (computeAsarHeaderSha256(packed) !== result.sha256 || digest(original)!==before) throw Error('Archive verification failed');
  fs.renameSync(packed,dest);
  const hashes = {[exe]:digest(path.join(dir,exe)),[archive]:digest(dest)};
  const info = { marker,id,...provenance,header:result.sha256,hashes,
    revision,branch,node:process.execPath,nodeHash:seal.nodeHash,toolsHash:seal.toolsHash,created:new Date().toISOString(),
    stagedFor:expected.expectedActive || null,stageOperation:state.readState(root).operation ?? null };
  info.tree = treeDigest(dir);
  atomic(path.join(dir,'hakimi-build.json'),info);
  publication.begin(root,info);
  publishing=true;
  return finishPublication(root);
  } finally {
    if (!publishing && fs.existsSync(dir) && path.dirname(dir)===root && path.basename(dir)==='.stage-'+id) {
      guard(dir);
      fs.rmSync(dir,{recursive:true,force:true,maxRetries:2});
    }
  }
}
module.exports = { main,recoverySummary,recoverSwitch,shortcut,commitShortcut,treeDigest,removeBuild,checkSignature,guard,separate,versionPath,verify,verifyForActivation,digest,stage };

function shortcut(root, record,verifyOnly=false) {
  const helper=path.join(__dirname,'HakimiLink.exe');
  const tools=state.readJson(path.join(__dirname,'toolset.json'));
  if (!state.regular(helper) || tools.sha256?.['windows/HakimiLink.exe']!==digest(helper)) {
    throw Error('Shortcut helper verification failed');
  }
  const invoke=(args,vars)=>{
    const result=spawnSync(helper,args,{windowsHide:true,shell:false,encoding:'utf8',timeout:30000,
      cwd:__dirname,env:{...process.env,...vars},stdio:['ignore','pipe','ignore']});
    if (result.error || result.signal || result.status!==0) {
      const error=Error('Desktop shortcut operation failed ('+(result.status??'unavailable')+')');
      if (result.status===37) error.code='EBUSY';
      throw error;
    }
    return result.stdout;
  };
  const desktop=invoke(['--desktop'],{});
  if (!path.isAbsolute(desktop)) throw Error('Desktop directory unavailable');
  state.regular(path.join(desktop,'哈基米.lnk'));
  const target = record.active ? path.join(versionPath(root,record.active),exe) : '';
  const profile = path.join(process.env.LOCALAPPDATA,'HakimiProfile');
  guard(profile);
  if (record.icon && !/^[a-f0-9]{64}\.ico$/.test(record.icon)) throw Error('Invalid icon');
  const icon = record.icon ? path.join(root,record.icon) : target;
  if (verifyOnly!=='preflight' && target && record.icon && (!state.regular(icon) || digest(icon)+'.ico'!==record.icon)) throw Error('Icon changed');
  const mode=verifyOnly==='preflight' || verifyOnly==='undo-create' ? verifyOnly :
    verifyOnly ? 'verify' : target ? 'install' : 'remove';
  return invoke([],{
    HK_ROOT:root, HK_OWNER:marker, HK_TARGET:target, HK_PROFILE:profile,
    HK_DESKTOP:desktop, HK_MODE:mode, HK_ICON:icon,
  });
}
// Save/Replace returning successfully does not establish the final shell link
// destination. Read it back through a new Shell instance before committing
// state, including when restoring an interrupted activation.
function writeShortcut(root,record,apply=shortcut) {
  apply(root,record);
  apply(root,record,true);
}
function restoreMissing(root,candidate,apply) {
  if (candidate.active) apply(root,candidate,'undo-create');
  apply(root,{marker,active:null},true);
}
function commitShortcut(root,before,after,expectedIdentity,{apply=shortcut,check=verifyForActivation,cold=false}={}) {
  // A collision must not create an activation journal or own the foreign link.
  const absentBefore=apply(root,before,'preflight')==='absent';
  if (after.active) check(root,after.active,expectedIdentity);
  if (cold && absentBefore && before.active && after.active) {
    // A silent switch must not recreate a user-deleted desktop entry. Only
    // installation.json changes, so a single atomic rename is sufficient.
    // The outer switch reservation covers launch, rollback and crash recovery.
    state.checkRemovals(root);
    if (state.regular(state.journalFile(root))) throw Error('Unfinished activation, run recover first');
    if (!isDeepStrictEqual(state.readState(root),state.stateRecord(before))) throw Error('Active version changed');
    state.stateRecord(after);
    apply(root,{marker,active:null},true);
    atomic(path.join(root,'installation.json'),after);
    return {cleanupPending:false};
  }
  return state.commit(root,before,after,(base,record,undoCreation)=>{
    if (record!==after) {
      // Recovery follows a fresh read of installation.json. Re-verify the
      // committed build, even if it is a previous version on rollback.
      if (record.active) check(base,record.active);
      if (undoCreation) return restoreMissing(base,undoCreation,apply);
      try { apply(base,record,true); return; } catch {}
    }
    writeShortcut(base,record,apply);
  },undefined,absentBefore);
}
// Explicit recovery under the writer lock. Never infer a successful launch
// from the active shortcut or PID disappearance alone.
function recoverSwitch(root,{observe=require('./observe').observe,apply=shortcut,check=verifyForActivation,
    alive=state.alive}={}) {
  const row=state.readSwitch(root);
  if (!row?.before) return false; // Legacy reservations retain their existing recovery rules.
  if (alive(row.pid)) throw Error('安装版本正在切换，请稍后再试');
  for (const id of [row.from,row.to]) {
    if (observe(versionPath(root,id)).count!==0) throw Error('请先正常退出切换涉及的客户端');
  }
  const current=state.readState(root);
  if (current.active!==row.from && current.active!==row.to) throw Error('Switch state changed');
  if (current.active===row.to) state.switchTarget(row,current,row.from);
  else state.switchTarget(row,current,row.to);
  const pending=state.journalFile(root);
  const hasJournal=!!state.regular(pending);
  const journal=hasJournal ? readJson(pending) : null;
  if (hasJournal) {
    const moved=state.switchedState(row);
    const matches=(a,b)=>isDeepStrictEqual(journal.before,a) && isDeepStrictEqual(journal.after,b);
    if (journal?.marker!==marker || journal.kind!=='shortcut' ||
        (Object.hasOwn(journal,'absentBefore') && journal.absentBefore!==true) ||
        !(matches(row.before,moved) || matches(moved,row.before))) throw Error('Unrelated activation journal');
  }
  if (!publication.finishSwitch(root,row)) {
    const previous=state.switchTarget(row,current,row.from);
    if (journal) {
      // Both journals already describe the same switch. The unconfirmed
      // candidate may be damaged. Never require it to launch or verify in
      // order to restore the pinned origin. The link can be on either side.
      if (!row.originIdentity) throw Error('Missing original build identity');
      check(root,previous.active,row.originIdentity);
      try { apply(root,current,'preflight'); }
      catch { apply(root,previous,'preflight'); }
      const unchanged=()=>isDeepStrictEqual(readJson(pending),journal) &&
        isDeepStrictEqual(state.readSwitch(root),row) && isDeepStrictEqual(state.readState(root),current);
      if (!unchanged()) throw Error('Switch state changed');
      if (journal.absentBefore && isDeepStrictEqual(journal.before,previous)) restoreMissing(root,journal.after,apply);
      else writeShortcut(root,previous,apply);
      if (!unchanged()) throw Error('Switch state changed');
      atomic(path.join(root,'installation.json'),previous);
      fs.unlinkSync(pending);
    } else {
      commitShortcut(root,current,previous,row.originIdentity || undefined,{apply,check,cold:true});
    }
    state.atomic(path.join(root,'switch-result.json'),{
      marker,operation:row.operation,from:row.from,to:row.to,ok:false,reason:'launch',
      recovery:'restored',at:new Date().toISOString(),
    });
  } else if (journal) {
    state.recover(root,(base,record,undoCreation)=>{
      if (record.active) check(base,record.active,record.active===row.from ? row.originIdentity || undefined : undefined);
      if (undoCreation) return restoreMissing(base,undoCreation,apply);
      writeShortcut(base,record,apply);
    });
  }
  fs.unlinkSync(state.switchFile(root));
  return true;
}

function recoverySummary(resumed,recovered,staged,cleanup,removals) {
  return {recovered:!!(resumed || recovered || staged || cleanup.removed || removals.removed || removals.restored),
    staged:staged?.id || null,cleanup,removals};
}

function main(action,input,options={}) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required');
  const root = path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  guard(root);
  if (action === 'doctor') {
    const report = require('./doctor').runWindowsDoctor();
    if (!options.quiet) console.log(JSON.stringify(report));
    if (!report.ok) process.exitCode=1;
    return report;
  }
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
  let restored=0;
  const restoreRemoval=action==='recover' ? (base,id)=>{
    const result=removal.resume(base,id);
    if (result==='restored') restored++;
    return result;
  } : undefined;
  return state.withLock(root,()=>{
    const resumed=action==='recover' && recoverSwitch(root);
    const operation=state.checkSwitch(root,options.switchId);
    if (operation && (action!=='activate' || ![operation.from,operation.to].includes(input))) {
      throw Error('Unexpected switch action');
    }
    if (action==='reclaim') {
      if (!state.uuid.test(input) || state.readState(root).active!==input) throw Error('Stale cleanup request');
      return publication.reclaim(root,removeBuild);
    }
    const recovered = state.recover(root,(base,record,undoCreation) => {
      if (record.active) verifyForActivation(base,record.active);
      if (undoCreation) return restoreMissing(base,undoCreation,shortcut);
      writeShortcut(base,record);
    });
    if (action==='isolate-stage') {
      const result=publication.isolate(root,input);
      if (!options.quiet) console.log(JSON.stringify(result));
      return result;
    }
    const pending=state.regular(publication.file(root));
    if (operation && pending) throw Error('Unfinished publication, run recover first');
    const removals=action==='recover' ? removal.recoverAll(root) : null;
    if (removals) removals.restored+=restored;
    if (action!=='recover' || pending) removal.checkReferences(root);
    const staged=pending ? finishPublication(root) : null;
    if (action==='recover') {
      if (!publication.clearConsumed(root,state.readState(root))) console.warn('Staging pointer retained');
      const cleanup=publication.reclaim(root,removeBuild);
      const result=recoverySummary(resumed,recovered,staged,cleanup,removals);
      if (removals.retained) console.warn('Unfinished removals retained. Check doctor before retrying recover.');
      if (!options.quiet) console.log(JSON.stringify(result));
      return result;
    }
    const old = state.readState(root);
    if (options.expectedRecord && !isDeepStrictEqual(old,options.expectedRecord)) throw Error('Installation selection changed');
    if (Object.hasOwn(options,'expectedActive') && old.active!==options.expectedActive) throw Error('Active version changed');
    if (options.expectedStage) {
      const staged = readJson(path.join(root,'staged.json'));
      if (staged.id!==options.expectedStage ||
          !state.currentStage(old,staged,readBuild(root,staged.id,options.expectedIdentity))) {
        throw Error('Staged version changed');
      }
    }
    if (!operation && ['install','activate','rollback','uninstall'].includes(action) &&
        !require('./observe').profileIdle(root)) throw Error('请先正常退出当前客户端');
    return mutate(root,action,input,installing,old,options,operation);
  },{restoreRemoval});
}
function mutate(root,action,input,installing,old,options,operation) {
  let next = {...old};
  if (installing) {
    const info = stage(root,input,options.toolRoot,options);
    const {node, ...summary} = info;
    if (!options.quiet) console.log(JSON.stringify(summary));
    if (action === 'stage') return summary;
    next.active = info.id;
    next.previous = old.active;
  } else if (operation) {
    next=state.switchTarget(operation,old,input);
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
    return removeBuild(root,input,old);
  } else if (action === 'uninstall') {
    if (!old.active) throw Error('No active installation');
    next.previous = old.active;
    next.active = null;
  } else throw Error('Expected install, stage, activate, rollback, doctor, recover, isolate-stage, icon, remove-version or uninstall');
  if (action === 'activate' && next.active === old.active) {
    verifyForActivation(root,next.active,options.expectedIdentity);
    return;
  }
  if (!operation && old.active!==next.active) next.operation=randomUUID();
  const committed=commitShortcut(root,old,next,options.expectedIdentity,{cold:!!operation});
  if (committed.cleanupPending) console.warn('Activation confirmed. Retry journal cleanup with recover.');
  if (old.active!==next.active && !publication.clearConsumed(root,next)) {
    // The receipt binds the candidate to the prior operation even if the
    // physical pointer remains locked. A committed activation stays valid.
    console.warn('Could not clear the old staging pointer. Retry cleanup with recover.');
  }
  if (!options.quiet) console.log(JSON.stringify(next));
  return next;
}
if (require.main === module) {
  try { main(process.argv[2],process.argv[3]); }
  catch (error) { console.error(error.message); process.exitCode=1; }
}
