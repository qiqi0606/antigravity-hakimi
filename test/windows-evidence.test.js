'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {tapCases,featureEvidence}=require('../windows/evidence');
test('TAP evidence preserves case names, failures and directives with Windows newlines',()=>{
  const log=['TAP version 13','# Subtest: demo','ok 1 - 样例 # SKIP reason',
    'not ok 2 - failed','ok 3 - future # TODO','ok 4 - ready','    ok 1 - nested','1..4'].join('\r\n');
  assert.deepEqual(tapCases(log),[
    {number:1,title:'样例',result:'skip'},{number:2,title:'failed',result:'fail'},
    {number:3,title:'future',result:'todo'},{number:4,title:'ready',result:'pass'},
  ]);
});
test('layout and host evidence remain distinct and never imply feature parity',()=>{
  const items=[{id:'sample',title:'demo',verify_cmd:'node --test test/a.test.js && node windows/layout.js && node windows/host.js'}];
  const commands=[{id:'a',kind:'regression',exit:0,status:'ok',cases:[{title:'fixture'}]},
    {id:'b',kind:'regression',exit:0,status:'ok'},{id:'layout',args:['windows/layout.js'],status:'ok',exit:0},
    {id:'host',args:['windows/host.js'],status:'not_run',exit:null}];
  const [row]=featureEvidence(items,commands);
  assert.equal(row.verified,false);
  assert.deepEqual(row.relatedCommands.map(command=>command.id),['a','layout','host']);
  assert.equal(row.relatedCommands[2].status,'not_run');
  assert.equal(row.relatedCommands[0].cases,1);
});

test('window response alone cannot qualify a Windows source update',()=>{
  const {desktopGate}=require('../windows/evidence');
  const complete=require('./helpers/windows-observations').desktopFixture();
  const [observed,restored]=complete.windows;
  const live=complete.interactions;
  for (const [gate,names,indices] of [
    ['languageRestart',['languageSimplified','languageEnglish'],[0]],
    ['languageRestart',['languageRestoredEnglish','languageTraditional','languageReturnedSimplified'],[1]],
    ['contextRestart',['savedSpeedTab'],[0]],
    ['contextRestart',['panel','closePanel','restoredSpeedTab','restoredSessionTab'],[1]],
    ['paletteRestart',['presetOpened','presetClosed'],[0,1]],
    ['paletteRestart',['presetInitialPurple','presetChangedBlue'],[0]],
    ['paletteRestart',['presetRestoredBlue','presetReturnedPurple'],[1]],
    ['themeRestart',['themeInitialAuto','themeSelectedLight'],[0]],
    ['themeRestart',['themeRestoredLight','themeSelectedDark','themeReturnedAuto'],[1]],
    ['contextTabs',['initialSession','speedSelected','settingsSelected','sessionReturned'],[0]],
    ['heatmapTabs',['initialDaily','weeklySelected','monthlySelected','yearlySelected','cumulativeSelected','dailyReturned'],[0,1]],
  ]) for (const i of indices) for (const key of names) {
    const row=structuredClone(complete);
    row.windows[i].interaction[key]=false;
    assert.deepEqual(desktopGate(row).missing,[gate]);
    delete row.windows[i].interaction[key];
    assert.deepEqual(desktopGate(row).missing,[gate]);
  }
  assert.equal(desktopGate(complete).observed,true);
  for (const i of [0,1]) {
    const row=structuredClone(complete);
    delete row.windows[i].languageWritten;
    assert.deepEqual(desktopGate(row).missing,['languageRestart']);
    row.windows[i].languageWritten=true;
    delete row.windows[i].contextTabWritten;
    assert.deepEqual(desktopGate(row).missing,['contextRestart']);
    row.windows[i].contextTabWritten=true;
    delete row.windows[i].presetWritten;
    assert.deepEqual(desktopGate(row).missing,['paletteRestart']);
    row.windows[i].presetWritten=true;
    delete row.windows[i].themeWritten;
    assert.deepEqual(desktopGate(row).missing,['themeRestart']);
  }
  for (const key of Object.keys(live)) {
    const result=desktopGate({...complete,interactions:{...live,[key]:false}});
    assert.equal(result.observed,false);
    assert.deepEqual(result.missing,[key]);
  }
  for (const broken of [null,{}, {...complete,windows:[]},{...complete,windows:[observed]},
    {...complete,deploymentComplete:false},{...complete,windows:[observed,{...observed,interaction:{available:false}}]},
    {...complete,profileInitiallyAbsent:false},{...complete,defaultLocations:[]},
    {...complete,defaultLocations:complete.defaultLocations.map((r,i)=>i===2?{...r,desktopAbsent:false}:r)},
    {...complete,windows:[observed,{...restored,preferenceWritten:false}]},
    {...complete,windows:[{...observed,noProfileOverrides:false},restored]},
    {...complete,windows:[{...observed,verifiedLaunch:false},restored]},
    {...complete,windows:[observed,observed]},
    {...complete,windows:[restored,observed]},
    {...complete,windows:[observed,{...restored,interaction:{available:true}}]},
    {...complete,doctor:{ok:true,checks:[]}},
    {...complete,windowFailure:'timeout'},
    {...complete,deployment:{...complete.deployment,actions:complete.deployment.actions.slice(1)}},
    {...complete,deployment:{...complete.deployment,profileRetained:false}}]) {
    assert.equal(desktopGate(broken).observed,false);
  }
  for (const [index,keys] of [[0,['meter','tokens','quota','defaultUsed','toggled','panel','closePanel','remainingSelected']],
    [1,['meter','tokens','quota','remainingSelected','defaultUsed','restored']]]) {
    for (const key of [...keys,'tokenDirect','tokenOverflow','tokenMenuOpened','tokenPanel','tokenPanelClosed']) {
      const altered=structuredClone(complete);
      const row=altered.windows[index].interaction;
      row[key]=!row[key];
      assert.equal(desktopGate(altered).observed,false,index+' '+key);
    }
  }
  assert.equal(Object.hasOwn(complete,'authenticated'),false);
});

test('real desktop launch removes case-insensitive profile overrides from the CI environment',()=>{
  const env={USERPROFILE:'isolated',LOCALAPPDATA:'local',AG_DIR:'fake',ag_meter_state_dir:'fake2',
    Ag_Cli_Dir:'fake3',Node_Options:'debug',Electron_Run_As_Node:'1'};
  const clean=require('../windows/evidence').desktopEnvironment(env);
  assert.deepEqual(clean,{USERPROFILE:'isolated',LOCALAPPDATA:'local'});
  assert.equal(env.AG_DIR,'fake');
});

test('Windows layout evidence requires all three scenes at each scale and every underlying control observation',()=>{
  const {layoutGate,captures}=require('../windows/layout-evidence');
  const {layoutFixture}=require('./helpers/windows-observations');
  assert.deepEqual(captures.map(row=>row.base),[
    'fixture-1','fixture-menu-1','fixture-1.5','fixture-menu-1.5','fixture-2','fixture-menu-2',
    'fixture-session-1','fixture-session-1.5','fixture-session-2',
  ]);
  assert.equal(layoutGate(layoutFixture()),true);
  for (const change of [
    list=>list.pop(),list=>list.reverse(),list=>list.push(list[0]),list=>{list[2]=null;},
    list=>{list[1].screenshot=list[0].screenshot;},list=>{list[4].screenshot.width=1;},
    list=>{list[4].screenshot=list[0].screenshot;},list=>{list[3].screenshot=list[1].screenshot;},
    list=>{list[3].result.scale=1;},list=>{list[3].result.scene='dashboard';},
    list=>{list[1].result.checks.periodGroups=false;},
    list=>{list[0].result.checks.menuEntry=false;},list=>{list[0].result.checks.ringOnly=false;},
    list=>{list[1].result.checks.forkHit=false;},list=>{delete list[3].result.checks.forkScene;},
    list=>{delete list[4].result.checks.cycleArm;},list=>{list[2].result.checks.cycleSave=false;},
    list=>{list[3].result.checks.card=false;},list=>{list[0].result.after=38;},
    list=>{list[5].synthetic=false;},list=>{list[0].code=1;},
    list=>{list[6].result.checks.home=false;},list=>{delete list[8].result.checks.idleBadges;},
    list=>{list[6].result.checks.receipts=false;},list=>{delete list[7].result.checks.polling;},
    list=>{delete list[8].result.timeline;},list=>{list[8].result.timeline[2][1]=100;},
    list=>{list[7].result.timeline[3][3]=38;},list=>{list[6].result.timeline[1][2]=0;},
    list=>{list[6].result.timeline.reverse();},list=>{list[8].screenshot.height++;},
  ]) {
    const rows=layoutFixture();
    change(rows);
    assert.equal(layoutGate(rows),false);
  }
});

test('Windows layout records bind the exact PNG bytes and reject a missing or truncated capture',t=>{
  const {readLayout,imageRecord}=require('../windows/layout-evidence');
  const fs=require('node:fs'),path=require('node:path');
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'界面记录 '));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  // A one-pixel sample can test byte accounting but cannot qualify as a window.
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const screenshot=imageRecord(png);
  assert.equal(screenshot.width,1);
  assert.equal(screenshot.height,1);
  const image=path.join(folder,'fixture-1.png');
  fs.writeFileSync(path.join(folder,'fixture-1.json'),JSON.stringify({screenshot}));
  assert.equal(readLayout(folder)[0],null);
  fs.writeFileSync(image,png);
  assert.deepEqual(readLayout(folder)[0],{screenshot});
  const changed=Buffer.from(png);
  changed[34]^=1;
  fs.writeFileSync(image,changed);
  assert.equal(readLayout(folder)[0],null);
  fs.writeFileSync(image,png.subarray(0,-1));
  assert.equal(readLayout(folder)[0],null);
});

test('Windows profile evidence requires both isolated and runner checkpoints without emitting personal paths',()=>{
  const {observeDefaults,observedAt,checkpoints,runnerChecks,names}=require('../windows/profile-observation');
  const path=require('node:path');
  const home=path.resolve('private-runner-home');
  const env={USERPROFILE:home,APPDATA:path.join(home,'roaming'),LOCALAPPDATA:path.join(home,'local')};
  const observe=(phase,inspect=()=>null)=>observeDefaults(env,phase,inspect);
  const rows=checkpoints.map(phase=>observe(phase));
  assert.equal(observedAt(rows,checkpoints),true);
  assert.equal(observedAt(rows,runnerChecks),false);
  assert.equal(observedAt([...rows].reverse(),checkpoints),false);
  assert.equal(JSON.stringify(rows).includes('private-runner-home'),false);
  for (const field of names) {
    const changed=structuredClone(rows);
    changed[2][field]=false;
    assert.equal(observedAt(changed,checkpoints),false);
  }
  const existing=observe('after',file=>file===path.join(home,'.gemini','antigravity') ? {} : null);
  assert.equal(existing.desktopAbsent,false);
  assert.equal(existing.cliAbsent,true);
  assert.equal(observedAt([rows[0],existing],runnerChecks),false);
  assert.equal(observedAt([rows[0],observe('after')],runnerChecks),true);
  const denied=observe('after',()=>{throw Error('inaccessible');});
  assert.equal(observedAt([rows[0],denied],runnerChecks),false);
});

test('Windows relaunch checks Tokens independently of the first quota toggle or preference write',()=>{
  const {relaunchMode,desktopGate}=require('../windows/evidence');
  const {desktopFixture}=require('./helpers/windows-observations');
  assert.equal(relaunchMode({available:true,toggled:true}),'restore');
  assert.equal(relaunchMode({available:false}),'tokens');
  for (const hidden of [true,false]) {
    const report=desktopFixture();
    const [first,second]=report.windows;
    Object.assign(first.interaction,{toggled:false,quota:!hidden,defaultUsed:!hidden});
    Object.assign(second.interaction,{restored:false,remainingSelected:false,defaultUsed:!hidden,quota:!hidden});
    first.preferenceWritten=false;
    second.preferenceWritten=false;
    second.mode=relaunchMode(first.interaction);
    assert.equal(second.mode,'tokens');
    Object.assign(report.interactions,{quota:!hidden,defaultUsed:!hidden,preferenceSurvivesRestart:false});
    const gate=desktopGate(report);
    assert.equal(gate.observed,false);
    assert.deepEqual(gate.missing,hidden ? ['quota','defaultUsed','preferenceSurvivesRestart'] : ['preferenceSurvivesRestart']);
    second.interaction.tokenPanelClosed=false;
    assert.ok(desktopGate(report).missing.includes('tokens'));
  }
});

test('Hosted Edge quota panels use real cycle summaries over a single synthetic post-anchor call',()=>{
  const sample=require('../windows/cycle-samples').samples(Date.parse('2026-12-02T12:00:00Z'));
  for (const [name,pct,limit,level,source] of [
    ['start',41,50,'warn','observed'],['saved',41,45,'warn','observed'],
    ['manual',48,45,'danger','calibrated'],['auto',41,45,'warn','observed'],
    ['single',41,45,'warn','calibrated'],['reset',0,45,'normal','calibrated']
  ]) {
    const row=sample[name];
    assert.equal(row.groups.length,1);
    const group=row.groups[0];
    assert.equal(group.accountUsedPct,53);
    assert.equal(group.localPct,pct);
    assert.equal(group.pctSource,source);
    assert.equal(group.alertLevel,level);
    assert.equal(group.warnThresholdPct,limit);
    assert.equal(group.calibrationDrop,name==='reset'?0:.41);
    assert.equal(group.canCalibrate,name!=='reset');
    assert.equal(group.totalTokens,name==='reset'?0:1000);
    assert.equal(group.weightedTokens,name==='reset'?0:1420);
    assert.equal(group.callsCount,name==='reset'?0:1);
  }
  assert.equal(sample.single.groups[0].referenceWeightedTokens,sample.auto.groups[0].suggestedReferenceWeightedTokens);
  assert.equal(sample.reset.groups[0].resetReason,'manual_reset');
});

test('setup lifecycle accepts only bounded protocol rows and requires exact online and offline phases',()=>{
  const {parse,observed}=require('../windows/setup-observation');
  const {desktopFixture}=require('./helpers/windows-observations');
  const stamp='e'.repeat(64);
  assert.deepEqual(parse('HKSETUP|status|'+stamp+'|-|-\r\n'),{stamp,current:'-',prior:'-'});
  const phases=['HKSETUP|phase|download|0','HKSETUP|phase|download|55','HKSETUP|phase|download|100',
    'HKSETUP|phase|signature|-1','HKSETUP|result|installed'].join('\n');
  assert.deepEqual(parse(phases),{phases:['download','signature'],result:'installed'});
  assert.equal(parse('HKSETUP|phase|doctor|-1\nHKSETUP|result|diagnostic|1|2|3').result,'diagnostic');
  for (const bad of ['{"private":"value"}\n'+phases,phases.replace('|55','|103'),phases+'\nextra',
    'HKSETUP|result|healthy|0|0|1','HKSETUP|status|'+stamp+'|value|-','HKSETUP|result|unknown']) {
    assert.throws(()=>parse(bad));
  }
  assert.equal(observed(desktopFixture().setup),true);
  for (const change of [
    rows=>rows.pop(),rows=>rows.reverse(),rows=>{rows[0].phases.splice(2,1);},
    rows=>{rows[2].phases.unshift('download');},rows=>{rows[3].statusExit=null;},
    rows=>{rows[1].result='diagnostic';},rows=>{rows[4].protocol=false;},rows=>{rows[1].exit=1;},
  ]) {
    const report=desktopFixture();
    change(report.setup);
    assert.equal(observed(report.setup),false);
    assert.ok(require('../windows/evidence').desktopGate(report).missing.includes('installerProtocol'));
  }
});

test('a real setup click binds all controls, the observed app and the exact packaged files to one revision',()=>{
  const {desktopFixture,nativeFixture}=require('./helpers/windows-observations');
  const {uiChecks,clientChecks,sameInstaller}=require('../windows/native-evidence');
  const {desktopGate}=require('../windows/evidence');
  const {readInteraction}=require('../windows/setup-journey');
  const revision='e'.repeat(40);
  const native=nativeFixture(revision);
  const fresh=()=>desktopFixture(revision);
  const ui=fresh().installClick.ui;
  assert.equal(sameInstaller(fresh(),native,revision),true);
  assert.deepEqual(readInteraction({stdout:JSON.stringify(ui)}),ui);
  for (const invalid of [{...ui,attached:'false'},{...ui,private:'not for export'},null,[]]) {
    assert.equal(readInteraction({stdout:JSON.stringify(invalid)}),null);
  }
  assert.equal(readInteraction({stdout:'incomplete'}),null);
  const {parseInteraction}=require('../windows/setup-journey');
  assert.deepEqual(parseInteraction({stdout:''}),{issue:'empty'});
  assert.deepEqual(parseInteraction({stdout:'extra '+JSON.stringify(ui)}),{issue:'invalid_json'});
  assert.deepEqual(parseInteraction({stdout:JSON.stringify({...ui,other:'private'})}),{issue:'invalid_fields'});
  for (const key of [...uiChecks,...clientChecks]) {
    const desktop=fresh();
    const part=uiChecks.includes(key)?desktop.installClick.ui:desktop.installClick;
    part[key]=false;
    assert.equal(sameInstaller(desktop,native,revision),false,key);
    assert.ok(desktopGate(desktop).missing.includes('installerWindow'),key);
  }
  for (const patch of [
    {source:'online'},{version:'2.41.0'},{commit:'f'.repeat(40)},{sourceSha256:'a'.repeat(64)},
    {observerExit:null},{installerExit:2},{clientExit:1},{failure:'setup_unconfirmed'},
    {runtime:null},{runtime:{...fresh().installClick.runtime,version:'22.3.1'}},
    {files:{}},{manifest:'a'.repeat(64)},{ui:{...ui,extra:true}},
  ]) {
    const desktop=fresh();
    Object.assign(desktop.installClick,patch);
    assert.equal(sameInstaller(desktop,native,revision),false);
  }
  for (const name of Object.keys(native.files)) {
    const desktop=fresh();
    desktop.installClick.files[name]='a'.repeat(64);
    assert.equal(sameInstaller(desktop,native,revision),false);
  }
});

test('the setup machine runtime must be independently observed, supported and 64 bit',()=>{
  const {machineNode}=require('../windows/setup-journey');
  const ok={status:0,stdout:'win32|x64|22.4.0\r\n'};
  assert.deepEqual(machineNode(ok),{exit:0,platform:'win32',arch:'x64',version:'22.4.0'});
  for (const [diff,code] of [
    [{stdout:'win32|ia32|22.4.0'},'setup_runtime_arch'],
    [{stdout:'darwin|x64|22.4.0'},'setup_runtime_arch'],
    [{stdout:'win32|x64|22.3.9'},'setup_runtime_version'],
    [{stdout:'win32|x64|22.4.0\nextra'},'setup_runtime_probe'],
    [{status:null},'setup_runtime_probe'],
    [{error:Error('private')},'setup_runtime_probe'],
  ]) assert.throws(()=>machineNode({...ok,...diff}),{code});
});

test('Windows upgrade evidence requires two signed generations, a real switch and exact previous identity on rollback',()=>{
  const {upgradeFixture}=require('./helpers/windows-observations');
  const {upgradeGate}=require('../windows/upgrade-evidence');
  const commit='a'.repeat(40);
  assert.equal(upgradeGate(upgradeFixture(commit),commit),true);
  for(const mutate of [
    x=>{x.commit='b'.repeat(40);},x=>{x.authenticated=true;},x=>{x.failure='wait-helper';},
    x=>{x.sources[0].digestSource='official-manifest';},x=>{x.sources[1].generation='0';},
    x=>{x.sources[0].googleSigned=false;},x=>{x.sources[1].installerSha512=Buffer.alloc(64).toString('base64');},
    x=>{x.sources[0].unchanged=false;},x=>{x.sources[0].sourceSha256=x.sources[1].sourceSha256;},
    x=>{x.sources.reverse();},x=>{x.switch.staged=false;},x=>{x.switch.workerVerified=false;},
    x=>{x.switch.exit=null;},x=>{x.switch.prepared=false;},x=>{x.switch.result='switching';},
    x=>{x.switch.from=x.switch.to;},x=>{x.windows.pop();},x=>{x.windows[0].clientResponsive=false;},
    x=>{x.windows[1].clientExit=2;},x=>{x.windows[2].identity=x.sources[1].identity;},
    x=>{x.windows[2].fullyClosed=false;},x=>{x.windows[2].shortcut=false;},
    x=>{x.windows[1].comparison.signature='WARN';},x=>{x.windows[0].comparison.sync='OK';},
    x=>{x.windows[1].comparison.match='WARN';},x=>{x.windows[2].comparison.clean='FAIL';},
    x=>{x.windows[0].comparison.managed=x.sources[1].version;},x=>{delete x.windows[1].comparison;},
    x=>{x.rollbackVerified=false;},x=>{x.removed=false;},x=>{x.profileRetained=false;},
    x=>{x.sources[1].checkedAt.pop();},x=>{x.installations[0].staged=true;},
    x=>{x.installations[1].staged=true;},x=>{x.installations[1].previous=null;},
    x=>{x.installations[2].versions.push('e'.repeat(64));},x=>{x.installations[2].receipts.push('f'.repeat(64));},
    x=>{x.installations[2].unexpected=1;},x=>{x.installations[2].active=x.sources[1].identity;},
    x=>{x.profileChecks.pop();},x=>{x.profileChecks[1].sha256='c'.repeat(64);},x=>{x.schema=1;},
    x=>{x.defaults[2].installationAbsent=false;},x=>{x.defaults.reverse();},
  ]) {
    const sample=upgradeFixture(commit);
    mutate(sample);
    assert.equal(upgradeGate(sample,commit),false);
  }
});

test('Windows cross-version inventory counts every receipt, version and unrecognized transaction in the isolated root',t=>{
  const fs=require('node:fs'),path=require('node:path');
  const {randomUUID}=require('node:crypto');
  const {inventory}=require('../windows/upgrade-observation');
  const {writeReceipt,buildIdentity,receiptPath}=require('../payload/dist/windows-integrity');
  const {marker,atomic}=require('../payload/dist/windows-state');
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'移除 观察 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  atomic(path.join(root,'installation.json'),{marker,active:null,previous:null});
  const clean={phase:'removed',active:null,previous:null,staged:false,unexpected:0,versions:[],receipts:[]};
  assert.deepEqual(inventory(root,'removed'),clean);
  const id=randomUUID(),info={marker,id},identity=buildIdentity(info);
  fs.mkdirSync(path.join(root,id));
  atomic(path.join(root,id,'hakimi-build.json'),info);
  writeReceipt(root,info);
  atomic(path.join(root,'staged.json'),{base:null,id});
  atomic(path.join(root,'activation.json'),{marker});
  fs.mkdirSync(path.join(root,'.stage-'+randomUUID()));
  assert.deepEqual(inventory(root,'removed'),{...clean,versions:[identity],receipts:[identity],staged:true,unexpected:2});
  fs.unlinkSync(receiptPath(root,id));
  assert.throws(()=>inventory(root,'removed'));
});

test('Hosted upgrade helper preserves early exit and bounds observation without closing the worker',async()=>{
  const {observeWorker}=require('../windows/upgrade-observation');
  const {EventEmitter}=require('node:events');
  const child=()=>{
    const emitter=new EventEmitter();
    emitter.refs=2;
    emitter.unref=()=>emitter.refs--;
    emitter.channel={unref:()=>emitter.refs--};
    return emitter;
  };
  const quick=child();
  const read=observeWorker(quick);
  quick.emit('exit',0,null);
  assert.equal(await read(),0);
  assert.equal(quick.refs,0);
  const stopped=child();
  const interrupted=observeWorker(stopped);
  stopped.emit('exit',null,'SIGTERM');
  assert.equal(await interrupted(),null);
  const delayed=child();
  const pending=observeWorker(delayed);
  await assert.rejects(pending(10),{code:'HELPER_TIMEOUT'});
  assert.equal(delayed.refs,0);
  delayed.emit('exit',1,null);
  assert.equal(await pending(),1);
});

test('Installed history requires exact synthetic totals at first display, live reread and process restart',()=>{
  const {desktopFixture}=require('./helpers/windows-observations');
  const {desktopGate}=require('../windows/evidence');
  const {historyGate}=require('../windows/installed-history');
  const fixture=desktopFixture();
  assert.equal(historyGate(fixture.history,fixture.revision),true);
  for (const change of [
    row=>{row.source='account';},row=>{row.authenticated=true;},row=>{row.commit='a'.repeat(40);},
    row=>{row.expectedTotals[2]++;},row=>{row.windows.reverse();},row=>{row.windows.pop();},
    row=>{row.windows[0].refresh.totalCard=false;},row=>{delete row.windows[1].interaction.totalCard;},
    row=>{row.windows[0].interaction.initialTotal=false;},row=>{row.windows[0].refresh.initialTotal=true;},
    row=>{row.windows[0].refresh.updatedTotal=false;},row=>{row.windows[1].interaction.updatedTotal=false;},
    row=>{row.windows[1].interaction.tokenPanelClosed=false;},row=>{row.windows[1].cleanClose=false;},
    row=>{row.defaults[1].desktopAbsent=false;},row=>{row.failure='history_incomplete';},row=>{row.unchanged=false;},
  ]) {
    const desktop=desktopFixture();
    change(desktop.history);
    assert.equal(historyGate(desktop.history,desktop.revision),false);
    assert.ok(desktopGate(desktop).missing.includes('installedHistory'));
  }
});
