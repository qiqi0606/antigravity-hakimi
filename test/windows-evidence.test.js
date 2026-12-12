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
  const observed={spawned:true,responding:true,cleanClose:true,closeExitCode:0,
    isolatedDirectories:true,noProfileOverrides:true,preferenceWritten:true,interaction:{available:true}};
  const live={meter:true,tokens:true,quota:true,defaultUsed:true,panel:true,preferenceSurvivesRestart:true};
  const complete={deploymentComplete:true,profileInitiallyAbsent:true,defaultDataUntouched:true,
    interactions:live,windows:[observed,observed]};
  assert.equal(desktopGate(complete).observed,true);
  for (const key of Object.keys(live)) {
    const result=desktopGate({...complete,interactions:{...live,[key]:false}});
    assert.equal(result.observed,false);
    assert.deepEqual(result.missing,[key]);
  }
  for (const broken of [null,{}, {...complete,windows:[]},{...complete,windows:[observed]},
    {...complete,deploymentComplete:false},{...complete,windows:[observed,{...observed,interaction:{available:false}}]},
    {...complete,profileInitiallyAbsent:false},{...complete,defaultDataUntouched:false},
    {...complete,windows:[observed,{...observed,preferenceWritten:false}]},
    {...complete,windows:[{...observed,noProfileOverrides:false},observed]}]) {
    assert.equal(desktopGate(broken).observed,false);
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
