'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {builtinAsar:asar}=require('../payload/dist/asar-engine');
const {packHakimiAsar}=require('../payload/dist/hakimi-asar-packer');
const {cleanRemoteManagerSource,TAGS}=require('../payload/dist/modular-installer');

test('Windows packs keep the host bootstrap byte-for-byte and observe connection lifecycle only once',t=>{
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'hakimi SSH 模拟 '));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const src=path.join(base,'source');
  fs.mkdirSync(path.join(src,'dist','remote'),{recursive:true});
  const put=(file,content)=>fs.writeFileSync(path.join(src,file),content);
  put('package.json',JSON.stringify({name:'fixture',version:'2.40.0',main:'dist/main.js'}));
  put('dist/main.js','"use strict";\n');
  put('dist/preload.js','const electron_1 = {};\n');
  put('dist/utils.js',[
    'function setupNodeWrapper(env) { return env; }',
    'function createWindow(url, storageManager) {',
    '    const win = { loadURL() {} };',
    '    void win.loadURL(url);',
    '    return win;',
    '}',
    'function showOrCreateWindow(port) {',
    '    const wins = [];',
    '    if (wins.length) {',
    '        wins[0].focus();',
    '        return;',
    '    }',
    '        createWindow(`${constants_1.WINDOW_ORIGIN}:${port}/`);',
    '}',
  ].join('\n'));
  // No shell content or remote execution. A host with a different bootstrap must still pack.
  const bootstrap=Buffer.from('/* 合成 */\r\nmodule.exports = Object.freeze({});\r\n');
  const manager=[
    'class RemoteManager {',
    '    onConnected(entry, sshSession) {',
    '        entry.session = sshSession;',
    '    }',
    '    disposeHost(entry) {',
    '        entry.disposed = true;',
    '    }',
    '}',
    'module.exports = { RemoteManager };',
    '',
  ].join('\n');
  const script='dist/remote/bootstrapScript.js';
  const lifecycle='dist/remote/remoteManager.js';
  put(script,bootstrap);
  put(lifecycle,manager);
  let srcAsar=path.join(base,'source.asar');
  asar.createPackageWithOptions(src,srcAsar,{});
  for (const step of [1,2]) {
    const destAsar=path.join(base,'packed-'+step+'.asar');
    const packed=packHakimiAsar({srcAsar,destAsar,windowsProfile:true,skipConfig:true,
      stateDir:path.join(base,'state'),preserveOfficialBootstrap:step===1});
    assert.equal(packed.inspect.sshReady,true);
    assert.equal(packed.inspect.sshManagerReady,true);
    assert.equal(packed.inspect.sshBootstrapUntagged,true);
    assert.deepEqual(asar.extractFile(destAsar,script),bootstrap);
    const entries=new Set(asar.listPackage(destAsar));
    const {PAYLOAD_FILES,WINDOWS_PAYLOAD_FILES}=require('../payload/dist/hakimi-asar-packer');
    for (const name of WINDOWS_PAYLOAD_FILES) assert.ok(entries.has('/dist/'+name.split(path.sep).join('/')),name);
    for (const name of ['meter-region-unlock.js','meter-cli-unlock.js','region-unlock-core.py']) {
      assert.ok(PAYLOAD_FILES.includes(name));
      assert.ok(!entries.has('/dist/'+name));
      assert.ok(!require('../windows/toolset').files.includes('payload/dist/'+name));
    }
    const injected=asar.extractFile(destAsar,lifecycle).toString('utf8');
    assert.equal(cleanRemoteManagerSource(injected),manager);
    assert.equal(injected.split('.recordRemoteSession(').length,2);
    assert.equal(injected.split('.forgetRemoteSession(').length,2);
    assert.equal(asar.extractFile(destAsar,'dist/utils.js').toString().split('.registerHub(').length,2);
    srcAsar=destAsar;
  }
  const {PAYLOAD_FILES,WINDOWS_PAYLOAD_FILES}=require('../payload/dist/hakimi-asar-packer');
  for (const [index,name] of PAYLOAD_FILES.filter(n=>!WINDOWS_PAYLOAD_FILES.includes(n)).entries()) {
    const legacy='dist/'+name.toUpperCase();
    put(legacy,'inert fixture');
    const original=path.join(base,'mixed-'+index+'.asar');
    const destAsar=path.join(base,'rejected-'+index+'.asar');
    asar.createPackageWithOptions(src,original,{unpack:rel=>index===1 && rel===legacy});
    const bytes=fs.readFileSync(original);
    assert.throws(()=>packHakimiAsar({srcAsar:original,windowsProfile:true,skipConfig:true,destAsar}),
      {code:'INCOMPATIBLE_ASAR'});
    assert.deepEqual(fs.readFileSync(original),bytes);
    assert.equal(fs.existsSync(destAsar),false);
    fs.unlinkSync(path.join(src,legacy));
  }
  for (const [index,tag] of [TAGS.SSH_BOOTSTRAP_START,TAGS.SSH_BOOTSTRAP_END].entries()) {
    put(script,tag+'\n'+bootstrap.toString());
    const original=path.join(base,'unexpected-'+index+'.asar');
    asar.createPackageWithOptions(src,original,{});
    assert.throws(()=>packHakimiAsar({srcAsar:original,windowsProfile:true,skipConfig:true,
      stateDir:path.join(base,'state'),destAsar:path.join(base,'reject-'+index+'.asar')}),
      {code:'INCOMPATIBLE_ASAR'});
  }
});
