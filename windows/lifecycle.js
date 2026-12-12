'use strict';
// Run exclusively on an empty, disposable hosted runner. No user input or credentials.
const fs = require('node:fs');
const path = require('node:path');
const {spawn,execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const {main,verify,versionPath,guard,digest} = require('./deploy');
const env = process.env;
if (process.platform !== 'win32' || env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
    env.GITHUB_REPOSITORY !== 'qiqi0606/antigravity-hakimi') throw Error('Only on authorized hosted Windows Actions');
const root = path.join(env.LOCALAPPDATA,'HakimiDesktop');
const state = () => JSON.parse(fs.readFileSync(path.join(root,'installation.json'),'utf8'));
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const ps = (command,pid) => execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{
  encoding:'utf8',windowsHide:true,env:{...env,HK_PID:String(pid)}
}).trim();
async function launch(id) {
  const dir = versionPath(root,id);
  const app = path.join(dir,'Antigravity.exe');
  const profile = path.join(env.RUNNER_TEMP,'中文 Windows profile');
  const proc = spawn(app,['--user-data-dir='+profile],{cwd:dir,stdio:'ignore',env:{
    ...env,AG_DIR:path.join(env.RUNNER_TEMP,'isolated-ag'),AG_METER_STATE_DIR:path.join(env.RUNNER_TEMP,'meter-test'),
  }});
  const closed = new Promise((resolve,reject) => {
    proc.once('error',reject);
    proc.once('close',code => resolve(code));
  });
  await new Promise((resolve,reject) => { proc.once('spawn',resolve);proc.once('error',reject); });
  let visible = false;
  try {
    for (let i=0;i<40 && proc.exitCode===null;i++) {
      await wait(1000);
      if (proc.exitCode !== null) break;
      const status = ps('$p=Get-Process -Id $env:HK_PID -ErrorAction Stop; $p.MainWindowHandle -ne 0 -and $p.Responding',proc.pid);
      if (status==='True') { visible=true; break; }
    }
    assert.ok(visible,'No responsive top-level window');
    await wait(5000);
    assert.equal(proc.exitCode,null);
    console.log('Responsive window remained open. No authenticated UI evidence.');
  } finally {
    if (proc.exitCode===null) ps('(Get-Process -Id $env:HK_PID -ErrorAction Stop).CloseMainWindow()',proc.pid);
    const code = await Promise.race([closed,wait(15000).then(()=>null)]);
    if (code!==0) {proc.unref();throw Error('No clean close, exit '+code);}
  }
}
async function run() {
  assert.ok(!fs.existsSync(root),'Requires empty environment');
  execFileSync(process.execPath,[path.join(__dirname,'official.js')],{stdio:'inherit',timeout:420000});
  const ids = fs.readdirSync(root).filter(id=>/^[0-9a-f-]{36}$/.test(id));
  assert.equal(ids.length,1);
  const first = ids[0];
  main('activate',first);
  main('doctor');
  assert.equal(state().active,first);
  const clean = verify(root,first);
  console.log('Staged version',clean.version);
  await launch(first);
  await launch(first);
  // A duplicate build exercises rollback mechanics only, not cross-version compatibility.
  const second = require('node:crypto').randomUUID();
  const duplicate = versionPath(root,second);
  guard(duplicate);
  fs.cpSync(versionPath(root,first),duplicate,{recursive:true,errorOnExist:true,force:false});
  const meta = path.join(duplicate,'hakimi-build.json');
  fs.writeFileSync(meta,JSON.stringify({...clean,id:second}));
  main('activate',second);
  assert.equal(state().active,second);
  main('rollback');
  assert.equal(state().active,first);
  main('uninstall');
  assert.equal(state().active,null);
  assert.equal(digest(path.join(root,first,'resources','app.asar')),clean.hashes['resources\\app.asar']);
  main('remove-version',second);
  main('remove-version',first);
  assert.ok(!fs.existsSync(duplicate));
  assert.ok(!fs.existsSync(versionPath(root,first)));
  console.log('Shortcut and managed version directories removed.');
}
run().catch(error => {console.error(error.message);process.exitCode=1;});
