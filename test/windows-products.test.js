'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const test = require('node:test');
const {builtinAsar} = require('../payload/dist/asar-engine');
const {companions,readDesktopVersion} = require('../payload/dist/windows-products');
const {checkAppVersionSync} = require('../payload/dist/modules-config');

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'hakimi 产品 '));
  t.after(() => fs.rmSync(tmp,{recursive:true,force:true}));
  return tmp;
}

test('Windows products inspect metadata only and distinguish missing, stable and insiders', t => {
  const homeDir = fixture(t);
  const env = {LOCALAPPDATA:path.join(homeDir,'Local')};
  const read = () => companions({homeDir,env});
  assert.deepEqual(read(),{status:'windows_products',cli:false,vscode:null,insiders:null});
  const cliDir = path.join(env.LOCALAPPDATA,'agy','bin');
  fs.mkdirSync(cliDir,{recursive:true});
  fs.writeFileSync(path.join(cliDir,'agy.exe'),'non-executable fixture');
  function extension(channel,version,publisher='Google') {
    const extDir = path.join(homeDir,channel,'extensions','google.google-antigravity-'+version+'-win32-x64');
    fs.mkdirSync(extDir,{recursive:true});
    fs.writeFileSync(path.join(extDir,'package.json'),JSON.stringify({name:'google-antigravity',publisher,version}));
  }
  extension('.vscode','1.9.3');
  extension('.vscode','1.10.0');
  extension('.vscode','9.99.0','Other');
  extension('.vscode-insiders','2.0.0');
  assert.deepEqual(read(),{status:'windows_products',cli:true,vscode:'1.10.0',insiders:'2.0.0'});
  assert.equal(JSON.stringify(read()).includes(homeDir),false);
});

test('Windows compares client ASAR versions without relying on Mac plist or returning IDE versions', t => {
  const root = fixture(t);
  function desktop(label,version,ide=false) {
    const dir = path.join(root,label);
    const src = path.join(root,'source-'+label);
    fs.mkdirSync(path.join(dir,'resources'),{recursive:true});
    fs.mkdirSync(path.join(src,'dist'),{recursive:true});
    fs.writeFileSync(path.join(src,'package.json'),JSON.stringify({version,main:'dist/main.js'}));
    fs.writeFileSync(path.join(dir,'Antigravity.exe'),'fixture');
    if (!ide) for (const file of ['preload.js','utils.js']) fs.writeFileSync(path.join(src,'dist',file),'');
    builtinAsar.createPackageWithOptions(src,path.join(dir,'resources','app.asar'));
    return dir;
  }
  const a = desktop('older','2.39.1');
  const b = desktop('newer','2.40.0');
  const compare = (officialApp,appPath) => checkAppVersionSync({platform:'win32',officialApp,appPath});
  assert.deepEqual(compare(b,a),{officialVersion:'2.40.0',hakimiVersion:'2.39.1',outdated:true,hakimiAhead:false});
  assert.equal(compare(a,b).hakimiAhead,true);
  assert.equal(compare(b,b).outdated,false);
  assert.equal(readDesktopVersion(desktop('ide','9.9.9',true)),null);
  assert.equal(compare(path.join(root,'missing'),b).outdated,false);
});

test('Windows metadata lookup rejects UNC and stops at a junction before reading descendants',()=>{
  const {inspectLocal}=require('../payload/dist/windows-local');
  const calls=[];
  const opts={path:path.win32,io:{lstatSync(file) {
    calls.push(file);
    return {isDirectory:()=>true,isSymbolicLink:()=>file.endsWith('\\link')};
  }}};
  assert.throws(()=>inspectLocal('\\\\server\\share\\package.json',opts),/local/);
  assert.deepEqual(calls,[]);
  assert.throws(()=>inspectLocal('D:\\根目录\\link\\child\\package.json',opts),/Linked/);
  assert.deepEqual(calls,['D:\\根目录','D:\\根目录\\link']);
  calls.length=0;
  opts.io.lstatSync=file=>{calls.push(file);return undefined;};
  assert.equal(inspectLocal('D:\\missing\\child.exe',opts),null);
  assert.deepEqual(calls,['D:\\missing']);
});

test('Windows CLI and editor discovery ignore junctions and hard-linked metadata',t=>{
  const root=fixture(t);
  const local=path.join(root,'local');
  const home=path.join(root,'account');
  const source=path.join(root,'elsewhere');
  fs.mkdirSync(path.join(source,'bin'),{recursive:true});
  fs.writeFileSync(path.join(source,'bin','agy.exe'),'fixture');
  fs.mkdirSync(local);
  fs.symlinkSync(source,path.join(local,'agy'),'junction');
  const ext=path.join(home,'.vscode','extensions','google.google-antigravity-1.2.3');
  fs.mkdirSync(ext,{recursive:true});
  const meta=path.join(root,'package.json');
  fs.writeFileSync(meta,JSON.stringify({name:'google-antigravity',publisher:'Google',version:'1.2.3'}));
  fs.linkSync(meta,path.join(ext,'package.json'));
  assert.deepEqual(companions({homeDir:home,env:{LOCALAPPDATA:local}}),
    {status:'windows_products',cli:false,vscode:null,insiders:null});
});
