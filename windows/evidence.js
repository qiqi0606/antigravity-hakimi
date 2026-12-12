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
function desktopGate(report) {
  const windows=report?.windows;
  const controls=['meter','tokens','quota','defaultUsed','panel','preferenceSurvivesRestart'];
  const missing=controls.filter(name=>report?.interactions?.[name]!==true);
  const pair=Array.isArray(windows) && windows.length===2 &&
    windows.every(item=>item.spawned===true && item.responding===true && item.cleanClose===true &&
      item.closeExitCode===0 && item.isolatedDirectories===true && item.noProfileOverrides===true &&
      item.preferenceWritten===true && item.interaction?.available===true);
  if (report?.profileInitiallyAbsent!==true || report?.defaultDataUntouched!==true) missing.push('profileIsolation');
  if (!pair) missing.push('twoObservableWindows');
  if (report?.deploymentComplete!==true) missing.push('deployment');
  return {observed:missing.length===0,missing};
}
module.exports={tapCases,caseCoverage,featureEvidence,desktopGate,desktopEnvironment};
