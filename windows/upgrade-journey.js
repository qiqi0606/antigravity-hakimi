'use strict';
// Two independently signed releases, one fresh hosted profile, no credentials.
// The harness initiates the production helper handshake. It does not claim to
// click an in-app update prompt or to test the user's registered installation.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {inventory,observeWorker}=require('./upgrade-observation');
const {readState,readJson,guard,uuid,marker,regular}=require('../payload/dist/windows-state');
const {treeDigest,digest,buildIdentity,verifyWorker}=require('../payload/dist/windows-integrity');
const {builtinAsar}=require('../payload/dist/asar-engine');
const {prepared,pending}=require('../payload/dist/windows-update');
const {releases,downloadReference}=require('./upgrade-reference');
const {desktopEnvironment}=require('./evidence');
const {allAbsent,observeDefaults}=require('./profile-observation');
const {upgradeGate}=require('./upgrade-evidence');
const {main,shortcut,versionPath,verifyForActivation}=require('./deploy');
const {temporary,extractInstaller,verifyStage}=require('./official');
const {inspectClient}=require('./setup-journey');
const {profileIdle}=require('./observe');
const {launchVerified}=require('./switch');

const env=desktopEnvironment(process.env);
if (process.platform!=='win32' || process.arch!=='x64' || env.GITHUB_ACTIONS!=='true' ||
    env.RUNNER_ENVIRONMENT!=='github-hosted' || env.HK_PUBLIC!=='true' ||
    env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi' || !/^windows-parity(?:-[\w.-]+)?$/.test(env.GITHUB_REF_NAME) ||
    !/^[0-9a-f]{40}$/.test(env.GITHUB_SHA)) throw Error('Hosted Windows branch required');

const home=path.join(env.RUNNER_TEMP,'中文 用户');
assert.equal(path.basename(env.RUNNER_TEMP).startsWith('hk-upgrade-'),true);
assert.equal(env.USERPROFILE,home);
assert.equal(env.LOCALAPPDATA,path.join(home,'AppData','Local'));
const root=path.join(env.LOCALAPPDATA,'HakimiDesktop');
const profile=path.join(env.LOCALAPPDATA,'HakimiProfile');
const folder=path.resolve('artifacts/verify/ci');
const report={schema:2,commit:env.GITHUB_SHA,authenticated:false,sources:[],windows:[],defaults:[],
  installations:[],profileChecks:[],switch:{},failure:null};
const originals=[];
const probe=path.join(profile,'.hakimi-ci-'+randomUUID());
function observeProfile(phase) {
  guard(profile);
  assert.ok(fs.statSync(profile).isDirectory());
  if (phase==='initial') {
    guard(probe);
    fs.writeFileSync(probe,randomUUID(),{flag:'wx',flush:true});
  }
  assert.equal(regular(probe)?.size,36);
  const sha256=digest(probe);
  if (phase!=='initial') assert.equal(sha256,report.profileChecks[0].sha256);
  report.profileChecks.push({phase,sha256});
  save();
}
function observeInstallation(phase,info) {
  const sample=inventory(root,phase);
  report.installations.push(sample);
  save();
  assert.equal(sample.staged,false);
  assert.equal(sample.unexpected,0);
  if (info) assert.equal(pending({root,info}),null);
}
function checkSources(phase) {
  for (const {source,original,file,asset,row} of originals) {
    assert.equal(treeDigest(source,{excludeBuildMeta:false}),original);
    assert.equal(digest(file,'sha512','base64'),asset.sha512);
    row.checkedAt.push(phase);
    save();
  }
}
const save=()=>fs.writeFileSync(path.join(folder,'cross-version.json'),JSON.stringify(report,null,2));
let phase='preflight';
function step(name) {
  phase=name;
  save();
  console.log('Signed upgrade observation:',name);
}
function defaults(name) {
  const row=observeDefaults(env,name);
  report.defaults.push(row);
  save();
  assert.ok(allAbsent(row));
}

async function stage(ref,previous) {
  const work=temporary(env.RUNNER_TEMP,'signed-source-');
  let retained=false;
  try {
    step('download-'+ref.version);
    const {file,asset}=await downloadReference(ref,work.dir);
    const row={version:ref.version,build:ref.build,generation:ref.generation,size:asset.size,crc32c:ref.crc32c,
      installerSha512:asset.sha512,digestSource:ref.sha512?'official-manifest':'measured',googleSigned:true};
    report.sources.push(row);
    step('extract-'+ref.version);
    const source=extractInstaller(path.join(process.env.ProgramFiles,'7-Zip','7z.exe'),file,work.dir,asset);
    const original=treeDigest(source,{excludeBuildMeta:false});
    const archive=path.join(source,'resources','app.asar');
    row.sourceSha256=digest(archive);
    step('stage-'+ref.version);
    const result=main(previous?'stage':'install',source,{quiet:true,expectedActive:previous?.id || null,
      target:ref.version,sha512:asset.sha512,revision:env.GITHUB_SHA,branch:env.GITHUB_REF_NAME});
    const id=previous?result.id:result.active;
    assert.ok(uuid.test(id));
    const info=verifyForActivation(root,id);
    assert.equal(info.revision,env.GITHUB_SHA);
    assert.equal(info.version,ref.version);
    assert.equal(info.sourceSha256,row.sourceSha256);
    assert.equal(info.sourceTree,original);
    assert.equal(info.installerSha512,asset.sha512);
    assert.equal(info.stagedFor,previous?.id || null);
    row.identity=buildIdentity(info);
    assert.equal(treeDigest(source,{excludeBuildMeta:false}),original);
    assert.equal(digest(file,'sha512','base64'),asset.sha512);
    row.unchanged=true;
    row.checkedAt=[];
    originals.push({work,source,original,file,asset,row});
    retained=true;
    save();
    return info;
  } finally {if (!retained) work.remove();}
}

async function inspect(phaseName,info,previous,options={}) {
  step(phaseName);
  const record=readState(root);
  assert.equal(record.active,info.id);
  assert.equal(record.previous,previous?.id || null);
  const identity=buildIdentity(info);
  verifyForActivation(root,info.id,identity);
  shortcut(root,record,true);
  const row={phase:phaseName,version:info.version,identity,shortcut:true};
  report.windows.push(row);
  save();
  // Compare the actual selection to the signed, unmodified 2.40.0 source.
  // This exercises the explicit --from path, without installing an official
  // product into a real or simulated default location.
  const diagnostic=require('./doctor').runWindowsDoctor({officialApp:originals[1].source});
  const level=name=>diagnostic.checks.find(item=>item.id===name)?.level || null;
  row.comparison={source:'explicit-directory',official:diagnostic.officialApp,managed:diagnostic.hakimiApp,
    ok:diagnostic.ok,clean:level('official_clean_asar'),signature:level('official_signature'),
    vendor:level('vendor_signature'),sync:level('version_sync'),match:level('source_match')};
  save();
  let expectedPid;
  if (phaseName!=='updated') {
    row.progress='verify-launch';
    save();
    await launchVerified(root,info.id,identity,{expectedRecord:record,start(file,args,launchOptions) {
      assert.equal(file,path.join(versionPath(root,info.id),'Antigravity.exe'));
      assert.deepEqual(args,['--user-data-dir='+profile]);
      const child=spawn(file,args,{...launchOptions,env});
      expectedPid=child.pid;
      row.progress='wait-window';
      save();
      return child;
    }});
    assert.ok(Number.isSafeInteger(expectedPid) && expectedPid>0);
  }
  row.progress='confirm-owner';
  save();
  await inspectClient(root,record,env,row,save,{expectedPid,...options});
  row.progress='closed';
  save();
}

async function run() {
  guard(root);
  guard(profile);
  assert.ok(!fs.existsSync(root) && !fs.existsSync(profile));
  defaults('before');
  const previous=await stage(releases[0],null);
  const updated=await stage(releases[1],previous);
  const from=buildIdentity(previous),to=buildIdentity(updated);
  assert.equal(pending({root,info:previous})?.id,updated.id);
  assert.ok(uuid.test(updated.stageOperation) && updated.stageOperation===readState(root).operation);
  checkSources('installed');
  verifyStage(root,previous.id,updated.id,to);
  report.switch={staged:true,from,to};
  const dir=versionPath(root,previous.id);
  const seal=JSON.parse(builtinAsar.extractFile(path.join(dir,'resources','app.asar'),'dist/hakimi-win-tools.json').toString('utf8'));
  defaults('installed');
  let finished;
  await inspect('initial',previous,null,{async beforeClose(pid) {
    observeProfile('initial');
    step('prepare-helper');
    const {node,file}=verifyWorker(dir,previous,seal,'switch.js');
    report.switch.workerVerified=true;
    const worker=spawn(node,[file,previous.id,updated.id,String(pid),from,to],{
      cwd:dir,env,windowsHide:true,shell:false,detached:true,stdio:['ignore','ignore','ignore','ipc'],
    });
    finished=observeWorker(worker);
    await prepared(worker);
    report.switch.prepared=true;
    step('close-initial');
  }});
  step('wait-helper');
  report.switch.exit=await finished();
  save();
  assert.equal(report.switch.exit,0);
  const result=readJson(path.join(root,'switch-result.json'));
  assert.ok(result.marker===marker && result.ok===true && result.reason==='ready' &&
    result.from===previous.id && result.to===updated.id && uuid.test(result.operation));
  assert.equal(readState(root).operation,result.operation);
  report.switch.result=result.reason;
  assert.equal(regular(path.join(root,'staged.json')),undefined);
  await inspect('updated',updated,previous);
  observeProfile('updated');
  observeInstallation('updated',updated);
  checkSources('updated');
  defaults('updated');
  step('restore-previous');
  main('rollback',undefined,{quiet:true,expectedActive:updated.id});
  assert.notEqual(readState(root).operation,updated.stageOperation);
  assert.equal(pending({root,info:previous}),null);
  await inspect('rollback',previous,updated);
  observeProfile('rollback');
  checkSources('rollback');
  observeInstallation('rollback',previous);
  report.rollbackVerified=true;
  defaults('rollback');
  step('remove');
  assert.ok(profileIdle(root));
  main('uninstall',undefined,{quiet:true,expectedActive:previous.id});
  const retired=readState(root);
  assert.ok(!retired.active && retired.previous===previous.id);
  shortcut(root,retired,true);
  for(const info of [updated,previous]) {
    verifyForActivation(root,info.id,buildIdentity(info));
    main('remove-version',info.id,{quiet:true});
    assert.ok(!fs.existsSync(versionPath(root,info.id)));
  }
  checkSources('removed');
  observeInstallation('removed',null);
  report.removed=true;
  observeProfile('removed');
  report.profileRetained=true;
  defaults('removed');
  step('evaluate');
  assert.ok(upgradeGate(report,env.GITHUB_SHA));
  step('complete');
}
run().finally(()=>{
  for (const {work} of originals) work.remove();
}).catch(error=>{
  // Do not forward exception messages, paths, response bodies or child streams.
  const timing=['early_exit','no_window','exit_timeout'].includes(error?.message) ? error.message : '';
  const code=String(error?.code || timing);
  report.reason=/^(?:SIGNATURE_(?:Start|Exit|Timeout|NotSigned|UnknownError|HashMismatch|NotTrusted|NotSupportedFileFormat|Incompatible|UnexpectedPublisher|Indeterminate|MissingFile|CommandNotFoundException|FileNotFoundException|PSArgumentException|CryptographicException|UnauthorizedAccessException|ParameterBindingException|MethodInvocationException|RuntimeException|ProviderInvocationException|InvalidOperationException)|HTTP_[1-5]\d\d|HELPER_TIMEOUT|TRANSFER_MISMATCH|SHORT_FILE|EPERM|EBUSY|ENOENT|EACCES|ENOSPC|ETIMEDOUT|ECONNRESET|ENOTFOUND|INCOMPATIBLE_ASAR|ERR_ASSERTION|early_exit|no_window|exit_timeout|setup_client_(?:owner|changed|close|exit)|setup_record_changed|PROCESS_OBSERVATION)$/.test(code) ? code : 'UNCLASSIFIED';
  report.failure=phase;
  save();
  console.error('Cross-version observation incomplete:',phase);
  process.exitCode=1;
});
