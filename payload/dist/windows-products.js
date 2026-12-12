'use strict';

// Read installed product metadata only. Never run a program found via PATH or
// inspect an editor's settings, sign-in storage, accounts or extension state.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { builtinAsar, withNoAsar } = require('./asar-engine');

const CLI_HELP = 'https://antigravity.google/docs/cli/getting-started/';
const EXTENSION_HELP = 'https://antigravity.google/docs/ide/extensions/vscode/';
const VERSION = /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/;
const MAX_METADATA = 1024 * 1024;

function isLocalAbsolute(p) {
  return typeof p === 'string' && path.isAbsolute(p) &&
    (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(p));
}

function fileAt(dir, ...parts) {
  if (!isLocalAbsolute(dir)) return null;
  try {
    const filename = path.join(dir, ...parts);
    for (let p = filename; p !== path.dirname(p); p = path.dirname(p)) {
      const stat = fs.lstatSync(p);
      if (stat.isSymbolicLink() || (p === filename && !stat.isFile())) return null;
    }
    return filename;
  } catch { return null; }
}

function readDesktopVersion(directory) {
  return withNoAsar(() => {
    const archive = fileAt(directory,'resources','app.asar');
    if (!archive || !fileAt(directory,'Antigravity.exe')) return null;
    try {
      // Do not mistake the separate Antigravity IDE for Antigravity App.
      const pkg = builtinAsar.statFile(archive,'package.json');
      if (!pkg?.size || pkg.size > MAX_METADATA || pkg.link || pkg.unpacked) return null;
      const info = JSON.parse(builtinAsar.extractFile(archive,'package.json').toString('utf8'));
      if (!VERSION.test(info.version) || typeof info.main !== 'string') return null;
      const ui = builtinAsar.statFile(archive,'dist/utils.js');
      const preload = builtinAsar.statFile(archive,'dist/preload.js');
      return ui && preload ? info.version : null;
    } catch { return null; }
  });
}

function officialCandidates(env = process.env) {
  const roots = [env.LOCALAPPDATA, env.ProgramFiles, env.ProgramW6432].filter(isLocalAbsolute);
  if (isLocalAbsolute(env.LOCALAPPDATA)) roots.unshift(path.join(env.LOCALAPPDATA, 'Programs'));
  return [...new Set(roots.flatMap(root => ['Antigravity','Google Antigravity'].map(name => path.join(root,name))))];
}

function desktopVersions(options = {}) {
  const candidates = options.officialApp ? [options.officialApp] : officialCandidates(options.env);
  const installed = options.appPath || (process.resourcesPath && path.dirname(process.resourcesPath));
  const hakimiVersion = readDesktopVersion(installed);
  const matches = candidates.map(dir => ({dir,version:readDesktopVersion(dir)})).filter(row => row.version);
  const current = matches.sort((a,b) => b.version.localeCompare(a.version,'en',{numeric:true}))[0];
  return { officialApp: current?.dir || null, officialVersion: current?.version || null, hakimiVersion };
}

function extensionVersion(homeDir, editor) {
  if (!isLocalAbsolute(homeDir)) return null;
  const directory = path.join(homeDir,editor,'extensions');
  let entries;
  try {
    for (let p = directory; p !== path.dirname(p); p = path.dirname(p)) {
      if (fs.lstatSync(p).isSymbolicLink()) return null;
    }
    entries = fs.readdirSync(directory,{withFileTypes:true});
  } catch { return null; }
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^google\.google-antigravity-\d+\./i.test(entry.name)) continue;
    try {
      const file = fileAt(directory,entry.name,'package.json');
      if (!file || fs.statSync(file).size > MAX_METADATA) continue;
      const meta = JSON.parse(fs.readFileSync(file,'utf8'));
      if (String(meta.publisher).toLowerCase() !== 'google' || meta.name !== 'google-antigravity') continue;
      if (typeof meta.version === 'string' && VERSION.test(meta.version)) found.push(meta.version);
    } catch {}
  }
  return found.sort((a,b) => b.localeCompare(a,'en',{numeric:true}))[0] || null;
}

function companions({env=process.env,homeDir=os.homedir()}={}) {
  const agy = fileAt(env.LOCALAPPDATA,'agy','bin','agy.exe');
  return {
    status:'windows_products',
    cli: Boolean(agy),
    vscode: extensionVersion(homeDir,'.vscode'),
    insiders: extensionVersion(homeDir,'.vscode-insiders'),
  };
}
module.exports = { CLI_HELP, EXTENSION_HELP, readDesktopVersion, desktopVersions, officialCandidates, companions };
