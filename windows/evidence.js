'use strict';

// A test file can be related to a feature without exercising its actual host
// behavior. Preserve exact names and unexecuted cases for the reviewer.
function tapCases(output) {
  const rows=[];
  const pattern=/^(not ok|ok) (\d+) - (.*?)(?:\s+# (SKIP|TODO)\b.*)?\r?$/gm;
  for (const [,result,number,title,directive] of output.matchAll(pattern)) {
    rows.push({number:Number(number),title:title.replace(/\\([#\\])/g,'$1'),
      result:directive?.toLowerCase() || (result==='ok'?'pass':'fail')});
  }
  return rows;
}
function caseCoverage(plan,rows) {
  const titles = new Set(plan.expected.map(item=>item.name));
  const counts = new Map();
  for (const row of rows) counts.set(row.title,(counts.get(row.title) || 0)+1);
  const missing=plan.expected.filter(item=>!counts.has(item.name));
  const unexpected=rows.filter(row=>!titles.has(row.title));
  const duplicates=[...counts].filter(([,count])=>count>1).map(([title])=>title);
  const completed=rows.every((row,index)=>row.number===index+1 && row.result==='pass');
  return {expected:plan.expected.length,missing,unexpected,duplicates,
    complete:completed && rows.length>0 && !missing.length && !unexpected.length && !duplicates.length};
}
function featureEvidence(features,commands) {
  return features.map(item=>{
    const match=commands.filter(c=>c.kind==='regression' ? item.verify_cmd.includes('test/'+c.id+'.test.js') :
      c.args?.length===1 && item.verify_cmd.split(/\s*&&\s*/).includes('node '+c.args[0]));
    return {id:item.id,declared:item.verify_cmd,scenario:item.expected||item.title,
      relatedCommands:match.map(c=>({id:c.id,exit:c.exit,status:c.status,cases:c.cases?.length || 0})),
      verified:false,needs:['source-and-behavior-comparison','live-window','independent-review']};
  });
}
function desktopEnvironment(env) {
  const result={};
  for (const [key,value] of Object.entries(env)) {
    if (!/^(?:AG_DIR|AG_CLI_DIR|AG_METER_STATE_DIR|ELECTRON_RUN_AS_NODE|NODE_OPTIONS|NODE_PATH)$/i.test(key)) {
      result[key]=value;
    }
  }
  return result;
}

// A responsive process or a synthetic Edge page alone cannot qualify the
// renderer in the installed client. Only the known controls are observed.
function tokenAccess(sample) {
  const direct=sample?.tokenDirect===true && sample.tokenOverflow===false && sample.tokenMenuOpened===false;
  const overflow=sample?.tokenDirect===false && sample.tokenOverflow===true && sample.tokenMenuOpened===true;
  return (direct || overflow) && sample.tokens===true && sample.tokenPanel===true && sample.tokenPanelClosed===true;
}
// Waiting for the renderer is observation-only. The second formal pass must
// still exercise Tokens if the first pass could not toggle a quota preference.
function relaunchMode(first) {
  return first?.available === true && first.toggled === true ? 'restore' : 'tokens';
}
// A visible quota widget can contain cached data while signed out. The
// unauthenticated public job has no means of proving this prerequisite.
function signedInEvidence(report) {
  return report?.authenticated===true && report.interactions?.liveQuotaRefresh===true &&
    Array.isArray(report.windows) && report.windows.length===2 &&
    report.windows.every(row=>row?.interaction?.googleContinueVisible===false &&
      row.interaction.signInVisible===false && row.interaction.quota===true);
}
function desktopGate(report) {
  const windows=report?.windows;
  const first=windows?.[0]?.interaction || {},second=windows?.[1]?.interaction || {};
  const both=name=>first[name]===true && second[name]===true;
  const controls={
    meter:both('meter'),tokens:tokenAccess(first) && tokenAccess(second),quota:both('quota'),
    defaultUsed:first.defaultUsed===true && first.remainingSelected===false,
    panel:first.panel===true && first.closePanel===true,
    preferenceSurvivesRestart:first.toggled===true && second.remainingSelected===true &&
      second.defaultUsed===false && second.restored===true &&
      windows?.[0]?.preferenceWritten===true && windows?.[1]?.preferenceWritten===true,
  };
  const missing=Object.keys(controls).filter(name=>!controls[name] || report?.interactions?.[name]!==true);
  if (!['initialSession','speedSelected','settingsSelected','sessionReturned'].every(k=>first[k]===true)) {
    missing.push('contextTabs');
  }
  if (!['initialDaily','weeklySelected','monthlySelected','yearlySelected','cumulativeSelected','dailyReturned'].every(both)) {
    missing.push('heatmapTabs');
  }
  if (!['themeInitialAuto','themeSelectedLight'].every(k=>first[k]===true) ||
      !['themeRestoredLight','themeSelectedDark','themeReturnedAuto'].every(k=>second[k]===true) ||
      windows?.[0]?.themeWritten!==true || windows?.[1]?.themeWritten!==true) missing.push('themeRestart');
  if (!['languageSimplified','languageEnglish'].every(k=>first[k]===true) ||
      !['languageRestoredEnglish','languageTraditional','languageReturnedSimplified'].every(k=>second[k]===true) ||
      windows?.[0]?.languageWritten!==true || windows?.[1]?.languageWritten!==true) missing.push('languageRestart');
  if (first.savedSpeedTab!==true || second.panel!==true || second.closePanel!==true ||
      second.restoredSpeedTab!==true || second.restoredSessionTab!==true ||
      windows?.[0]?.contextTabWritten!==true || windows?.[1]?.contextTabWritten!==true) missing.push('contextRestart');
  if (!both('presetOpened') || !both('presetClosed') ||
      first.presetInitialPurple!==true || first.presetChangedBlue!==true ||
      second.presetRestoredBlue!==true || second.presetReturnedPurple!==true ||
      windows?.[0]?.presetWritten!==true || windows?.[1]?.presetWritten!==true) missing.push('paletteRestart');
  const pair=Array.isArray(windows) && windows.length===2 &&
    windows.every((item,index)=>item?.mode===(index?relaunchMode(first):'exercise') &&
      item.verifiedLaunch===true && item.spawned===true && item.responding===true && item.cleanClose===true &&
      item.closeExitCode===0 && item.isolatedDirectories===true && item.noProfileOverrides===true &&
      item.interaction?.available===true);
  const {observedAt,checkpoints}=require('./profile-observation');
  if (report?.profileInitiallyAbsent!==true || !observedAt(report?.defaultLocations,checkpoints)) missing.push('profileIsolation');
  if (!pair) missing.push('twoObservableWindows');
  if (!require('./installed-history').historyGate(report?.history,report?.revision)) missing.push('installedHistory');
  const checks=report?.doctor?.checks;
  const installed=['tree','header','version','vendor_signature','worker','tools','meter','language',
    'markdown','updater','tabs','power','startup'];
  if (report?.doctor?.ok!==true || !Array.isArray(checks) || checks.some(c=>!['OK','WARN'].includes(c?.level)) ||
      !installed.every(id=>checks.some(c=>c.id===id && c.level==='OK'))) missing.push('diagnostics');
  if (!require('./setup-observation').observed(report?.setup)) missing.push('installerProtocol');
  if (!require('./native-evidence').clickGate(report)) missing.push('installerWindow');
  const deploy=report?.deployment;
  const actions=[['activate','initial'],['activate','cached'],['rollback','initial'],['uninstall','none']];
  if (report?.deploymentComplete!==true || report.failure || report.windowFailure ||
      !Array.isArray(deploy?.actions) || deploy.actions.length!==actions.length ||
      !actions.every(([action,target],i)=>deploy.actions[i]?.action===action &&
        deploy.actions[i].target===target && deploy.actions[i].verified===true) ||
      !['sameVersionCache','cacheAndOriginalIntact','managedVersionsRemoved','profileRetained']
        .every(k=>deploy[k]===true)) missing.push('deployment');
  return {observed:missing.length===0,missing};
}
module.exports={tapCases,caseCoverage,featureEvidence,desktopGate,signedInEvidence,desktopEnvironment,tokenAccess,relaunchMode};
