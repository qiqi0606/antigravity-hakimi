'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {files,identify,verifyManifest,copyTools,writeManifest}=require('../windows/toolset');
const {selectFiles,fetchVerifiedSource,packingInputs,repo,manifestPath}=require('../windows/source');
const {buildRecord}=require('../windows/channel');
const revision='a'.repeat(40),source='b'.repeat(40),branch='windows-parity-unit';
const base=path.resolve(__dirname,'..');
function fixture(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'Windows 来源 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const profile=path.join(root,'build');
  for(const name of files) {
    fs.mkdirSync(path.dirname(path.join(profile,name)),{recursive:true});
    fs.copyFileSync(path.join(base,name),path.join(profile,name));
  }
  // Qualification must re-read actual test names, even in this disposable
  // manifest fixture. No suite is executed here or given real pass credit.
  fs.copyFileSync(path.join(base,'feature_list.json'),path.join(profile,'feature_list.json'));
  for (const dir of ['windows','test']) {
    fs.mkdirSync(path.join(profile,dir),{recursive:true});
    for (const name of fs.readdirSync(path.join(base,dir))) {
      if (dir==='windows' ? !/\.(?:js|ps1)$/.test(name) : !name.endsWith('.test.js')) continue;
      const dest=path.join(profile,dir,name);
      if (!fs.existsSync(dest)) fs.copyFileSync(path.join(base,dir,name),dest);
    }
  }
  const tools=writeManifest(profile,source,branch);
  const plan=require('../windows/qualification').verificationPlan(profile);
  const commands=plan.commands.map(({id,kind,args,plan:scope})=>{
    const command={id,kind,args,executable:'node',status:'ok',exit:0};
    if (scope) {
      command.cases=scope.expected.map(({name},i)=>({title:name,number:i+1,result:'pass'}));
      command.coverage=require('../windows/evidence').caseCoverage(scope,command.cases);
      command.tap={complete:true,tests:scope.minimum,pass:scope.minimum,skipped:0,todo:0,fail:0,cancelled:0};
    }
    return command;
  });
  const report={ok:true,commit:source,ref:branch,rendererCurrent:true,
    rendererSha256:tools.sha256['payload/dist/meter-renderer.js'],rendererBuilt:true,commands,
    nativeSetup:require('./helpers/windows-observations').nativeFixture(source),
    layout:require('./helpers/windows-observations').layoutFixture(),
    upgrade:require('./helpers/windows-observations').upgradeFixture(source),
    upgradeDefaults:require('./helpers/windows-observations').profileFixture(['before','after']),
    runnerDefaults:require('./helpers/windows-observations').profileFixture(['before','after']),
    excluded:plan.excluded,missingSuites:[],powershellSyntax:plan.powershell.map(script=>({script,ok:true,errors:[]})),
    run:'https://github.com/'+repo+'/actions/runs/42/attempts/1',
    desktop:require('./helpers/windows-observations').desktopFixture(source)};
  const env={GITHUB_SHA:source,GITHUB_REF_NAME:branch,GITHUB_REPOSITORY:repo,HK_PUBLIC:'true',
    GITHUB_RUN_ID:'42',GITHUB_RUN_ATTEMPT:'1',GITHUB_EVENT_NAME:'push',RUNNER_ENVIRONMENT:'github-hosted'};
  // A test-only positive control. No login or service call is made.
  report.desktop.authenticated=true;
  report.desktop.interactions.liveQuotaRefresh=true;
  for (const w of report.desktop.windows) Object.assign(w.interaction,{googleContinueVisible:false,signInVisible:false});
  const proof=buildRecord(profile,report,env);
  const request=({corrupt,missing=false}={})=>async(url,options)=>{
    assert.equal(options.maxRedirects,0);
    assert.ok(options.allowUrlFn(url));
    assert.equal(options.allowUrlFn(url+'?changed=1'),false);
    assert.deepEqual(options.headers,{});
    const prefix='https://raw.githubusercontent.com/'+repo+'/';
    assert.ok(url.startsWith(prefix));
    const [sha,...pieces]=url.slice(prefix.length).split('/');
    assert.ok([source,revision].includes(sha));
    const name=pieces.join('/');
    if (name===manifestPath && sha===revision) {
      return missing ? {status:404} : {status:200,buffer:Buffer.from(JSON.stringify(proof))};
    }
    assert.ok(files.includes(name));
    assert.notEqual(name,'windows/HakimiLink.exe','Executable library must come from the verified local package');
    const buffer=fs.readFileSync(path.join(profile,name));
    if (corrupt===sha) buffer[0]^=1;
    return {status:200,buffer};
  };
  return {root,profile,report,proof,env,request};
}
test('only a confirmed Windows push with current renderer and real desktop interactions may produce a manifest',t=>{
  const {proof,profile,report,env}=fixture(t);
  assert.equal(proof.run,42);
  assert.equal(proof.files.length,files.length);
  for (const bad of [{GITHUB_EVENT_NAME:'pull_request'},{HK_PUBLIC:'false'},{GITHUB_SHA:revision},
    {GITHUB_REPOSITORY:'other/repo'},{GITHUB_REF_NAME:'main'},{RUNNER_ENVIRONMENT:'self-hosted'}]) {
    assert.throws(()=>buildRecord(profile,report,{...env,...bad}));
  }
  for (const bad of [{ok:false},{rendererCurrent:false},{commands:[]},{commands:[{status:'not_run',exit:null}]},
    {commands:[{status:'ok',exit:0}]},{commands:report.commands.slice(1)},{missingSuites:['windows-deploy']},
    {run:'another-job'},{powershellSyntax:[]},{runnerDefaults:[]},{excluded:[]},{rendererBuilt:false},
    {desktop:{...report.desktop,lifecycleComplete:false}},
    {desktop:{...report.desktop,authenticated:false}},
    {desktop:{...report.desktop,authenticated:undefined}},
    {desktop:{...report.desktop,interactions:{...report.desktop.interactions,liveQuotaRefresh:false}}},
    {desktop:{...report.desktop,windows:report.desktop.windows.map((w,i)=>i?w:
      {...w,interaction:{...w.interaction,googleContinueVisible:true}})}},
    {upgrade:null},{upgradeDefaults:[]},{upgrade:{...report.upgrade,rollbackVerified:false}},
    {desktop:{...report.desktop,installClick:null}},
    {nativeSetup:{...report.nativeSetup,manifest:'9'.repeat(64)}},
    {desktop:{...report.desktop,interactions:{}}},{rendererSha256:'0'.repeat(64)}]) {
    assert.throws(()=>buildRecord(profile,{...report,...bad},env));
  }
  for (const name of ['main','windows-parity/other','windows-parity-../','windows-parity-bad?x']) {
    assert.throws(()=>identify(revision,name));
  }
});
test('the active packer must match every packaging input used in the approved build',t=>{
  const {proof}=fixture(t);
  assert.equal(selectFiles(proof,revision,branch).length,files.length);
  for(const bad of [{branch:'main'},{source:revision},{files:proof.files.slice(1)},{repository:'other/repo'},
    {desktopControls:false},{accountRefresh:false},{accountRefresh:undefined},{rendererCurrent:false},{event:'pull_request'},{attempt:0}]) {
    assert.throws(()=>selectFiles({...proof,...bad},revision,branch));
  }
  for(const name of packingInputs) {
    const changed=proof.files.map(f=>f.path===name?{...f,sha256:'0'.repeat(64)}:f);
    assert.throws(()=>selectFiles({...proof,files:changed},revision,branch),/打包工具/);
  }
  for (const bad of [{path:'../outside'},{size:100000000},{sha256:'short'}]) {
    assert.throws(()=>selectFiles({...proof,files:[{...proof.files[0],...bad},...proof.files.slice(1)]},revision,branch));
  }
});
test('source retrieval checks both immutable commits and refuses stale or missing proof without the REST API',async t=>{
  const {root,request}=fixture(t),dest=path.join(root,'stage');
  const progress=[];
  await fetchVerifiedSource(dest,revision,branch,(phase,bytes,total)=>progress.push({phase,bytes,total}),request());
  assert.equal(progress.at(-1).bytes,progress.at(-1).total);
  const manifest=verifyManifest(dest);
  assert.equal(manifest.revision,revision);
  fs.writeFileSync(path.join(dest,'unapproved.txt'),'not part of the distribution');
  const installed=path.join(root,'used');
  assert.deepEqual(copyTools(dest,installed),manifest);
  assert.equal(fs.existsSync(path.join(installed,'unapproved.txt')),false);
  fs.appendFileSync(path.join(installed,'payload/dist/meter-renderer.js'),'changed');
  assert.throws(()=>verifyManifest(installed));
  for (const corrupt of [source,revision]) {
    await assert.rejects(fetchVerifiedSource(path.join(root,corrupt),revision,branch,()=>{},request({corrupt})),/构建不符/);
  }
  const missing=path.join(root,'missing');
  await assert.rejects(fetchVerifiedSource(missing,revision,branch,()=>{},request({missing:true})),/尚未确认/);
  assert.equal(fs.existsSync(missing),false);
});

test('Windows downloadable bundle matches the installed manifest and excludes stray files and platform patch helpers',t=>{
  const {root,profile}=fixture(t);
  const {assemble,docs}=require('../windows/package-tools');
  for (const name of docs) fs.copyFileSync(path.join(base,name),path.join(profile,name));
  fs.writeFileSync(path.join(profile,'payload/dist/unlisted.exe'),'not a program');
  fs.writeFileSync(path.join(profile,'windows/not-for-distribution.txt'),'unused');
  const target=path.join(root,'tools');
  assert.throws(()=>assemble(profile,target,revision,branch),/revision/);
  assert.equal(fs.existsSync(target),false);
  const result=assemble(profile,target,source,branch);
  assert.equal(result.revision,source);
  assert.deepEqual(verifyManifest(target),result);
  const packaged=fs.readdirSync(target,{recursive:true})
    .filter(name=>fs.statSync(path.join(target,name)).isFile()).map(name=>name.split(path.sep).join('/')).sort();
  assert.deepEqual(packaged,[...files,'windows/toolset.json',...docs].sort());
  assert.deepEqual(packaged.filter(name=>/\.exe$/i.test(name)),process.platform==='win32'?['windows/HakimiLink.exe']:[]);
  assert.ok(!packaged.some(name=>/unlock|\.asar$|fixture\.js$/.test(name)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(target,'package.json'),'utf8')).license,'MIT');
  assert.throws(()=>assemble(profile,target,source,branch));
});

test('native installer gate requires compiler, staged UI, checked files and a matching snapshot',()=>{
  const {nativeGate}=require('../windows/native-evidence');
  const {nativeFixture}=require('./helpers/windows-observations');
  const {recordList,compileArgs}=require('../windows/build-setup');
  assert.equal(nativeGate(nativeFixture(source),source),true);
  for (const change of [
    x=>{x.compilerExit=null;},x=>{x.windowExit=1;},x=>{x.checks.pop();},x=>{x.commit=revision;},
    x=>{x.files={};},x=>{x.screenshot.width=20;},x=>{x.manifest='';},x=>{x.authenticode=true;},
  ]) {
    const row=nativeFixture(source);
    change(row);
    assert.equal(nativeGate(row,source),false);
  }
  const hash='d'.repeat(64);
  assert.equal(recordList({revision:source,sha256:{'windows/setup.js':hash}},hash),
    source+'\n'+hash+' windows/setup.js\n'+hash+' windows/toolset.json\n');
  assert.throws(()=>recordList({revision:source,sha256:{'windows/setup.js':hash,'../x':hash}},hash));
  const args=compileArgs('src','refs','out','digests');
  assert.ok(args.includes('/platform:x64') && args.includes('/target:winexe'));
  assert.ok(args.some(arg=>arg.endsWith('Window.xaml,Hakimi.Window.xaml')));
});
test('native package copies only the two tested files and rejects any subsequent changes',t=>{
  const {packageInstaller,assemble}=require('../windows/package-tools');
  const {digest}=require('../payload/dist/windows-integrity');
  const {deliverables}=require('../windows/native-evidence');
  const {nativeFixture}=require('./helpers/windows-observations');
  const {profile}=fixture(t);
  const dir=path.join(profile,'artifacts/native-setup');
  const target=path.join(profile,'download');
  fs.mkdirSync(dir,{recursive:true});
  const row=nativeFixture(source);
  const {docs}=require('../windows/package-tools');
  for (const file of docs) fs.copyFileSync(path.join(base,file),path.join(profile,file));
  assemble(profile,target,source,branch);
  row.manifest=digest(path.join(target,'windows/toolset.json'));
  for (const name of deliverables) {
    fs.writeFileSync(path.join(dir,name),'inert '+name);
    row.files[name]=digest(path.join(dir,name));
  }
  fs.writeFileSync(path.join(dir,'extra.exe'),'inert');
  const config=path.join(dir,deliverables[1]);
  fs.appendFileSync(config,'changed');
  assert.throws(()=>packageInstaller(profile,target,row,source),/changed/);
  assert.equal(fs.existsSync(path.join(target,deliverables[0])),false);
  fs.writeFileSync(config,'inert '+deliverables[1]);
  packageInstaller(profile,target,row,source);
  assert.equal(fs.existsSync(path.join(target,'extra.exe')),false);
  for (const name of deliverables) assert.equal(digest(path.join(target,name)),row.files[name]);
});

test('Isolated installer requires a clean signed upgrade and rollback with the only missing observations at sign-in',t=>{
  const {isolatedCandidate}=require('../windows/isolated-build');
  const {verificationPlan}=require('../windows/qualification');
  const {profile,report,env}=fixture(t);
  const plan=verificationPlan(profile);
  const fail=report.commands.find(c=>c.id==='lifecycle');
  Object.assign(fail,{status:'failed',exit:1});
  const gate={observed:false,missing:['quota','defaultUsed','preferenceSurvivesRestart']};
  Object.assign(report,{rendererGate:gate,commandGate:{complete:false,issues:['lifecycle']},verifiedFeatures:[],ok:false});
  Object.assign(report.desktop,{authenticated:false,lifecycleComplete:false,rendererGate:gate});
  Object.assign(report.desktop.interactions,{quota:false,defaultUsed:false,preferenceSurvivesRestart:false,liveQuotaRefresh:false});
  report.desktop.windows[1].mode='tokens';
  for (const w of report.desktop.windows) {
    Object.assign(w,{missingControls:['quota'],preferenceWritten:false});
    Object.assign(w.interaction,{googleContinueVisible:true,quota:false,quotaDotVisible:false,
      defaultUsed:false,remainingSelected:false,toggled:false,restored:false});
  }
  env.GITHUB_ACTIONS='true';
  const eligible=(r=report,e=env)=>isolatedCandidate(plan,r,e);
  assert.equal(eligible(),true);
  assert.throws(()=>buildRecord(profile,report,env),/Missing Windows verification evidence/);
  for (const patch of [{GITHUB_REPOSITORY:'other/repo'},{GITHUB_EVENT_NAME:'pull_request'},
      {GITHUB_RUN_ID:'99'},{HK_PUBLIC:'false'},{RUNNER_ENVIRONMENT:'self-hosted'}]) {
    assert.equal(eligible(report,{...env,...patch}),false);
  }
  for (const mutate of [
    row=>{row.ok=true;},
    row=>{row.rendererCurrent=false;},
    row=>{row.desktop.windows[1].interaction.googleContinueVisible=false;},
    row=>{row.desktop.windows[0].interaction.tokenPanel=false;},
    row=>{row.desktop.windows[0].interaction.panel=false;},
    row=>{row.desktop.windows[0].interaction.settingsSelected=false;},
    row=>{delete row.desktop.windows[1].interaction.dailyReturned;},
    row=>{row.desktop.authenticated=true;},
    row=>{row.desktop.history.unchanged=false;},
    row=>{row.runnerDefaults[1].desktopAbsent=false;},
    row=>{row.desktop.installClick.observerExit=1;},
    row=>{row.upgrade.rollbackVerified=false;},
    row=>{row.commands[0].status='not_run';},
    row=>{row.commands.find(c=>c.id==='lifecycle').signal='SIGTERM';},
    row=>{row.commands.find(c=>c.id==='lifecycle').args=['other.js'];},
  ]) {
    const changed=structuredClone(report);
    mutate(changed);
    assert.equal(eligible(changed),false);
  }
});
