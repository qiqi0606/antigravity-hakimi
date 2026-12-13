'use strict';
// Hosted runner only. Exercise the unmodified downloadable GUI, with no
// command-line test mode or runtime override, after normal uninstallation.
const fs=require('node:fs');
const path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const {isDeepStrictEqual}=require('node:util');
const {main,shortcut,verifyForActivation,versionPath,digest}=require('./deploy');
const {profileIdle,observe}=require('./observe');
const {waitForExit,waitForWindow}=require('./switch');
const {desktopEnvironment}=require('./evidence');
const {observeDefaults,allAbsent}=require('./profile-observation');
const {assemble,packageInstaller}=require('./package-tools');
const {executable,readNative,uiChecks,validInteraction}=require('./native-evidence');
const {readCache}=require('./cache');
const {readState,guard,regular,uuid}=require('../payload/dist/windows-state');

function requireResult(condition,code) {
  if (!condition) throw Object.assign(Error('Native installation could not be confirmed'),{code});
}

function powershell(env,script,extra,timeout=20000) {
  return spawnSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',script],{
      encoding:'utf8',timeout,windowsHide:true,shell:false,maxBuffer:32768,
      stdio:['ignore','pipe','pipe'],env:{...env,...extra},
    });
}

function parseInteraction(result) {
  if (typeof result?.stdout!=='string' || !result.stdout.trim()) return {issue:'empty'};
  let raw;
  try { raw=JSON.parse(result.stdout); } catch { return {issue:'invalid_json'}; }
  if (!raw || typeof raw!=='object' || Array.isArray(raw) || Object.keys(raw).length!==uiChecks.length ||
      !uiChecks.every(k=>typeof raw[k]==='boolean')) return {issue:'invalid_fields'};
  // Only the fixed boolean fields and fixed diagnostic names may be recorded.
  return {ui:Object.fromEntries(uiChecks.map(k=>[k,raw[k]]))};
}
function readInteraction(result) {return parseInteraction(result).ui||null;}

// setup-node selects the runner's PATH. The shipped Windows GUI uses
// Program Files, which can be a different installation and version.
function machineNode(result) {
  requireResult(result?.status===0 && !result.error && !result.signal &&
    typeof result.stdout==='string','setup_runtime_probe');
  const fields=/^([a-z0-9]+)\|([a-z0-9]+)\|(\d+\.\d+\.\d+)$/.exec(result.stdout.trim());
  requireResult(fields,'setup_runtime_probe');
  requireResult(fields[1]==='win32' && fields[2]==='x64','setup_runtime_arch');
  requireResult(require('./setup').supportedNode(fields[3]),'setup_runtime_version');
  return {platform:fields[1],arch:fields[2],version:fields[3],exit:result.status};
}
function inspectRuntime(env) {
  const file=path.join(process.env.ProgramFiles,'nodejs','node.exe');
  let stat;
  try {stat=regular(file);} catch {requireResult(false,'setup_runtime_path');}
  requireResult(stat,'setup_machine_node');
  const sha256=digest(file);
  const result=spawnSync(file,[
    '-p',"process.platform+'|'+process.arch+'|'+process.versions.node",
  ],{cwd:env.RUNNER_TEMP,env,shell:false,windowsHide:true,encoding:'utf8',timeout:15000,maxBuffer:512});
  return {file,observation:{...machineNode(result),sha256}};
}

async function useSetup(dir,env,row,save) {
  const file=path.join(dir,executable);
  const script=fs.readFileSync(path.join(__dirname,'inspect-setup.ps1'),'utf8');
  const instance=spawn(file,[],{cwd:dir,env,stdio:'ignore',windowsHide:false,shell:false});
  const finished=new Promise(resolve=>instance.once('close',resolve));
  try {
    await new Promise((resolve,reject)=>{instance.once('spawn',resolve);instance.once('error',reject);});
    const command=powershell(env,script,{
      HK_SETUP_PID:String(instance.pid),HK_SETUP_HASH:row.files[executable],HK_SETUP_VERSION:row.version,
    },390000);
    row.observerExit=command.status;
    const line=/^HK_SETUP_AT=([1-9][0-9]{0,3})$/m.exec(command.stderr||'');
    if (line) row.observerLine=Number(line[1]);
    const snapshot=parseInteraction(command);
    row.ui=snapshot.ui||null;
    if (snapshot.issue) row.observerIssue=snapshot.issue;
    save();
    if (row.ui?.setupClosed) {
      let timer;
      try {
        row.installerExit=await Promise.race([finished,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),10000);})]);
      } finally {clearTimeout(timer);}
      save();
    }
    requireResult(!command.error && !command.signal && command.status===0 && validInteraction(row.ui) &&
      row.installerExit===0,'setup_interaction');
  } finally {
    // Never terminate an unconfirmed window or in-flight installation.
    instance.unref();
  }
}

const findClient=[
  "$ErrorActionPreference='Stop'",
  '$matchesFound = @()',
  'foreach ($candidate in [Diagnostics.Process]::GetProcessesByName("Antigravity")) {',
  '  try {',
  '    if ($candidate.HasExited -or $candidate.MainWindowHandle -eq 0) { continue }',
  '    if ($candidate.MainModule.FileName -eq $env:HK_CLIENT_EXE -and $candidate.Responding) {',
  '      $matchesFound += $candidate.Id',
  '    }',
  '  } catch { if (!$candidate.HasExited) { throw } } finally { $candidate.Dispose() }',
  '}',
  'if ($matchesFound.Count -ne 1) { throw "Missing or ambiguous managed window" }',
  '$matchesFound[0]',
].join('\n');
const closeClient=[
  "$ErrorActionPreference='Stop'",
  '$client = [Diagnostics.Process]::GetProcessById([int]$env:HK_CLIENT_PID)',
  'try {',
  '  $null = $client.Handle',
  '  if ($client.HasExited -or $client.MainWindowHandle -eq 0 -or !$client.Responding -or',
  '      $client.MainModule.FileName -ne $env:HK_CLIENT_EXE) { throw "Window changed" }',
  '  if (!$client.CloseMainWindow() -or !$client.WaitForExit(30000)) { throw "Shutdown incomplete" }',
  '  $client.ExitCode',
  '} finally { $client.Dispose() }',
].join('\n');

async function inspectClient(root,record,env,row,save,{expectedPid,beforeClose}={}) {
  const dir=versionPath(root,record.active);
  const file=path.join(dir,'Antigravity.exe');
  const extra={HK_CLIENT_EXE:file};
  const owner=powershell(env,findClient,extra);
  requireResult(owner.status===0 && !owner.error && /^[1-9]\d{0,9}$/.test(owner.stdout.trim()),'setup_client_owner');
  const pid=Number(owner.stdout.trim());
  if (expectedPid!==undefined) requireResult(expectedPid===pid,'setup_client_changed');
  if (row.progress) { row.progress='confirm-response'; save(); }
  await waitForWindow(()=>{
    const observed=observe(dir,pid);
    return {running:observed.count>0,responding:observed.responding};
  },{timeout:25000});
  row.clientResponsive=true;
  save();
  requireResult(isDeepStrictEqual(record,readState(root)),'setup_record_changed');
  if (beforeClose) {
    await beforeClose(pid);
    requireResult(isDeepStrictEqual(record,readState(root)),'setup_record_changed');
  }
  const close=powershell(env,closeClient,{...extra,HK_CLIENT_PID:String(pid)},39000);
  requireResult(close.status===0 && !close.error && /^-?\d+$/.test(close.stdout.trim()),'setup_client_close');
  row.clientExit=Number(close.stdout.trim());
  requireResult(row.clientExit===0,'setup_client_exit');
  // After a prepared switch a different version can already be running.
  await waitForExit(()=>beforeClose ? observe(dir).count===0 : profileIdle(root),{timeout:30000});
  row.fullyClosed=true;
  save();
}

async function exerciseSetup({clean,original,report,save}) {
  const env=desktopEnvironment(process.env);
  if (process.platform!=='win32' || process.arch!=='x64' || env.GITHUB_ACTIONS!=='true' ||
      env.RUNNER_ENVIRONMENT!=='github-hosted' || env.HK_PUBLIC!=='true' ||
      env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi' || clean.revision!==env.GITHUB_SHA ||
      env.LOCALAPPDATA!==path.join(env.RUNNER_TEMP,'中文 用户','AppData','Local')) {
    throw Error('Only the isolated hosted Windows lifecycle may start setup');
  }
  const base=path.resolve(__dirname,'..');
  const folder=path.join(base,'artifacts/verify/ci');
  const root=path.join(env.LOCALAPPDATA,'HakimiDesktop');
  const cache=path.join(env.LOCALAPPDATA,'HakimiDownloads');
  const profile=path.join(env.LOCALAPPDATA,'HakimiProfile');
  const dir=path.join(env.RUNNER_TEMP,'哈基米 安装验收');
  const record=readNative(folder);
  const row=report.installClick={
    commit:clean.revision,version:clean.version,sourceSha256:clean.sourceSha256,observerExit:null,
    installerExit:null,clientExit:null,source:'cached',files:record?.files,manifest:record?.manifest,
  };
  const snapshot=()=>{
    fs.writeFileSync(path.join(folder,'install-click.json'),JSON.stringify(row,null,2));
    save();
  };
  snapshot();
  try {
    for (const location of [root,profile,dir,cache]) guard(location);
    requireResult(record && !fs.existsSync(dir) && readState(root).active===null && profileIdle(root) &&
      allAbsent(observeDefaults(env,'beforeInstallClick')),'setup_environment');
    const before=readCache(cache);
    requireResult(before && before.asset.sha512===clean.installerSha512 && digest(before.file)===original,
      'setup_missing_cache');
    const runtime=inspectRuntime(env);
    row.runtime=runtime.observation;
    snapshot();
    assemble(base,dir,env.GITHUB_SHA,env.GITHUB_REF_NAME);
    packageInstaller(base,dir,record,env.GITHUB_SHA);
    row.packaged=true;
    snapshot();
    await useSetup(dir,env,row,snapshot);
    const current=readState(root);
    requireResult(uuid.test(current.active) && current.active!==clean.id,'setup_wrong_version');
    const fresh=verifyForActivation(root,current.active);
    requireResult(fresh.revision===clean.revision && fresh.version===clean.version &&
      fresh.sourceSha256===clean.sourceSha256 && fresh.installerSha512===clean.installerSha512,'setup_source_changed');
    requireResult(typeof fresh.node==='string' && !path.relative(runtime.file,fresh.node) &&
      fresh.nodeHash===row.runtime.sha256 && digest(runtime.file)===row.runtime.sha256,'setup_runtime_changed');
    row.runtimeVerified=true;
    row.buildVerified=true;
    shortcut(root,current,true);
    row.shortcutVerified=true;
    snapshot();
    await inspectClient(root,current,env,row,snapshot);
    main('uninstall',undefined,{quiet:true,expectedRecord:current});
    const removed=readState(root);
    requireResult(!removed.active && removed.previous===fresh.id,'setup_deactivation');
    shortcut(root,removed,true);
    row.deactivated=true;
    main('remove-version',fresh.id,{quiet:true});
    requireResult(!fs.existsSync(versionPath(root,fresh.id)) && fs.existsSync(profile),'setup_removal');
    row.removedAndProfileRetained=true;
    const after=readCache(cache);
    requireResult(isDeepStrictEqual(before,after) && digest(after.file)===original,'setup_cache_changed');
    row.cacheIntact=true;
    row.defaultLocationsAbsent=allAbsent(observeDefaults(env,'afterInstallClick'));
    snapshot();
  } catch (error) {
    row.failure=/^setup_[a-z_]+$/.test(error.code || '') ? error.code : 'setup_unconfirmed';
    snapshot();
    throw Error('Native installation journey incomplete');
  }
}
module.exports={exerciseSetup,readInteraction,parseInteraction,machineNode,inspectClient};
