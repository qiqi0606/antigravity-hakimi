'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {guard} = require('./windows-state');
const {localDirectory} = require('./windows-local');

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
  return profile;
}
module.exports = {initialize};
