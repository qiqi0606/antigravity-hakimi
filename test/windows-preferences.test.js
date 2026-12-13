'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {settingsSnapshot,saveSettings,quotaInput} = require('../payload/dist/windows-preferences');
const main = require('../payload/dist/meter-main');
const local = {
  platform:'win32',
  isLocalMainFrameSender:() => new URL('http://127.0.0.1:3333/'),
  getRemoteBackendForSender:() => null
};

test('Windows UI settings never select a file, an account or an archive from IPC', () => {
  const privateData = {accounts:{a:{}},customPlan:{account:'a'},agDir:'unmanaged',targetDir:'other.json'};
  const uiPreferences = {
    quotaMinimized:true, quotaLocalShareEnabled:true, savedHeatView:'weekly',
    quotaDisplayMode:'remaining', panelLanguage:'en', showPinButton:false,
    hiddenModels:['model1'],modelShortcuts:{actions:{effortUp:'Ctrl+Up'},presets:[{id:'p',modelKey:'m'}]}
  };
  const read = (...args) => {
    assert.deepEqual(args,[]);
    return {ok:true,...privateData,uiPreferences:{...uiPreferences,...privateData}};
  };
  const original = settingsSnapshot(read,false);
  assert.deepEqual(original.uiPreferences,uiPreferences);
  assert.equal(original.accounts,undefined);
  assert.equal(original.customPlan,undefined);
  assert.equal(settingsSnapshot(read,true).uiPreferences.quotaLocalShareEnabled,undefined);
  let writes = 0;
  const write = (input,options) => {
    writes++;
    assert.deepEqual(options,{uiOnly:true});
    assert.deepEqual(input,{uiPreferences:{...uiPreferences,panelLanguage:'zh-TW'}});
    return {ok:true,...input,...privateData};
  };
  const result = saveSettings(write,{...privateData,uiPreferences:{...uiPreferences,...privateData},panelLanguage:'zh-TW'},false);
  assert.equal(result.ok,true);
  assert.equal(result.accounts,undefined);
  assert.equal(saveSettings(write,{clearPlan:true, ...privateData},false).ok,false);
  assert.equal(saveSettings(write,{uiPreferences:{quotaLocalShareEnabled:false,officialOnlyUpgradeNotice:true}},true).ok,false);
  assert.equal(writes,1);
});

test('Windows cycle operations require live identity and reject a stale account', async () => {
  let calls = 0;
  const identity = {email:'Active@example.invalid',tierName:'Pro',modelQuotaGroups:[{id:12}]};
  const fn = (input,options) => {
    calls++;
    assert.deepEqual(input,{
      accountEmail:'active@example.invalid', tierName:'Pro', quotaGroups:[{id:12}],
      groupKey:'a', isRemoteScope:false
    });
    assert.equal(options.accountEmail,input.accountEmail);
    assert.equal(options.agDir,undefined);
    return {ok:true};
  };
  const deps = {...local,saveQuotaCycleConfig:fn,resetQuotaCycleManual:fn,calibrateQuotaCycleGroup:fn,
    fetchUserStatusFromHost:async flags => {
      assert.deepEqual(flags,{force:true,requireLive:true});
      return identity;
    }};
  const payload = {groupKey:'a',agDir:'elsewhere',isRemoteScope:true,accountEmail:identity.email,tierName:'wrong',quotaGroups:[{}]};
  for (const handler of [main.handleQuotaCycleSaveConfig,main.handleQuotaCycleReset,main.handleQuotaCycleCalibrate]) {
    assert.equal((await handler({},payload,deps)).ok,true);
    assert.equal((await handler({},{...payload,accountEmail:undefined},deps)).ok,false);
    let moved=false;
    assert.equal((await handler({},payload,{...deps,getRemoteBackendForSender:()=>moved?{hostId:'later'}:null,
      fetchUserStatusFromHost:async()=>{moved=true;return identity;}})).ok,false);
    assert.equal((await handler({},{...payload,accountEmail:'old@example.invalid'},deps)).ok,false);
    assert.equal((await handler({},payload,{...deps,fetchUserStatusFromHost:async()=>null})).ok,false);
  }
  assert.equal(calls,3);
  assert.throws(()=>quotaInput({groupKey:'__proto__'}));
  assert.throws(()=>quotaInput({groups:{constructor:{warnThresholdPct:null}}}));
  assert.throws(()=>quotaInput({weights:{input:Infinity}}));
  assert.deepEqual(quotaInput({groups:{pool:{warnThresholdPct:null,referenceWeightedTokens:5}},
    weights:{input:1,output:3,cacheRead:0.1,other:true},actualPct:10}),{
      groups:{pool:{warnThresholdPct:null}},weights:{input:1,output:3,cacheRead:0.1},actualPct:10
    });
});

test('Windows SSH cycle mutation declines stale cached identity when the host is unavailable', async () => {
  let invoked = false;
  const deps = {...local, getRemoteBackendForSender:()=>({hostId:'fixture'}),
    getCachedRemoteHostUserStatus:()=>({email:'stale@example.invalid'}),
    getRemoteSession:()=>null, resetQuotaCycleManual:()=>{invoked = true;}};
  assert.equal((await main.handleQuotaCycleReset({},{},deps)).ok,false);
  assert.equal(invoked,false);
});

test('Windows SSH account changes invalidate every action from the old quota panel',async()=>{
  const changes=[];
  const write=(input,opts)=>{
    changes.push({input,opts});
    return {ok:true};
  };
  const deps={...local,getRemoteBackendForSender:()=>({hostId:'fixture'}),
    getCachedRemoteHostUserStatus:()=>({email:'old@example.invalid'}),
    getRemoteSession:()=>({csrfToken:'fixture'}),createRemoteSessionRequester:()=>({call:async()=>({})}),
    fetchUserStatusFromHost:async opts=>opts.requireLive && opts.force && {email:'new@example.invalid'},
    saveQuotaCycleConfig:write,resetQuotaCycleManual:write,calibrateQuotaCycleGroup:write};
  for (const handle of [main.handleQuotaCycleSaveConfig,main.handleQuotaCycleReset,main.handleQuotaCycleCalibrate]) {
    assert.equal((await handle({},{groupKey:'pool'},deps)).ok,false);
    const stale=await handle({},{accountEmail:'old@example.invalid',groupKey:'pool'},deps);
    assert.equal(stale.ok,false);
    assert.match(stale.error,/刷新/);
    assert.equal((await handle({},{accountEmail:'NEW@example.invalid',groupKey:'pool',agDir:'untrusted'},deps)).ok,true);
  }
  assert.equal(changes.length,3);
  for (const {input,opts} of changes) {
    assert.equal(input.accountEmail,'new@example.invalid');
    assert.equal(opts.isRemoteScope,true);
    assert.equal(input.agDir,undefined);
  }
});

test('Windows binds call receipts to the current document and live account without accepting renderer identity',async()=>{
  const writes=[];
  let reads=0;
  const fake={callId:'r1',status:'final',source:'cli',remoteHostId:'injected',remoteLabel:'injected',
    sharedLocalDesktop:true,requiresAccountMatch:true,agDir:'bad',accountEmail:'bad@example.invalid',
    email:'bad@example.invalid',text:'private',inputTokens:20,outputTokens:6,durationSec:1.5,tps:4};
  const deps={...local,windowsProfile:true,recordModelCalls:(calls,opts)=>{
    writes.push({calls,opts});
    return {ok:true,changed:true};
  },markConversationTurnCompleted(){},markRemoteHostTokenDirty(){},fetchUserStatusFromHost:async flags=>{
    reads++;
    return flags.requireLive && flags.force && {email:'Current@example.invalid'};
  }};
  const run=(input,override={})=>main.handleRecordCalls({},[input],{...deps,...override});
  assert.equal((await run({...fake,isHydratedBackfill:true})).ok,true);
  assert.equal(reads,0);
  assert.equal(writes[0].opts.accountEmail,'');
  assert.equal(writes[0].calls[0].isHydratedBackfill,true);
  assert.equal((await run(fake)).ok,true);
  assert.equal(reads,1);
  assert.deepEqual(writes[1].calls,[{callId:'r1',status:'final',source:'desktop',
    inputTokens:20,outputTokens:6,durationSec:1.5,tps:4}]);
  assert.deepEqual(writes[1].opts,{requireLiveAccount:true,accountEmail:'current@example.invalid'});
  assert.equal((await run(fake,{fetchUserStatusFromHost:async()=>{throw Error('offline');}})).ok,true);
  assert.deepEqual(writes[2].opts,{requireLiveAccount:true,accountEmail:''});
  const remote={getRemoteBackendForSender:()=>({hostId:'actual'}),
    getCachedRemoteHostUserStatus:()=>({email:'stale@example.invalid'}),getRemoteSession:()=>null};
  assert.equal((await run(fake,remote)).ok,true);
  assert.equal(writes[3].calls[0].source,'ssh');
  assert.equal(writes[3].opts.remoteHostId,'actual');
  assert.equal(writes[3].opts.accountEmail,'');
  assert.equal((await run(fake,{captureDocument:()=>()=>false})).ok,false);
  assert.equal((await run({...fake,callId:'__proto__'})).ok,false);
  assert.equal((await run({...fake,callId:'transcript.jsonl#1'})).ok,false);
  for (const callId of ['   ','@windows-ssh:reserved','x'.repeat(1025)]) {
    assert.equal((await run({...fake,callId})).ok,false);
  }
  assert.equal(writes.length,4);
});

test('Failed Windows receipts keep their first observation across a login change and a missing identity',async()=>{
  const sender={}, seen=[];
  let email='first@example.invalid', generation=0;
  const deps={...local,windowsProfile:true,
    captureDocument:()=>{const id=generation;return ()=>id===generation;},
    fetchUserStatusFromHost:async()=>email ? {email} : null,
    markConversationTurnCompleted(){},
    recordModelCalls:(calls,opts)=>{
      seen.push(calls.map(call=>[call.callId,call.requiresAccountMatch ? '' : opts.accountEmail]));
      return {ok:false,error:'fixture write failure'};
    }};
  const send=(...ids)=>main.handleRecordCalls({sender},ids.map(callId=>({callId,status:'final',outputTokens:3})),deps);
  await send('before');
  email='';
  await send('unknown');
  email='second@example.invalid';
  await send('before','unknown','new');
  await send('new');
  generation++;
  await send('before');
  assert.deepEqual(seen,[
    [['before','first@example.invalid']],[['unknown','']],
    [['before',''],['unknown',''],['new','second@example.invalid']],
    [['new','second@example.invalid']],[['before','second@example.invalid']]
  ]);
});

test('Windows appearance IPC keeps only the supported palettes, modes and named hex swatches', () => {
  const {uiProjection}=require('../payload/dist/windows-preferences');
  const expected={themeMode:'auto',contextTab:'settings',heatPreset:'red',color_heatLvl0:'',color_panelBg:'#Fd3dA0'};
  const invalid={color_remote:'#112233',color_speedText:'url(file:///x)',color_cacheText:['#ffffff'],
    color_ringUsed:'var(--host)',color_heatLvl7:'#123456',color_heatHigh:'#ffeeff00'};
  for (const remote of [false,true]) {
    assert.deepEqual(uiProjection({...expected,...invalid},remote),expected);
    assert.deepEqual(uiProjection({...invalid,themeMode:'system',contextTab:'file',heatPreset:'constructor'},remote),{});
    for (const heatPreset of ['purple','green','blue','red','yellow']) {
      assert.deepEqual(uiProjection({heatPreset},remote),{heatPreset});
    }
  }
});


test('The Windows SSH cycle display preference is a separate boolean and cannot select a local account',()=>{
  const ui={quotaLocalShareEnabled:true,sshQuotaShareEnabled:false,officialOnlyUpgradeNotice:true};
  const read=()=>({ok:true,uiPreferences:ui});
  assert.deepEqual(settingsSnapshot(read,true).uiPreferences,{sshQuotaShareEnabled:false});
  assert.deepEqual(settingsSnapshot(read,false).uiPreferences,{quotaLocalShareEnabled:true,officialOnlyUpgradeNotice:true});
  const writes=[];
  const write=({uiPreferences},options)=>{
    writes.push(uiPreferences);
    assert.deepEqual(options,{uiOnly:true});
    Object.assign(ui,uiPreferences);
    return read();
  };
  assert.equal(saveSettings(write,{uiPreferences:{sshQuotaShareEnabled:'false'}},true).ok,false);
  assert.equal(saveSettings(write,{uiPreferences:{sshQuotaShareEnabled:true}},false).ok,false);
  const saved=saveSettings(write,{uiPreferences:{sshQuotaShareEnabled:true,quotaLocalShareEnabled:false,
    officialOnlyUpgradeNotice:false,account:'ignored',groups:{}}},true);
  assert.deepEqual(saved,{ok:true,uiPreferences:{sshQuotaShareEnabled:true}});
  assert.deepEqual(writes,[{sshQuotaShareEnabled:true}]);
  assert.equal(settingsSnapshot(read,false).uiPreferences.quotaLocalShareEnabled,true);
});
