'use strict';
// Entrypoint for the disposable, public-fork Windows Actions job only.
// No account login and no product data in build artifacts.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {suitePlan,tapResult,exclusions} = require('./ci-policy');
const {tapCases,caseCoverage,featureEvidence,desktopGate}=require('./evidence');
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
const features = JSON.parse(read('feature_list.json'));
const report = {
  commit:env.GITHUB_SHA,ref:env.GITHUB_REF_NAME,
  run:'https://github.com/'+env.GITHUB_REPOSITORY+'/actions/runs/'+env.GITHUB_RUN_ID+'/attempts/'+env.GITHUB_RUN_ATTEMPT,
  started:stamp(),image:env.ImageOS+' '+env.ImageVersion,platform:os.type()+' '+os.release()+' '+process.arch,
  node:process.version,powerShell:env.HK_PS_VERSION,commands:[],excluded:[],verifiedFeatures:[],
  powershellSyntax:JSON.parse(read(path.join(output,'powershell.json'))),
};
const rendererPath='payload/dist/meter-renderer.js';
const originalRenderer=fs.readFileSync(rendererPath);
function snapshot() {
  const lines = [
    '# Windows CI evidence',report.run,'','Commit '+report.commit+' on '+report.ref,
    report.image+' / '+report.platform+' / Node '+report.node+' / pwsh '+report.powerShell,
    '', 'This records command outcomes only. No Google sign-in or authenticated parity verdict.',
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
  if (report.desktop) {
    lines.push('','## Desktop evidence','',
      'Deployment lifecycle · '+(report.desktop.deploymentComplete ? 'recorded' : 'incomplete'),
      'Real desktop controls · '+(report.rendererGate?.observed ? 'observed' : 'unverified'),
      '','| Control | Evidence |','|---|---|');
    for (const [key,seen] of Object.entries(report.desktop.interactions || {})) {
      lines.push('| '+key+' | '+(seen?'observed':'unverified')+' |');
    }
    lines.push('','No live sign-in, cross-version upgrade or coexistence assurance. See lifecycle.json.');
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
  for (const dir of [local,roaming]) fs.mkdirSync(dir,{recursive:true});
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
    if (plan) {
      entry.tap=tapResult(result.stdout||'',plan.minimum);
      entry.cases=tapCases(safe);
      entry.coverage=caseCoverage(plan,entry.cases);
      if (!entry.coverage.complete) entry.tap.complete=false;
    }
    entry.status=entry.exit===0 && !entry.error && (!plan || entry.tap.complete) ? 'ok' : 'failed';
  } catch (error) {
    entry.status='failed';
    entry.error=error.code || 'execution_error';
  }
  entry.ms=Date.now()-start;
  console.log(id,entry.status,'exit',entry.exit,'ms',entry.ms,entry.error||'');
  snapshot();
  return entry.status==='ok';
}

report.rendererBuilt = run('renderer',['scripts/build-renderer.js']);
if (report.rendererBuilt) {
  const generated=fs.readFileSync(rendererPath);
  report.rendererSha256=createHash('sha256').update(generated).digest('hex');
  report.rendererCurrent=originalRenderer.equals(generated);
  // Keep only this generated, project-owned file, even if a later check fails.
  // The tools archive and the source updater still require their own gates.
  if (!report.rendererCurrent) fs.copyFileSync(rendererPath,path.join(output,'meter-renderer.js'),fs.constants.COPYFILE_EXCL);
  require('./toolset').writeManifest(base,env.GITHUB_SHA,env.GITHUB_REF_NAME);
  snapshot();
}
run('sync',['scripts/sync-python-patchers.js','--check']);
for (const name of fs.readdirSync('windows').filter(n=>n.endsWith('.js')).sort()) {
  run('syntax-'+name,['--check','windows/'+name]);
}
for (const file of fs.readdirSync('payload/dist').filter(name=>/^windows-.*\.js$/.test(name)).sort()) {
  run('syntax-payload-'+file,['--check','payload/dist/'+file]);
}
run('doctor-empty',['scripts/doctor.js','--json','--allow-missing']);
const files = fs.readdirSync('test').filter(n=>n.endsWith('.test.js')).sort();
report.missingSuites=Object.keys(exclusions).filter(name=>!files.includes(name+'.test.js'));
for (const file of files) {
  const suite=file.slice(0,-8);
  try {
    const plan=suitePlan(suite,read(path.join('test',file)));
    report.excluded.push(...plan.excluded.map(item=>({...item,file:'test/'+file})));
    run(suite,plan.args,{plan,kind:'regression',requiresBuild:true});
  } catch (error) {
    report.commands.push({id:suite,status:'failed',kind:'scope',reason:error.message,exit:null});
    snapshot();
  }
}
run('layout',['windows/render-smoke.js'],{timeout:240000,kind:'synthetic-layout',requiresBuild:true});
run('lifecycle',['windows/lifecycle.js'],{timeout:720000,kind:'signed-source-window-attempt',requiresBuild:true});
const desktopEvidence=path.join(output,'lifecycle.json');
try {report.desktop=JSON.parse(read(desktopEvidence));} catch {report.desktop=null;}
report.finished=stamp();
report.rendererGate=desktopGate(report.desktop);
report.ok=report.rendererGate.observed && report.desktop?.lifecycleComplete===true && report.powershellSyntax.length>0 && report.powershellSyntax.every(c=>c.ok) &&
  files.length>0 && !report.missingSuites.length && report.commands.every(c=>c.status==='ok');
const index=featureEvidence(features,report.commands);
write('feature-evidence.json',index);
snapshot();
if (!report.ok) process.exitCode=1;
