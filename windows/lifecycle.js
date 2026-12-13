'use strict';
// Run exclusively on an empty, disposable hosted runner. No user credentials.
const fs = require('node:fs');
const path = require('node:path');
const {spawn,execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const {main,shortcut,verify,versionPath,guard,digest} = require('./deploy');
const {readCache} = require('./cache');
const {runAction}=require('./setup-observation');
const {observe} = require('./observe');
const {desktopGate,desktopEnvironment,tokenAccess,relaunchMode} = require('./evidence');
const {launchVerified,waitForExit} = require('./switch');
const {readBuild,buildIdentity}=require('../payload/dist/windows-integrity');
const {readState} = require('../payload/dist/windows-state');
const env = process.env;
if (process.platform !== 'win32' || env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
    env.HK_PUBLIC!=='true' || env.GITHUB_REPOSITORY !== 'qiqi0606/antigravity-hakimi') throw Error('Only on authorized hosted Windows Actions');
const root = path.join(env.LOCALAPPDATA,'HakimiDesktop');
const cache = path.join(env.LOCALAPPDATA,'HakimiDownloads');
const profile=path.join(env.LOCALAPPDATA,'HakimiProfile');
const {observeDefaults,allAbsent}=require('./profile-observation');
function sampleDefaults(phase) {
  const row=observeDefaults(env,phase);
  report.defaultLocations.push(row);
  save();
  return allAbsent(row);
}
function preferenceWritten(expected,field='quotaDisplayMode') {
  try {
    const file=path.join(profile,'antigravity-data','custom_plan_v1.json');
    const stat=fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size>1024*1024) return false;
    return JSON.parse(fs.readFileSync(file,'utf8')).uiPreferences?.[field]===expected;
  } catch { return false; }
}
const report={authenticated:false,source:'official-download',crossVersion:false,officialInstalledCoexistence:false,defaultLocations:[],steps:[],windows:[],setup:[],deployment:{actions:[]}};
const logFile=path.resolve('artifacts/verify/ci/lifecycle.json');
function save() { fs.writeFileSync(logFile,JSON.stringify(report,null,2)); }
function step(name) {
  report.steps.push({name,at:new Date().toISOString()});
  console.log(name);
  save();
}
const ps = (command,pid,extra={}) => execFileSync(
  path.join(env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
  ['-NoProfile','-NonInteractive','-Command',command],{
    encoding:'utf8',windowsHide:true,timeout:30000,stdio:['ignore','pipe','pipe'],
    env:{...env,HK_WINDOW_PID:String(pid),...extra},
  }).trim();
function probe(pid,mode) {
  try {
    const observation=JSON.parse(ps(fs.readFileSync(path.join(__dirname,'inspect-window.ps1'),'utf8'),pid,{HK_PROBE_MODE:mode}));
    if (!Object.values(observation).every(v=>typeof v==='boolean')) throw Error('Unexpected observation');
    return {...observation,available:true};
  } catch {return {available:false};}
}
async function launch(id,mode,trial=null,append=null) {
  const dir = versionPath(root,id);
  const app = path.join(dir,'Antigravity.exe');
  const sample={mode,spawned:false,responding:false,cleanClose:false,interaction:null};
  (trial || report).windows.push(sample);
  save();
  const childEnv=desktopEnvironment(env);
  sample.noProfileOverrides=!Object.keys(childEnv).some(k=>/^AG_(?:DIR|CLI_DIR|METER_STATE_DIR)$/i.test(k));
  assert.ok(sample.noProfileOverrides);
  let proc,closed;
  try {
    const expectedRecord=readState(root);
    const identity=buildIdentity(readBuild(root,id));
    await launchVerified(root,id,identity,{
      expectedRecord,
      start(file,args,options) {
        assert.equal(file,app);
        assert.deepEqual(args,['--user-data-dir='+profile]);
        assert.equal(options.cwd,dir);
        assert.equal(options.shell,false);
        proc=spawn(file,[...args,'--force-renderer-accessibility'],{...options,env:childEnv});
        closed=new Promise(resolve=>proc.once('close',resolve));
        proc.once('spawn',()=>{proc.ref();sample.spawned=true;save();});
        return proc;
      },
    });
    sample.verifiedLaunch=true;
    sample.responding=true;
    save();
    // Wait for delayed sidebar mounting without toggling a button twice.
    for (let attempt=0;attempt<4;attempt++) {
      const initial=probe(proc.pid,'observe');
      if ((initial.meter && (trial ? initial.tokens : initial.quota)) || proc.exitCode!==null) break;
      await new Promise(resolve=>setTimeout(resolve,1500));
    }
    sample.interaction=probe(proc.pid,mode);
    sample.missingControls=(trial?['meter','tokens']:['meter','tokens','quota']).filter(id=>sample.interaction[id]!==true);
    save();
    if (trial && append) {
      append();
      // Reopen after the renderer's normal 15-second forced-refresh interval.
      // No renderer hook or test override is installed in the client.
      await new Promise(resolve=>setTimeout(resolve,16500));
      sample.refresh=probe(proc.pid,'historyRefresh');
      save();
    }
    assert.equal(proc.exitCode,null);
    for (const dir of [profile,...['meter','antigravity-data','logs','Crashpad'].map(name=>path.join(profile,name))]) {
      guard(dir);
      assert.ok(fs.lstatSync(dir).isDirectory() && !path.relative(dir,fs.realpathSync(dir)),
        'Managed profile initialization not observed');
    }
    sample.isolatedDirectories=true;
    step('Responsive window and managed directories observed. UI evidence is recorded separately.');
  } finally {
    if (proc?.pid) try {
      if (proc.exitCode===null) ps(
        "$p=Get-Process -Id $env:HK_WINDOW_PID -ErrorAction Stop; if ($p.Path -ne $env:HK_WINDOW_EXE) { throw 'Process changed' }; $p.CloseMainWindow()",
        proc.pid,{HK_WINDOW_EXE:app});
      let timer;
      const code=await Promise.race([closed,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),20000);})]);
      clearTimeout(timer);
      sample.closeExitCode=code;
      if (code!==0) throw Error('No clean close');
      await waitForExit(()=>observe(dir).count===0,{timeout:20000});
      sample.cleanClose=true;
      if (!trial) {
        sample.languageWritten=preferenceWritten(mode==='exercise'?'en':'zh-CN','panelLanguage');
        sample.contextTabWritten=preferenceWritten(mode==='exercise'?'speed':'session','contextTab');
        sample.themeWritten=preferenceWritten(mode==='exercise'?'light':'auto','themeMode');
        sample.presetWritten=preferenceWritten(mode==='exercise'?'blue':'purple','heatPreset');
      }
      sample.preferenceWritten=(mode==='exercise' && sample.interaction?.toggled && preferenceWritten('remaining')) ||
        (mode==='restore' && sample.interaction?.restored && preferenceWritten('used')) || false;
      if (trial) {
        const defaults=observeDefaults(env,mode+'Closed');
        trial.defaults.push(defaults);
        if (!allAbsent(defaults)) throw Error('Unexpected default profile during history observation');
      } else if (!sampleDefaults(mode==='exercise'?'exerciseClosed':'relaunchClosed')) throw Error('Unexpected default profile after window close');
    } finally {proc.unref();save();}
  }
  return sample.interaction;
}
function inspectActivation(action,expected,target) {
  const state=readState(root);
  assert.equal(state.active,expected);
  shortcut(root,state,true);
  report.deployment.actions.push({action,target,verified:true});
  step('Verified shortcut and installation state after '+action);
}
async function run() {
  assert.ok(!fs.existsSync(root) && !fs.existsSync(profile) && !fs.existsSync(cache),'Requires empty environment');
  assert.ok(sampleDefaults('before'),'Unexpected default profile before staging');
  step('Isolated environment confirmed');
  runAction(report.setup,'online');
  const ids = fs.readdirSync(root).filter(id=>/^[0-9a-f-]{36}$/.test(id));
  assert.equal(ids.length,1);
  const first = ids[0];
  const clean = verify(root,first);
  report.officialVersion=clean.version;
  report.sourceSha256=clean.sourceSha256;
  report.revision=clean.revision;
  assert.equal(clean.revision,env.GITHUB_SHA);
  const cached=readCache(cache);
  assert.equal(cached.asset.version,clean.version);
  const original=digest(cached.file);
  step('Verified installed source and matching cache');
  inspectActivation('activate',first,'initial');
  runAction(report.setup,'doctor');
  const doctor=main('doctor',undefined,{quiet:true});
  report.doctor={ok:doctor.ok,checks:doctor.checks.map(({id,level})=>({id,level}))};
  save();
  report.profileInitiallyAbsent=!fs.existsSync(profile);
  assert.ok(sampleDefaults('staged') && report.profileInitiallyAbsent,'Unexpected existing application data');
  save();
  let one={},two={};
  for (let index=0;index<2;index++) {
    try {
      if (!index) one=await launch(first,'exercise');
      else two=await launch(first,relaunchMode(one));
    } catch (error) {
      report.windowFailure=error.code||error.name;
      save();
      // Other installation checks remain useful only when no managed process
      // still owns a version or its profile.
      if (observe(versionPath(root,first)).count!==0) throw error;
      process.exitCode=1;
      break;
    }
  }
  report.interactions={
    meter:one.meter && two.meter || false,
    tokens:tokenAccess(one) && tokenAccess(two),
    defaultUsed:one.defaultUsed===true,
    quota:one.quota && two.quota || false,
    panel:one.panel && one.closePanel || false,
    preferenceSurvivesRestart:one.toggled && two.remainingSelected && two.restored &&
      report.windows.length===2 && report.windows.every(w=>w.preferenceWritten) || false,
    liveQuotaRefresh:false,
  };
  step(report.windowFailure ? 'Window checks incomplete. Continuing isolated deployment checks.' : 'Relaunch recorded. No account or live quota verification.');
  // Rebuild from the verified cache, with no new network request for a source.
  // This is an actual second package of the same version, not a cross-version upgrade.
  runAction(report.setup,'cached');
  const next=readState(root).active;
  assert.notEqual(next,first);
  const installed=verify(root,next);
  assert.equal(installed.sourceSha256,clean.sourceSha256);
  assert.equal(installed.installerSha512,clean.installerSha512);
  assert.equal(installed.version,clean.version);
  assert.equal(installed.revision,clean.revision);
  report.deployment.sameVersionCache=true;
  inspectActivation('activate',next,'cached');
  if (!report.windowFailure) {
    step('Testing synthetic local transcript totals in the cached client');
    try {
      await require('./installed-history').observeHistory({id:next,report,launch,save});
    } catch {
      if (report.history) report.history.failure='history_incomplete';
      save();
      if (observe(versionPath(root,next)).count!==0) throw Error('History client remains open');
    }
  }
  runAction(report.setup,'rollback');
  inspectActivation('rollback',first,'initial');
  runAction(report.setup,'uninstall');
  inspectActivation('uninstall',null,'none');
  assert.equal(digest(cached.file),original);
  assert.equal(digest(path.join(root,first,'resources','app.asar')),clean.hashes[path.join('resources','app.asar')]);
  report.deployment.cacheAndOriginalIntact=true;
  main('remove-version',next);
  main('remove-version',first);
  for (const id of [next,first]) assert.ok(!fs.existsSync(versionPath(root,id)));
  report.deployment.managedVersionsRemoved=true;
  report.deployment.profileRetained=fs.existsSync(profile);
  if (!report.windowFailure) assert.ok(report.deployment.profileRetained);
  step('Both managed versions removed. Isolated profile and verified source preserved.');
  assert.ok(sampleDefaults('uninstalled'),'Unexpected default profile after uninstall');
  report.deploymentComplete=!report.windowFailure && doctor.ok;
  // Reinstall through the same packaged WPF program a user will receive.
  // A successful CLI transaction does not satisfy this separate observation.
  step('Starting installer UI from a verified cache after uninstall');
  await require('./setup-journey').exerciseSetup({clean,original,report,save});
  step('Observed installer activation, client response, clean close and removal');
  report.rendererGate=desktopGate(report);
  report.lifecycleComplete=report.rendererGate.observed;
  save();
  if (!report.lifecycleComplete) {
    console.error('Unverified real desktop observations',report.rendererGate.missing.join(', '));
    process.exitCode=1;
  }
}
run().catch(error=>{
  report.lifecycleComplete=false;
  report.failure=error.code||error.name;
  save();
  console.error('Windows lifecycle failed:',report.failure,error.message);
  process.exitCode=1;
});
