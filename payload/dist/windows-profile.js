'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {guard} = require('./windows-state');
const {localDirectory} = require('./windows-local');

// Keep the default CLI transcript source read-only and independent from the
// archive destination. Renderer options and inherited AG_CLI_DIR do not
// select the source inside the desktop application.
let initializedSources=null;
function historySources() { return initializedSources; }
function initialize(app = require('electron').app, env = process.env) {
  if (!localDirectory(env.LOCALAPPDATA)) throw Error('LocalAppData unavailable');
  const base = fs.realpathSync(env.LOCALAPPDATA);
  const profile = path.join(base,'HakimiProfile');
  const meter = path.join(profile,'meter');
  const ag = path.join(profile,'antigravity-data');
  for (const dir of [profile,meter,ag]) {
    guard(dir);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    if (!localDirectory(dir) || path.relative(dir,fs.realpathSync(dir))) {
      throw Error('Unsafe Windows profile location');
    }
  }
  app.setPath('userData',profile);
  app.setPath('sessionData',profile);
  app.setAppUserModelId('Hakimi.Desktop');
  env.AG_METER_STATE_DIR = meter;
  env.AG_DIR = ag;
  const home=env.USERPROFILE || require('node:os').homedir();
  initializedSources=Object.freeze({agDir:ag,agCliDir:path.join(home,'.gemini','antigravity-cli')});
  return profile;
}
module.exports = {initialize,historySources};
