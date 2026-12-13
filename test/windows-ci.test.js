'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {suitePlan,tapResult,exclusions}=require('../windows/ci-policy');

test('a skipped, truncated, cancelled, empty or TODO TAP run cannot meet the Windows evidence requirement',()=>{
  const complete=['TAP version 13','1..2','# tests 2','# pass 2','# fail 0','# skipped 0','# cancelled 0','# todo 0'].join('\n');
  assert.equal(tapResult(complete,2).complete,true);
  assert.equal(tapResult(complete,3).complete,false);
  assert.equal(tapResult('',1).complete,false);
  assert.equal(tapResult(complete+'\n# pass 2',2).complete,false);
  for (const name of ['fail','skipped','cancelled','todo']) {
    assert.equal(tapResult(complete.replace(name+' 0',name+' 1'),1).complete,false);
  }
});
test('predeclared Windows exclusions are enumerated per source line and never silently remove new cases',()=>{
  for (const suite of Object.keys(exclusions)) {
    const source=fs.readFileSync(path.join(__dirname,suite+'.test.js'),'utf8');
    const plan=suitePlan(suite,source);
    assert.ok(plan.excluded.length>0);
    assert.ok(plan.excluded.every(e=>e.line>0 && e.credit===false && e.reason));
    const pattern=new RegExp(plan.args.find(arg=>arg.startsWith('--test-skip-pattern=')).split('=')[1]);
    assert.ok(plan.excluded.every(e=>pattern.test(e.name)));
    assert.equal(pattern.test('Windows synthetic fixture'),false);
    for (const {name} of plan.excluded) {
      assert.equal(pattern.test(name+' - Windows synthetic fixture'),false);
    }
    assert.equal(plan.minimum+1,suitePlan(suite,source+"\ntest('Windows synthetic fixture',()=>{});\n").minimum);
  }
  assert.throws(()=>suitePlan('asar-and-pruning',''),/obsolete/);
});
test('new suites run unfiltered by default',()=>{
  const unknown = suitePlan('additional',"test('custom',()=>{});");
  assert.equal(unknown.minimum,1);
  assert.deepEqual(unknown.excluded,[]);
  assert.equal(unknown.args.at(-1),'test/additional.test.js');
});

test('Windows case evidence rejects substitutions, omissions, repeats, unexpected directives and unsupported dynamic names',()=>{
  const {tapCases,caseCoverage}=require('../windows/evidence');
  const plan=suitePlan('fixture',"test('alpha #1',()=>{});\ntest('beta',()=>{});");
  const ok=tapCases("ok 1 - alpha \\#1\nok 2 - beta\n");
  assert.equal(caseCoverage(plan,ok).complete,true);
  for (const rows of [ok.slice(1),[ok[0],{...ok[1],title:'other'}],
      [ok[0],{...ok[1],title:'alpha #1'}],[ok[0],{...ok[1],result:'skip'}],
      [ok[0],{...ok[1],number:4}],[]]) {
    assert.equal(caseCoverage(plan,rows).complete,false);
  }
  assert.throws(()=>suitePlan('fixture','test(makeTitle(),()=>{});'),/dynamic/);
  assert.throws(()=>suitePlan('fixture',"test('dup',()=>{});\ntest('dup',()=>{});"),/Duplicate/);
  const name='macos-window-reopen';
  const source=fs.readFileSync(path.join(__dirname,name+'.test.js'),'utf8');
  const titles=suitePlan(name,source).expected.map(item=>item.name);
  for(const key of ['linux','win32']) assert.ok(titles.some(t=>t.startsWith(key+' retains background')));
});

test('Windows CI reports missing mandatory files and undeclared feature references before scheduling tests',()=>{
  const {inventory,required}=require('../windows/qualification');
  const files=required.filter(id=>id!=='windows-state').map(id=>id+'.test.js');
  files.push('extra-fixture.test.js');
  const list=inventory(files,[{verify_cmd:'node --test test/windows-state.test.js test/windows-missing.test.js && node windows/lifecycle.js'}]);
  assert.deepEqual(list.filter(row=>row.missing).map(row=>row.id),['windows-missing','windows-state']);
  assert.deepEqual(list.find(row=>row.id==='extra-fixture'),{id:'extra-fixture',missing:false});
});

test('Windows command evidence must include every exact invocation, TAP outcome and parser record',()=>{
  const {commandGate}=require('../windows/qualification');
  const {caseCoverage}=require('../windows/evidence');
  const scope=suitePlan('demo',"test('one',()=>{});");
  const task={id:'demo',kind:'regression',args:scope.args};
  const plan={missing:[],excluded:[],powershell:['sample.ps1'],commands:[{...task,plan:scope}]};
  const cases=[{title:'one',number:1,result:'pass'}];
  const tap={complete:true,tests:1,pass:1,fail:0,skipped:0,todo:0,cancelled:0};
  const entry={...task,executable:'node',status:'ok',exit:0,tap,cases,coverage:caseCoverage(scope,cases)};
  const report={rendererBuilt:true,missingSuites:[],excluded:[],
    powershellSyntax:[{script:'sample.ps1',ok:true,errors:[]}],commands:[entry]};
  assert.equal(commandGate(plan,report).complete,true);
  for (const diff of [{args:[]},{kind:'tool'},{tap:{...tap,skipped:1}},{tap:{...tap,tests:2,pass:2}},
    {cases:[]},{cases:[{...cases[0],title:'wrong'}]},{coverage:{complete:true}},{status:'not_run'},
    {exit:1},{error:'timeout'},{signal:'SIGTERM'}]) {
    assert.equal(commandGate(plan,{...report,commands:[{...entry,...diff}]}).complete,false);
  }
  assert.equal(commandGate(plan,{...report,powershellSyntax:[]}).complete,false);
  assert.equal(commandGate(plan,{...report,commands:[entry,entry]}).complete,false);
  assert.equal(commandGate({...plan,missing:['other']},report).complete,false);
});

test('Windows channel audit rereads desktop, PowerShell and TAP files without trusting a success summary',t=>{
  const {rawEvidence}=require('../windows/qualification');
  const {tapCases,caseCoverage}=require('../windows/evidence');
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'报告 核验 '));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const put=(name,value)=>fs.writeFileSync(path.join(folder,name),typeof value==='string'?value:JSON.stringify(value));
  const digest=text=>require('node:crypto').createHash('sha256').update(text,'utf8').digest('hex');
  const tap=['TAP version 13','ok 1 - 审计','1..1','# tests 1','# pass 1',
    '# fail 0','# skipped 0','# cancelled 0','# todo 0',''].join('\r\n');
  const plan=suitePlan('demo',"test('审计',()=>{});");
  const row={id:'demo',status:'ok',logSha256:digest(tap),tap:tapResult(tap,1),cases:tapCases(tap)};
  row.coverage=caseCoverage(plan,row.cases);
  const report={commands:[row],powershellSyntax:[{script:'demo.ps1',ok:true,errors:[]}],desktop:{launches:2}};
  const task={id:'demo',kind:'regression',plan};
  const shortcutBuild={file:'windows/HakimiLink.exe',source:digest('source'),sha256:digest('exe'),exit:0};
  const inspect=()=>rawEvidence({commands:[task],shortcutBuild},report,folder);
  put('demo.txt',tap);
  put('powershell.json',report.powershellSyntax);
  put('lifecycle.json',report.desktop);
  assert.deepEqual(inspect().issues,['shortcut-build.json']);
  for (const delta of [{file:'other.exe'},{exit:1},{source:digest('wrong')},{sha256:digest('changed')}]) {
    put('shortcut-build.json',{...shortcutBuild,...delta});
    assert.deepEqual(inspect().issues,['shortcut-build.json']);
  }
  put('shortcut-build.json',shortcutBuild);
  assert.deepEqual(inspect(),{complete:true,issues:[]});
  put('demo.txt',tap+'\n');
  assert.deepEqual(inspect().issues,['demo']);
  const different=tap.replace('审计','变化');
  put('demo.txt',different);
  row.logSha256=digest(different);
  assert.deepEqual(inspect().issues,['demo']);
  put('demo.txt',tap);
  row.logSha256=digest(tap);
  put('powershell.json',[]);
  put('lifecycle.json',{launches:1});
  assert.deepEqual(inspect().issues,['powershell.json','lifecycle.json']);
  fs.unlinkSync(path.join(folder,'demo.txt'));
  assert.equal(inspect().complete,false);
  assert.ok(inspect().issues.includes('demo'));
});

test('Windows cross-version log and both raw observations must match the exact upgrade run',t=>{
  const {rawEvidence}=require('../windows/qualification');
  const {upgradeFixture,profileFixture}=require('./helpers/windows-observations');
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'跨版 核验 '));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const put=(name,value)=>fs.writeFileSync(path.join(folder,name),JSON.stringify(value));
  const commit='a'.repeat(40),log='Signed upgrade observation: complete\n';
  const logSha256=require('node:crypto').createHash('sha256').update(log).digest('hex');
  const report={commit,desktop:{launches:2},powershellSyntax:[],commands:[{id:'upgrade',status:'ok',logSha256}],
    upgrade:upgradeFixture(commit),upgradeDefaults:profileFixture(['before','after'])};
  const inspect=()=>rawEvidence({commands:[{kind:'signed-source-upgrade',id:'upgrade'}]},report,folder);
  put('powershell.json',report.powershellSyntax);
  put('lifecycle.json',report.desktop);
  fs.writeFileSync(path.join(folder,'upgrade.txt'),log);
  assert.deepEqual(inspect().issues,['upgrade-profile.json','cross-version.json']);
  put('upgrade-profile.json',report.upgradeDefaults);
  put('cross-version.json',report.upgrade);
  assert.deepEqual(inspect(),{complete:true,issues:[]});
  put('cross-version.json',upgradeFixture('b'.repeat(40)));
  assert.deepEqual(inspect().issues,['cross-version.json']);
  put('cross-version.json',report.upgrade);
  put('upgrade-profile.json',report.upgrade.defaults);
  fs.appendFileSync(path.join(folder,'upgrade.txt'),'changed');
  assert.deepEqual(inspect().issues,['upgrade-profile.json','upgrade']);
});

test('Windows early renderer handoff binds the current attempt, command, output bytes and original mismatch',()=>{
  const {resumeRenderer}=require('../windows/renderer-stage');
  const sha=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
  const renderer=Buffer.from('rendered'),log=Buffer.from('build ok');
  const task={id:'renderer',kind:'tool',args:['scripts/build-renderer.js']};
  const report={commit:'a'.repeat(40),ref:'windows-parity',run:'run/attempts/1',
    platform:'Windows',image:'2022',node:'v22',powerShell:'7',powershellSyntax:[{ok:true}],
    excluded:[],missingSuites:[],verifiedFeatures:[]};
  const manifest={revision:report.commit,branch:report.ref,sha256:{'payload/dist/meter-renderer.js':sha(renderer)}};
  const entry={...task,executable:'node',status:'ok',exit:0,logSha256:sha(log)};
  const recorded={...report,started:'2026-11-01T12:00:00.000Z',rendererBuilt:true,rendererCurrent:false,
    commands:[entry],rendererSha256:sha(renderer),ok:true,desktop:{unverified:true}};
  const read=(change={},overrides={},prefix)=>{
    const bytes=Buffer.from(JSON.stringify({...recorded,...change}));
    return resumeRenderer({bytes,recordSha:sha(bytes),report,renderer,log,manifest,task,...overrides},prefix);
  };
  const layout={id:'layout',kind:'synthetic-layout',args:['windows/render-smoke.js']};
  const prefix=[task,layout];
  const failed={...layout,executable:'node',status:'failed',exit:1};
  const partial={commands:[entry,failed],nativeSetup:{windowExit:0},layout:[{ok:false}]};
  const checkpoint=read(partial,{},prefix);
  assert.deepEqual(checkpoint.commands,[entry,failed]);
  assert.equal(checkpoint.ok,undefined);
  assert.equal(checkpoint.desktop,undefined);
  assert.deepEqual(checkpoint.nativeSetup,partial.nativeSetup);
  assert.deepEqual(checkpoint.layout,partial.layout);
  for (const change of [{finished:'2026-11-01T12:00:01.000Z'},{commands:[entry]},
    {commands:[failed,entry]},{commands:[entry,{...failed,args:['other.js']}]},
    {commands:[entry,{...failed,status:'pending'}]}]) {
    assert.throws(()=>read({...partial,...change},{},prefix));
  }
  assert.throws(()=>read(partial,{recordSha:'f'.repeat(64)},prefix));
  assert.deepEqual(read(),{started:recorded.started,rendererBuilt:true,rendererCurrent:false,
    commands:[entry],rendererSha256:sha(renderer)});
  for(const change of [{run:'run/attempts/2'},{ref:'main'},{commit:'b'.repeat(40)},{rendererBuilt:false},
    {commands:[entry,entry]},{commands:[{...entry,exit:1}]},{commands:[{...entry,args:['other.js']}]},
    {rendererCurrent:null},{powershellSyntax:[]},{missingSuites:['absent']},{verifiedFeatures:['APP-1']}]) {
    assert.throws(()=>read(change));
  }
  for(const override of [{recordSha:'0'.repeat(64)},{log:Buffer.from('wrong')},{renderer:Buffer.from('changed')},
    {manifest:{...manifest,revision:'e'.repeat(40)}},{manifest:{...manifest,sha256:{}}}]) {
    assert.throws(()=>read({},override));
  }
});
