'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {assertNotOfficialAntigravityApp} = require('./asar-engine');

function initialize(app = require('electron').app, env = process.env) {
  if (!env.LOCALAPPDATA || !path.isAbsolute(env.LOCALAPPDATA)) throw Error('LocalAppData unavailable');
  const base = fs.realpathSync(env.LOCALAPPDATA);
  const profile = path.join(base,'HakimiProfile');
  const meter = path.join(profile,'meter');
  const ag = path.join(profile,'antigravity-data');
  for (const dir of [profile,meter,ag]) {
    assertNotOfficialAntigravityApp(dir,'prepare profile');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    if (fs.lstatSync(dir).isSymbolicLink() || path.relative(dir,fs.realpathSync(dir))) {
      throw Error('Unsafe Windows profile location');
    }
  }
  app.setPath('userData',profile);
  app.setPath('sessionData',profile);
  app.setAppUserModelId('Hakimi.Desktop');
  env.AG_METER_STATE_DIR = meter;
  env.AG_DIR = ag;
  return profile;
}
module.exports = {initialize};
