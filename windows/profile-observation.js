'use strict';
// CI only. Observe whether conventional application directories exist, never
// enumerate their children or save a runner's absolute paths or account data.
const path=require('node:path');
const {inspectLocal}=require('../payload/dist/windows-local');
const names=['desktopAbsent','cliAbsent','roamingAbsent','localAbsent','installationAbsent'];
const checkpoints=['before','staged','exerciseClosed','relaunchClosed','uninstalled'];
const runnerChecks=['before','after'];
function observeDefaults(env,phase,inspect=inspectLocal) {
  const absent=(dir,...parts)=>{
    if (!dir || !path.isAbsolute(dir)) return false;
    try { return inspect(path.join(dir,...parts))===null; }
    catch { return false; }
  };
  const apps=['Antigravity','Google Antigravity'];
  return {phase,
    desktopAbsent:absent(env.USERPROFILE,'.gemini','antigravity'),
    cliAbsent:absent(env.USERPROFILE,'.gemini','antigravity-cli'),
    roamingAbsent:apps.every(name=>absent(env.APPDATA,name)),
    localAbsent:apps.every(name=>absent(env.LOCALAPPDATA,name)),
    installationAbsent:apps.every(name=>absent(env.LOCALAPPDATA,'Programs',name)),
  };
}
function allAbsent(row) {
  return !!row && names.every(key=>row[key]===true);
}
function observedAt(rows,phases) {
  return Array.isArray(rows) && rows.length===phases.length &&
    rows.every((row,i)=>row?.phase===phases[i] && allAbsent(row));
}
module.exports={observeDefaults,allAbsent,observedAt,checkpoints,runnerChecks,names};
