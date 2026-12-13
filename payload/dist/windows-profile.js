'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {guard} = require('./windows-state');
const {localDirectory,inspectLocal} = require('./windows-local');

// Default desktop and CLI usage sources are read-only. Their paths are never
// selected by renderer options, and only the managed profile holds archives.
let initializedSources=null;
const originalHomes=new WeakMap();
const homeKeys=['USERPROFILE','HOME','HOMEDRIVE','HOMEPATH','AG_DIR','AG_METER_STATE_DIR'];
function userHome(env=process.env) {
  return originalHomes.get(env)?.USERPROFILE || env.USERPROFILE || require('node:os').homedir();
}
function homePath(value) {
  const normalized=path.win32.normalize(value).toLowerCase();
  return normalized===path.win32.parse(normalized).root ? normalized : normalized.replace(/\\+$/,'');
}
function sameHome(a,b) {
  return typeof a==='string' && typeof b==='string' && homePath(a)===homePath(b);
}
// Only restore the caller's home paths for explicitly launched user tools.
// The desktop and its own backend inherit the private home.
function userToolEnv(env=process.env,...layers) {
  const restored={...env};
  const original=originalHomes.get(env);
  if (original) {
    for (const key of Object.keys(restored)) if (homeKeys.includes(key.toUpperCase())) delete restored[key];
    for (const key of homeKeys) if (original[key]!==undefined) restored[key]=original[key];
  }
  // A Windows login shell can return a full snapshot of the desktop
  // environment. Do not reapply the private paths over the user's settings.
  for (const layer of layers) {
    if (!layer || typeof layer!=='object' || Array.isArray(layer)) continue;
    const entries=Object.entries(layer);
    const parts=Object.fromEntries(entries.filter(([k])=>/^HOME(DRIVE|PATH)$/i.test(k))
      .map(([k,v])=>[k.toUpperCase(),v]));
    const pair=original && typeof parts.HOMEDRIVE==='string' && typeof parts.HOMEPATH==='string';
    if (pair && !(sameHome(parts.HOMEDRIVE,env.HOMEDRIVE) && sameHome(parts.HOMEPATH,env.HOMEPATH))) {
      // A custom home on the same drive as the private home still needs
      // both components, even if the caller originally used another drive.
      Object.assign(restored,parts);
    }
    for (const [field,value] of entries) {
      const key=field.toUpperCase();
      if (original && homeKeys.includes(key)) {
        if (pair && Object.hasOwn(parts,key)) continue;
        if (sameHome(value,env[key])) continue;
        restored[key]=value;
      } else if (field!=='__proto__') restored[field]=value;
    }
  }
  return restored;
}
function historySources() { return initializedSources; }
function transcriptName(file,source,roots) {
  const dirs=source==='cli' ? [roots.agCliDir] : [roots.agDir,roots.agRuntimeDir,roots.agDesktopDir].filter(Boolean);
  for (const dir of dirs) {
    const rel=path.relative(path.join(dir,'brain'),file);
    if (!rel || path.isAbsolute(rel) || rel==='..' || rel.startsWith('..'+path.sep)) continue;
    // Use a logical name so a mirrored transcript has the same fallback ID,
    // even when no response ID exists. Never retain an absolute user path.
    return '/'+source+'/brain/'+rel.split(path.sep).join('/').toLowerCase();
  }
  throw Error('Unknown usage source');
}
function initialize(app = require('electron').app, env = process.env) {
  if (!localDirectory(env.LOCALAPPDATA)) throw Error('LocalAppData unavailable');
  const base = fs.realpathSync(env.LOCALAPPDATA);
  const profile = path.join(base,'HakimiProfile');
  const meter = path.join(profile,'meter');
  const ag = path.join(profile,'antigravity-data');
  const logs=path.join(profile,'logs');
  const crashes=path.join(profile,'Crashpad');
  const home=userHome(env);
  const privateHome=path.join(profile,'home');
  const privateGemini=path.join(privateHome,'.gemini');
  const agRuntimeDir=path.join(privateGemini,'antigravity');
  for (const dir of [profile,meter,ag,logs,crashes,privateHome,privateGemini]) {
    guard(dir);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    if (!localDirectory(dir) || path.relative(dir,fs.realpathSync(dir))) {
      throw Error('Unsafe Windows profile location');
    }
  }
  // The vendor owns creation of its runtime data directory. A redirected
  // existing private child must never be followed into the original profile.
  const runtime=inspectLocal(agRuntimeDir);
  if (runtime && !runtime.isDirectory()) throw Error('Unsafe desktop runtime directory');
  if (!originalHomes.has(env)) {
    originalHomes.set(env,Object.fromEntries(homeKeys.map(key=>[key,env[key]])));
  }
  app.setPath('home',privateHome);
  app.setPath('userData',profile);
  app.setPath('sessionData',profile);
  app.setPath('crashDumps',crashes);
  app.setAppLogsPath(logs);
  app.setAppUserModelId('Hakimi.Desktop');
  env.AG_METER_STATE_DIR = meter;
  env.AG_DIR = ag;
  env.USERPROFILE=privateHome;
  env.HOME=privateHome;
  if (/^[a-z]:/i.test(privateHome)) {
    env.HOMEDRIVE=privateHome.slice(0,2);
    env.HOMEPATH=privateHome.slice(2);
  }
  initializedSources=Object.freeze({agDir:ag,agRuntimeDir,agDesktopDir:path.join(home,'.gemini','antigravity'),
    agCliDir:path.join(home,'.gemini','antigravity-cli')});
  return profile;
}
module.exports = {initialize,historySources,transcriptName,userHome,userToolEnv};
