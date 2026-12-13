'use strict';
// Synthetic records for negative evidence validation only. They never enter
// lifecycle.json, an upload step or the actual Windows qualification process.
function profileFixture(phases) {
  return phases.map(phase=>({phase,desktopAbsent:true,cliAbsent:true,roamingAbsent:true,
    localAbsent:true,installationAbsent:true}));
}
function desktopFixture(revision='b'.repeat(40)) {
  const {uiChecks,clientChecks}=require('../../windows/native-evidence');
  const installer=nativeFixture(revision);
  const sourceSha256='c'.repeat(64),officialVersion='2.40.0';
  const installClick={
    commit:revision,sourceSha256,version:officialVersion,source:'cached',
    runtime:{platform:'win32',arch:'x64',version:'22.4.0',exit:0,sha256:'7'.repeat(64)},
    files:installer.files,manifest:installer.manifest,clientExit:0,installerExit:0,observerExit:0,
    ui:Object.fromEntries(uiChecks.map(key=>[key,true])),
    ...Object.fromEntries(clientChecks.map(key=>[key,true])),
  };
  const sample=mode=>({
    mode,verifiedLaunch:true,spawned:true,responding:true,cleanClose:true,closeExitCode:0,
    isolatedDirectories:true,noProfileOverrides:true,preferenceWritten:true,themeWritten:true,presetWritten:true,contextTabWritten:true,languageWritten:true,
    interaction:{available:true,meter:true,tokens:true,quota:true,defaultUsed:mode==='exercise',
      tokenDirect:mode==='exercise',tokenOverflow:mode==='restore',tokenMenuOpened:mode==='restore',
      tokenPanel:true,tokenPanelClosed:true,
      languageSimplified:mode==='exercise',languageEnglish:mode==='exercise',
      languageRestoredEnglish:mode==='restore',languageTraditional:mode==='restore',languageReturnedSimplified:mode==='restore',
      themeInitialAuto:mode==='exercise',themeSelectedLight:mode==='exercise',
      themeRestoredLight:mode==='restore',themeSelectedDark:mode==='restore',themeReturnedAuto:mode==='restore',
      presetOpened:true,presetClosed:true,presetInitialPurple:mode==='exercise',presetChangedBlue:mode==='exercise',
      presetRestoredBlue:mode==='restore',presetReturnedPurple:mode==='restore',
      initialSession:mode==='exercise',speedSelected:mode==='exercise',settingsSelected:mode==='exercise',sessionReturned:mode==='exercise',
      initialDaily:true,weeklySelected:true,monthlySelected:true,yearlySelected:true,cumulativeSelected:true,dailyReturned:true,
      savedSpeedTab:mode==='exercise',restoredSpeedTab:mode==='restore',restoredSessionTab:mode==='restore',
      remainingSelected:mode==='restore',panel:true,closePanel:true,
      toggled:mode==='exercise',restored:mode==='restore'},
  });
  const checks=['tree','header','version','vendor_signature','worker','tools','meter','language',
    'markdown','updater','tabs','power','startup'].map(id=>({id,level:'OK'}));
  const actions=[['activate','initial'],['activate','cached'],['rollback','initial'],['uninstall','none']]
    .map(([action,target])=>({action,target,verified:true}));
  const reading=first=>({available:true,tokenInvoked:true,tokenPanel:true,tokenPanelClosed:true,totalCard:true,
    initialTotal:first,updatedTotal:!first});
  const history={source:'synthetic-transcripts',authenticated:false,commit:revision,unchanged:true,
    expectedTotals:[12345,35801,35801],defaults:profileFixture(['historyClosed','historyRestartClosed']),
    windows:[{...sample('history'),interaction:reading(true),refresh:reading(false)},
      {...sample('historyRestart'),interaction:reading(false)}]};
  return {
    revision,sourceSha256,officialVersion,installClick,history,
    deploymentComplete:true,lifecycleComplete:true,profileInitiallyAbsent:true,
    defaultLocations:profileFixture(['before','staged','exerciseClosed','relaunchClosed','uninstalled']),
    doctor:{ok:true,checks},
    setup:[
      ['online','installed',['manifest','download','signature','extract','pack','promote','complete','activate']],
      ['doctor','healthy',['doctor']],
      ['cached','installed',['manifest','cache','extract','pack','complete','activate']],
      ['rollback','restored',['rollback']],
      ['uninstall','deactivated',['uninstall']],
    ].map(([action,result,phases])=>({action,result,phases,statusExit:0,exit:0,protocol:true})),
    deployment:{actions,sameVersionCache:true,cacheAndOriginalIntact:true,managedVersionsRemoved:true,profileRetained:true},
    interactions:{meter:true,tokens:true,quota:true,defaultUsed:true,panel:true,preferenceSurvivesRestart:true},
    windows:[sample('exercise'),sample('restore')],
  };
}
function layoutFixture() {
  const {captures,checks,sessionChecks}=require('../../windows/layout-evidence');
  return captures.map(({scene,scale},index)=>({
    synthetic:true,scene,code:0,requestedScale:scale,ok:true,
    result:{checks:Object.fromEntries((scene==='session'?sessionChecks:checks).map(key=>[key,true])),
      ...(scene==='session'?{timeline:[[20,50,0,38,28,20],[40,100,116,46,88,60],
        [null,null,null,46,88,60],[60,150,750,53,90,120]]}:{}),
      scene,scale,before:38,after:53,failure:null},
    screenshot:{width:1440,height:960,bytes:1024,sha256:String(index+1).repeat(64)},
  }));
}
function nativeFixture(commit) {
  const {observations,deliverables}=require('../../windows/native-evidence');
  return {commit,compilerExit:0,windowExit:0,target:'net48-x64',authenticode:false,checks:[...observations],
    manifest:'4'.repeat(64),files:Object.fromEntries(deliverables.map((name,i)=>[name,String(i+1).repeat(64)])),
    screenshot:{width:624,height:592,bytes:75312,sha256:'3'.repeat(64)}};
}
function upgradeFixture(commit) {
  const {releases}=require('../../windows/upgrade-reference');
  const sources=releases.map((ref,index)=>({
    version:ref.version,build:ref.build,generation:ref.generation,size:ref.size,crc32c:ref.crc32c,
    installerSha512:ref.sha512||Buffer.alloc(64,1).toString('base64'),
    digestSource:ref.sha512?'official-manifest':'measured',googleSigned:true,unchanged:true,
    sourceSha256:String(index+1).repeat(64),identity:String(index+3).repeat(64),
    checkedAt:['installed','updated','rollback','removed'],
  }));
  const [old,next]=sources.map(source=>source.identity);
  return {schema:2,commit,authenticated:false,sources,failure:null,
    installations:[
      {phase:'updated',active:next,previous:old,staged:false,unexpected:0,versions:[old,next],receipts:[old,next]},
      {phase:'rollback',active:old,previous:next,staged:false,unexpected:0,versions:[old,next],receipts:[old,next]},
      {phase:'removed',active:null,previous:null,staged:false,unexpected:0,versions:[],receipts:[]},
    ],
    profileChecks:['initial','updated','rollback','removed'].map(phase=>({phase,sha256:'d'.repeat(64)})),
    defaults:profileFixture(['before','installed','updated','rollback','removed']),
    switch:{from:sources[0].identity,to:sources[1].identity,staged:true,workerVerified:true,
      prepared:true,exit:0,result:'ready'},
    windows:['initial','updated','rollback'].map((phase,index)=>{
      const {version,identity}=sources[index===1?1:0];
      const comparison={source:'explicit-directory',official:sources[1].version,managed:version,
        ok:true,clean:'OK',signature:'OK',vendor:'OK',sync:index===1?'OK':'WARN',match:index===1?'OK':null};
      return {phase,version,identity,comparison,shortcut:true,clientResponsive:true,clientExit:0,fullyClosed:true};
    }),rollbackVerified:true,removed:true,profileRetained:true};
}
module.exports={desktopFixture,layoutFixture,profileFixture,nativeFixture,upgradeFixture};
