'use strict';
// Entrypoint for the disposable, public-fork Windows Actions job only.
// No account login and no product data in build artifacts.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {tapResult} = require('./ci-policy');
const {verificationPlan,commandGate,rawEvidence}=require('./qualification');
const {readLayout,layoutGate,captures}=require('./layout-evidence');
const {observeDefaults,allAbsent,observedAt,runnerChecks}=require('./profile-observation');
const {tapCases,caseCoverage,featureEvidence,desktopGate,signedInEvidence}=require('./evidence');
const env=process.env;
if (process.platform!=='win32' || process.arch!=='x64' || env.GITHUB_ACTIONS!=='true' ||
    env.HK_PUBLIC!=='true' || env.RUNNER_ENVIRONMENT!=='github-hosted' ||
    env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi' || !/^windows-parity(?:-[\w.-]+)?$/.test(env.GITHUB_REF_NAME) ||
    !/^[0-9a-f]{40}$/.test(env.GITHUB_SHA)) throw Error('Requires authorized public Windows hosted CI');
const base = path.resolve(__dirname,'..');
process.chdir(base);
const output = path.resolve('artifacts/verify/ci');
fs.mkdirSync(output,{recursive:true});
const read = file=>fs.readFileSync(file,'utf8');
const write = (file,data)=>fs.writeFileSync(path.join(output,file),typeof data==='string' ? data : JSON.stringify(data,null,2));
const stamp = () => new Date().toISOString();
const plan=verificationPlan(base);
const {features}=plan;
const report = {
  commit:env.GITHUB_SHA,ref:env.GITHUB_REF_NAME,
  run:'https://github.com/'+env.GITHUB_REPOSITORY+'/actions/runs/'+env.GITHUB_RUN_ID+'/attempts/'+env.GITHUB_RUN_ATTEMPT,
  started:stamp(),image:env.ImageOS+' '+env.ImageVersion,platform:os.type()+' '+os.release()+' '+process.arch,
  node:process.version,powerShell:env.HK_PS_VERSION,commands:[],excluded:plan.excluded,missingSuites:plan.missing,verifiedFeatures:[],
  powershellSyntax:JSON.parse(read(path.join(output,'powershell.json'))),
};
const rendererPath='payload/dist/meter-renderer.js';
const originalRenderer=fs.readFileSync(rendererPath);
const phase=process.argv[2] || 'all';
if (!['all','renderer','resume','suites','clients'].includes(phase)) throw Error('Unknown verification phase');
const boundary=plan.commands.findIndex(task=>task.id==='lifecycle');
if (boundary<1 || plan.commands[boundary-1].id!=='layout') throw Error('Unknown test ordering');
if (['resume','suites','clients'].includes(phase)) {
  const file=name=>fs.readFileSync(path.join(output,name));
  Object.assign(report,require('./renderer-stage').resumeRenderer({
    bytes:file('commands.json'),recordSha:env.HK_RENDERER_RECORD,report,task:plan.commands[0],
    renderer:originalRenderer,log:file('renderer.txt'),manifest:require('./toolset').verifyManifest(base),
  },phase==='clients'?plan.commands.slice(0,boundary):undefined));
}
function snapshot() {
  const lines = [
    '# Windows CI evidence',report.run,'','Commit '+report.commit+' on '+report.ref,
    report.image+' / '+report.platform+' / Node '+report.node+' / pwsh '+report.powerShell,
    '', 'This records command outcomes only. No Google sign-in or authenticated parity verdict.',
    'Signed 2.39.0 → 2.40.0 → 2.39.0 transition · '+
      (report.upgrade && require('./upgrade-evidence').upgradeGate(report.upgrade,report.commit) ?
        '[observed](cross-version.json)' : 'unverified'),
    'Installer window and exact package digests · '+(report.nativeSetup?.windowExit===0 ? 'recorded' : 'unconfirmed'),
    'Renderer in branch equals CI output · '+(report.rendererCurrent===true ? 'yes' : 'unconfirmed'),
    '', '| Attempt | Exit | Applicable TAP passes | Skips and TODOs | Result |','|---|---|---|---|---|',
  ];
  for (const check of report.powershellSyntax) lines.push('| '+check.script+' parser | — | — | — | '+(check.ok?'ok':'failed')+' |');
  for (const r of report.commands) {
    const tap=r.tap;
    lines.push('| '+r.id+' | '+(r.exit??'—')+' | '+(tap?.pass??'—')+' | '+
      (tap ? [tap.skipped,tap.todo,tap.cancelled].join(' / ') : '—')+' | '+r.status+' |');
    if (r.coverage && !r.coverage.complete) {
      lines.push('| '+r.id+' case mismatch | — | '+r.coverage.missing.length+' missing | '+
        r.coverage.unexpected.length+' unexpected | '+r.coverage.duplicates.length+' repeated |');
    }
  }
  if (report.commandGate?.issues.length) lines.push('','Incomplete command evidence · '+report.commandGate.issues.join(', '));
  if (report.rawEvidence?.issues.length) lines.push('','Missing or inconsistent raw evidence · '+report.rawEvidence.issues.join(', '));
  if (report.missingSuites.length) lines.push('','Missing test files · '+report.missingSuites.join(', '));
  if (report.layout) {
    lines.push('','## Synthetic Edge evidence','','No desktop session or real account was used here.',
      '','| Scene | Scale | PNG | Captured |','|---|---|---|---|');
    for (const [index,sample] of report.layout.entries()) {
      const {base,scene,scale}=captures[index];
      lines.push('| '+scene+' | '+scale+' | '+(sample?'['+base+']('+base+'.png)':'missing or changed')+
        ' | '+(sample?.ok?'yes':'unverified')+' |');
    }
  }
  if (report.desktop) {
    lines.push('','## Desktop evidence','',
      'Deployment lifecycle · '+(report.desktop.deploymentComplete ? 'recorded' : 'incomplete'),
      'Installation from the packaged window · '+(require('./native-evidence').sameInstaller(report.desktop,report.nativeSetup,report.commit) ? '[observed](install-click.json)' : 'unverified'),
      'Real desktop controls · '+(report.rendererGate?.observed ? 'observed' : 'unverified'),
      '','| Control | Evidence |','|---|---|');
    for (const [key,seen] of Object.entries(report.desktop.interactions || {})) {
      lines.push('| '+key+' | '+(seen?'observed':'unverified')+' |');
    }
    for (const [index,sample] of (report.desktop.windows || []).entries()) {
      if (sample.interaction?.googleContinueVisible || sample.interaction?.signInVisible) {
        lines.push('','Window '+(index+1)+' · sign-in control visible. No sign-in attempted. This does not satisfy any meter, quota or account gate.');
      }
      const absent=sample.missingControls?.join(', ') || (sample.interaction?.available ? 'none observed missing' : 'probe unavailable');
      lines.push('','Launch '+(index+1)+' · '+sample.mode+' · missing controls · '+absent);
    }
    lines.push('','Interactive account checks and installed coexistence require separate evidence. The signed upgrade record is in cross-version.json.');
  }
  lines.push('','## Outside the applicable Windows suites','','Unexecuted entries have no pass credit. See commands.json for exact arguments, timings and source lines.','');
  for (const e of report.excluded) lines.push('- '+e.file+' L'+e.line+' · '+e.name+' · '+e.reason);
  write('results.md',lines.join('\n')+'\n');
  write('commands.json',report);
}

// No runner authentication or build service variables are forwarded to
// desktop binaries, test fixtures or their subprocesses.
function isolatedEnv(id) {
  const child = {};
  const safeKeys=new Set(('PATH PATHEXT SYSTEMROOT SYSTEMDRIVE WINDIR COMSPEC PROGRAMFILES PROGRAMFILES(X86) PROGRAMW6432 '+
    'COMMONPROGRAMFILES COMMONPROGRAMFILES(X86) COMMONPROGRAMW6432 PROGRAMDATA PSModulePath USERNAME '+
    'PROCESSOR_ARCHITECTURE NUMBER_OF_PROCESSORS PUBLIC GITHUB_ACTIONS GITHUB_REPOSITORY GITHUB_SHA GITHUB_REF_NAME '+
    'RUNNER_ENVIRONMENT HK_PUBLIC').toUpperCase().split(' '));
  for (const [key,value] of Object.entries(env)) if (safeKeys.has(key.toUpperCase())) child[key]=value;
  const root = fs.mkdtempSync(path.join(env.RUNNER_TEMP,'hk-'+id+'-'));
  const home = path.join(root,'中文 用户');
  const local = path.join(home,'AppData/Local'), roaming = path.join(home,'AppData/Roaming');
  for (const dir of [local,roaming,path.join(home,'Desktop')]) fs.mkdirSync(dir,{recursive:true});
  return Object.assign(child,{HOME:home,USERPROFILE:home,LOCALAPPDATA:local,APPDATA:roaming,
    TEMP:root,TMP:root,RUNNER_TEMP:root,AG_METER_STATE_DIR:path.join(home,'计量器'),
    AG_DIR:path.join(home,'application'),PYTHONUTF8:'1',CI:'true',NO_COLOR:'1'});
}

function run(id,args,{timeout=150000,plan,kind='tool',requiresBuild=false}={}) {
  const entry={id,kind,executable:'node',args,started:stamp(),status:'not_run',exit:null};
  report.commands.push(entry);
  snapshot();
  if (requiresBuild && !report.rendererBuilt) {
    entry.reason='renderer_build_failed';
    snapshot();
    return false;
  }
  const upgrade=kind==='signed-source-upgrade';
  const desktop=kind==='signed-source-window-attempt' || upgrade;
  const locations=upgrade?'upgradeDefaults':'runnerDefaults';
  const observations=upgrade?'upgrade-profile.json':'runner-profile.json';
  if (desktop) {
    // Only the enclosing process observes the real runner profile. Its
    // original location is not forwarded to the desktop or uploaded.
    report[locations]=[observeDefaults(env,'before')];
    write(observations,report[locations]);
    if (!allAbsent(report[locations][0])) {
      entry.reason='runner_profile_not_empty_or_inaccessible';
      snapshot();
      return false;
    }
  }
  const start=Date.now();
  try {
    const result = spawnSync(process.execPath,args,{cwd:base,env:isolatedEnv(id),encoding:'utf8',timeout,
      windowsHide:true,shell:false,maxBuffer:16*1024*1024});
    entry.exit=result.status;
    entry.error=result.error?.code||null;
    entry.signal=result.signal||null;
    const log=String(result.stdout||'')+'\n'+String(result.stderr||'');
    // Logs are produced with synthetic profiles and no credentials. Omit
    // high-entropy authorization-shaped values and URL query strings as well.
    const safe=log.replace(/(https?:\/\/[^\s?#]+)\?[^\s]+/gi,'$1?[omitted]')
      .replace(/^.*(?:authorization\s*:|set-cookie\s*:|access_token\s*[:=]|refresh_token\s*[:=]).*$/gim,'[omitted]');
    write(id+'.txt',safe);
    entry.logSha256=createHash('sha256').update(safe,'utf8').digest('hex');
    if (plan) {
      entry.tap=tapResult(safe,plan.minimum);
      entry.cases=tapCases(safe);
      entry.coverage=caseCoverage(plan,entry.cases);
      if (!entry.coverage.complete) entry.tap.complete=false;
    }
    entry.status=entry.exit===0 && !entry.error && (!plan || entry.tap.complete) ? 'ok' : 'failed';
  } catch (error) {
    entry.status='failed';
    entry.error=error.code || 'execution_error';
  }
  if (desktop) {
    report[locations].push(observeDefaults(env,'after'));
    write(observations,report[locations]);
    if (!observedAt(report[locations],runnerChecks)) {
      entry.status='failed';
      entry.reason='runner_profile_changed_or_inaccessible';
    }
  }
  entry.ms=Date.now()-start;
  console.log(id,entry.status,'exit',entry.exit,'ms',entry.ms,entry.error||'');
  snapshot();
  return entry.status==='ok';
}

for (const task of plan.commands.slice(report.commands.length,phase==='suites'?boundary:undefined)) {
  if (task.reason) {
    report.commands.push({id:task.id,kind:task.kind,executable:'node',args:task.args,
      status:'not_run',exit:null,reason:task.reason});
    snapshot();
    continue;
  }
  const ok=run(task.id,task.args,task);
  if (task.kind==='native-setup') {
    const {readNative,nativeGate}=require('./native-evidence');
    report.nativeSetup=readNative(output);
    if (ok && !nativeGate(report.nativeSetup,report.commit)) {
      report.commands.at(-1).status='failed';
      report.commands.at(-1).reason='incomplete_installer_observations';
    }
    snapshot();
  }
  if (task.kind==='synthetic-layout') {
    report.layout=readLayout(output);
    if (ok && !layoutGate(report.layout)) {
      report.commands.at(-1).status='failed';
      report.commands.at(-1).reason='incomplete_synthetic_captures';
    }
    snapshot();
  }
  if (task.kind==='signed-source-upgrade') {
    try {report.upgrade=JSON.parse(read(path.join(output,'cross-version.json')));}
    catch {report.upgrade=null;}
    if (ok && !require('./upgrade-evidence').upgradeGate(report.upgrade,report.commit)) {
      report.commands.at(-1).status='failed';
      report.commands.at(-1).reason='incomplete_upgrade';
    }
    snapshot();
  }
  if (task.id!=='renderer') continue;
  report.rendererBuilt=ok;
  if (!ok) continue;
  const generated=fs.readFileSync(rendererPath);
  report.rendererSha256=createHash('sha256').update(generated).digest('hex');
  report.rendererCurrent=originalRenderer.equals(generated);
  // A generated comparison file is evidence, never a verified build.
  if (!report.rendererCurrent) fs.copyFileSync(rendererPath,path.join(output,'meter-renderer.js'),fs.constants.COPYFILE_EXCL);
  require('./toolset').writeManifest(base,env.GITHUB_SHA,env.GITHUB_REF_NAME);
  snapshot();
  // All files are synchronous and closed. The next workflow step uploads
  // the comparison bytes before the longer suites run on this same VM.
  if (phase==='renderer') return;
}
if (phase==='suites') return;
const desktopEvidence=path.join(output,'lifecycle.json');
try {report.desktop=JSON.parse(read(desktopEvidence));} catch {report.desktop=null;}
report.finished=stamp();
report.rendererGate=desktopGate(report.desktop);
report.commandGate=commandGate(plan,report);
report.rawEvidence=rawEvidence(plan,report,output);
report.ok=report.rawEvidence.complete && report.rendererGate.observed && report.desktop?.lifecycleComplete===true &&
  report.desktop.revision===report.commit && signedInEvidence(report.desktop) && report.commandGate.complete;
const index=featureEvidence(features,report.commands);
write('feature-evidence.json',index);
snapshot();
if (!report.ok) {
  // commands.json remains the full acceptance record. Classify a known
  // sign-in prerequisite only after checking every other result and log.
  if (phase==='clients' && require('./isolated-build').assembleIsolated(base,env)) {
    fs.appendFileSync(env.GITHUB_OUTPUT,'awaiting_sign_in=true\n');
    fs.appendFileSync(env.GITHUB_STEP_SUMMARY,[
      '## Windows x64 构建及未登录桌面检查通过，账户验收待登录',
      '实际登录、额度刷新、默认已用显示与切换偏好的重启恢复未通过验收。',
      '保留原始退出码和缺项，完整验收为 false。仅提供隔离验收包，不发布正式构建或更新清单。',
      '',
    ].join('\n'));
    console.log('::notice::Offline checks passed. Account checks require sign-in and remain unverified.');
  } else process.exitCode=1;
}
