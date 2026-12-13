'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const {initialize} = require('../payload/dist/windows-profile');
const {injectMainNetworkSource, cleanMainNetworkSource} = require('../payload/dist/modular-installer');
test('profile startup precedes proxy and vendor entry, and remains reversible', () => {
  const src = '"use strict";\nstartApplication();\n';
  const injected = injectMainNetworkSource(src,'./dist/hakimi-network',true);
  assert.ok(injected.includes('./dist/windows-profile'));
  assert.ok(injected.indexOf('windows-profile')<injected.indexOf('initializeNetwork'));
  assert.equal(cleanMainNetworkSource(injected).trim(),src.trim());
  assert.ok(!injectMainNetworkSource(src).includes('windows-profile'));
});
test('Chinese profile survives cold starts and does not touch neighboring data',()=>{
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'配置 目录 '));
  try {
    const env = {LOCALAPPDATA:temp};
    const paths = {};
    const app = {setPath(k,v){paths[k]=v;},setAppLogsPath(file){paths.logs=file;},setAppUserModelId(id){paths.id=id;}};
    const first = initialize(app,env);
    fs.writeFileSync(path.join(env.AG_METER_STATE_DIR,'fixture.txt'),'saved');
    assert.equal(initialize(app,env),first);
    assert.equal(paths.userData,paths.sessionData);
    assert.equal(paths.id,'Hakimi.Desktop');
    assert.equal(paths.crashDumps,path.join(first,'Crashpad'));
    assert.equal(paths.logs,path.join(first,'logs'));
    assert.ok(fs.statSync(paths.crashDumps).isDirectory());
    assert.ok(fs.statSync(paths.logs).isDirectory());
    assert.equal(fs.readFileSync(path.join(env.AG_METER_STATE_DIR,'fixture.txt'),'utf8'),'saved');
    assert.deepEqual(fs.readdirSync(temp),['HakimiProfile']);
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});

test('Windows refuses a redirected log or crash directory before starting the application',
  {skip:process.platform!=='win32'},t=>{
    for (const name of ['logs','Crashpad','home']) {
      const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'配置 联接 '));
      t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
      const profile=path.join(temp,'HakimiProfile'),other=path.join(temp,'unmanaged');
      fs.mkdirSync(profile);
      fs.mkdirSync(other);
      fs.symlinkSync(other,path.join(profile,name),'junction');
      const touched=()=>assert.fail('Host initialized through a redirected directory');
      assert.throws(()=>initialize({setPath:touched,setAppLogsPath:touched,setAppUserModelId:touched},
        {LOCALAPPDATA:temp,USERPROFILE:temp}),/Linked/);
      assert.deepEqual(fs.readdirSync(other),[]);
    }
  });

test('The Windows desktop and backend inherit only the private home while explicit user tools retain their home',t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'隔离 主目录 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const platform=require('../payload/dist/windows-profile');
  const original=path.join(root,'original');
  fs.mkdirSync(original);
  const env={USERPROFILE:original,HOME:original,LOCALAPPDATA:root,EXTRA:'unchanged'};
  const paths={};
  const app={setPath(key,value){paths[key]=value;},setAppLogsPath(){},setAppUserModelId(){}};
  const profile=initialize(app,env);
  const home=path.join(profile,'home');
  assert.equal(paths.home,home);
  assert.equal(env.HOME,home);
  assert.equal(env.USERPROFILE,home);
  assert.equal(initialize(app,env),profile);
  assert.equal(platform.userHome(env),original);
  assert.equal(platform.historySources().agDesktopDir,path.join(original,'.gemini','antigravity'));
  assert.equal(platform.historySources().agRuntimeDir,path.join(home,'.gemini','antigravity'));
  assert.ok(fs.statSync(path.dirname(platform.historySources().agRuntimeDir)).isDirectory());
  assert.ok(!fs.existsSync(platform.historySources().agRuntimeDir));
  assert.deepEqual(fs.readdirSync(original),[]);
  const restored=platform.userToolEnv(env);
  assert.equal(restored.USERPROFILE,original);
  assert.equal(restored.HOME,original);
  assert.equal(restored.EXTRA,'unchanged');
  assert.equal(env.USERPROFILE,home);
  assert.equal(restored.HOMEPATH,undefined);
  assert.equal(restored.AG_DIR,undefined);
  assert.equal(restored.AG_METER_STATE_DIR,undefined);
  assert.equal(env.AG_DIR,path.join(profile,'antigravity-data'));
  const priorDrive=env.HOMEDRIVE==='D:' ? 'C:' : 'D:';
  const custom={USERPROFILE:original,LOCALAPPDATA:root,HOMEDRIVE:priorDrive,HOMEPATH:'\\原目录',
    AG_DIR:'prior application data',AG_METER_STATE_DIR:'prior meter'};
  initialize(app,custom);
  const tool=platform.userToolEnv(custom);
  assert.equal(tool.AG_DIR,'prior application data');
  assert.equal(tool.AG_METER_STATE_DIR,'prior meter');
  const login={...custom,home:home.toUpperCase(),EXTRA:'shell'};
  const connection={AG_DIR:'connection data',EXTRA:'override',UserProfile:home};
  const ssh=platform.userToolEnv(custom,login,connection);
  assert.equal(ssh.USERPROFILE,original);
  assert.equal(ssh.HOME,undefined);
  assert.equal(ssh.home,undefined);
  assert.equal(ssh.UserProfile,undefined);
  assert.equal(ssh.AG_DIR,'connection data');
  assert.equal(ssh.AG_METER_STATE_DIR,'prior meter');
  assert.equal(ssh.EXTRA,'override');
  assert.equal(custom.USERPROFILE,home);
  assert.equal(login.AG_DIR,path.join(profile,'antigravity-data'));
  const layered=platform.userToolEnv(custom,{...custom,home:home+'\\',AG_DIR:custom.AG_DIR+'/'});
  assert.equal(layered.HOME,undefined);
  assert.equal(layered.AG_DIR,'prior application data');
  assert.equal(layered.HOMEDRIVE,priorDrive);
  assert.equal(layered.HOMEPATH,'\\原目录');
  const drive=env.HOMEDRIVE || 'C:';
  const remote=platform.userToolEnv(custom,login,{HomeDrive:drive,HomePath:'\\工具'});
  assert.equal(remote.HOMEDRIVE,drive);
  assert.equal(remote.HOMEPATH,'\\工具');
  if (process.platform==='win32') {
    const child=require('../payload/dist/meter-shell-runner').buildCleanChildEnv({env:custom});
    assert.equal(child.AG_DIR,tool.AG_DIR);
    assert.equal(child.AG_METER_STATE_DIR,tool.AG_METER_STATE_DIR);
  }
});
