'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const feed = require('../payload/dist/windows-feed');
const {guard,checkSignature,main} = require('./deploy');

async function acquire() {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required');
  const seven = path.join(process.env.ProgramFiles,'7-Zip','7z.exe');
  if (!fs.existsSync(seven)) throw Error('需要已安装的 64 位 7-Zip');
  const asset = await feed.latest();
  const cache = path.join(process.env.LOCALAPPDATA,'HakimiDownloads');
  guard(cache);
  fs.mkdirSync(cache,{recursive:true});
  const installer = path.join(cache,'official-x64.exe');
  guard(installer);
  if (fs.existsSync(installer) && fs.lstatSync(installer).nlink !== 1) throw Error('Unexpected installer link');
  const {computeFileSha512Base64} = require('../payload/dist/hakimi-builder');
  if (!fs.existsSync(installer) || await computeFileSha512Base64(installer) !== asset.sha512) {
    console.error('Downloading official x64 ' + asset.version);
    await feed.download(asset,installer);
  }
  checkSignature(installer);
  // Extract the signed installer as data only, never invoke NSIS.
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'hakimi-source-'));
  guard(temp);
  const source = path.join(temp,'extracted');
  try {
    const extract = (file,dest,extra=[]) => execFileSync(seven,['x','-y','-o'+dest,file,...extra],
      {windowsHide:true,stdio:'ignore',timeout:180000});
    extract(installer,temp,['-r','app-64.7z']);
    const nested = fs.readdirSync(temp,{recursive:true}).filter(p => path.basename(p)==='app-64.7z');
    if (nested.length!==1) throw Error('Expected exactly one app-64.7z');
    extract(path.join(temp,nested[0]),source);
    const {builtinAsar} = require('../payload/dist/asar-engine');
    const pkg = JSON.parse(builtinAsar.extractFile(path.join(source,'resources','app.asar'),'package.json').toString('utf8'));
    if (pkg.version !== asset.version) throw Error('Version mismatch');
    main('stage',source);
  } finally {
    if (path.dirname(temp) === path.resolve(os.tmpdir()) && path.basename(temp).startsWith('hakimi-source-')) {
      guard(temp);
      fs.rmSync(temp,{recursive:true,force:true,maxRetries:2});
    }
  }
}
if (require.main === module) acquire().catch(error => { console.error(error.message); process.exitCode=1; });
