'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {guard} = require('./windows-state');
const {localDirectory} = require('./windows-local');

// Default desktop and CLI usage sources are read-only. Their paths are never
// selected by renderer options, and only the managed profile holds archives.
let initializedSources=null;
function historySources() { return initializedSources; }
function transcriptName(file,source,roots) {
  const dirs=source==='cli' ? [roots.agCliDir] : [roots.agDir,roots.agDesktopDir];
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
  for (const dir of [profile,meter,ag,logs,crashes]) {
    guard(dir);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    if (!localDirectory(dir) || path.relative(dir,fs.realpathSync(dir))) {
      throw Error('Unsafe Windows profile location');
    }
  }
  app.setPath('userData',profile);
  app.setPath('sessionData',profile);
  app.setPath('crashDumps',crashes);
  app.setAppLogsPath(logs);
  app.setAppUserModelId('Hakimi.Desktop');
  env.AG_METER_STATE_DIR = meter;
  env.AG_DIR = ag;
  const home=env.USERPROFILE || require('node:os').homedir();
  initializedSources=Object.freeze({agDir:ag,agDesktopDir:path.join(home,'.gemini','antigravity'),
    agCliDir:path.join(home,'.gemini','antigravity-cli')});
  return profile;
}
module.exports = {initialize,historySources,transcriptName};
