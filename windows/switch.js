'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {main,verify,versionPath,guard} = require('./deploy');
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
function alive(pid) {
  try { process.kill(pid,0); return true; }
  catch (e) { if (e.code==='ESRCH') return false; throw e; }
}
async function switchBuild(root,from,to,pid) {
  if (process.platform !== 'win32' || !Number.isSafeInteger(pid) || pid<1 || from===to) throw Error('Invalid switch');
  guard(root);
  verify(root,to);
  verify(root,from);
  const current = () => JSON.parse(fs.readFileSync(path.join(root,'installation.json'),'utf8')).active;
  const launch = async id => {
    const dir = versionPath(root,id);
    const child = spawn(path.join(dir,'Antigravity.exe'),['--user-data-dir='+path.join(process.env.LOCALAPPDATA,'HakimiProfile')],
      {cwd:dir,detached:true,stdio:'ignore',shell:false});
    await new Promise((resolve,reject) => {child.once('spawn',resolve);child.once('error',reject);});
    child.unref();
    await pause(10000);
    if (child.exitCode !== null || !alive(child.pid)) throw Error('New process exited early');
  };
  const deadline = Date.now()+90000;
  while (alive(pid)) {
    if (Date.now()>deadline) throw Error('Application did not exit');
    await pause(300);
  }
  if (current()!==from) throw Error('Active version changed');
  try {
    main('activate',to);
    await launch(to);
  } catch(error) {
    if (current()===to) main('activate',from);
    if (current()===from) await launch(from);
    throw error;
  }
}
if (require.main === module) {
  const root = path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  const [from,to,pid] = process.argv.slice(2);
  switchBuild(root,from,to,Number(pid)).then(()=>({ok:true}),error=>({ok:false,error:error.message}))
    .then(result => {
      const target = path.join(root,'switch-'+require('node:crypto').randomUUID()+'.json');
      guard(target);
      fs.writeFileSync(target,JSON.stringify(result),{flag:'wx'});
      if (!result.ok) process.exitCode=1;
    });
}
module.exports = {switchBuild};
