'use strict';
const path = require('path');
const records = require('./windows-state');
const {verifyWorker} = require('./windows-integrity');
const {spawn} = require('child_process');
const read = records.readJson;
const builder = require('./hakimi-builder');
const feed = require('./windows-feed');
const {assertNotOfficialAntigravityApp} = require('./asar-engine');


function current() {
  const dir = path.dirname(process.execPath);
  const root = path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  if (path.relative(root,path.dirname(dir))) throw Error('非托管版本');
  assertNotOfficialAntigravityApp(dir,'update');
  const state = records.readState(root);
  const info = read(path.join(dir,'hakimi-build.json'));
  if (info.marker!==state.marker || state.active!==path.basename(dir) || info.id!==state.active) throw Error('当前版本不匹配');
  return {dir,root,info};
}
function pending({root,info}) {
  try {
    const record = read(path.join(root,'staged.json'));
    if (record.base!==info.id || record.id===info.id || !records.uuid.test(record.id)) return null;
    const target = read(path.join(root,record.id,'hakimi-build.json'));
    if (target.id!==record.id || target.marker!==info.marker || builder.compareSemver(target.version,info.version)<0) return null;
    return target;
  } catch { return null; }
}
function worker(ctx,script,args,detached) {
  const {dir,info} = ctx;
  const seal = require('./hakimi-win-tools.json');
  const {node,file} = verifyWorker(dir,info,seal,script);
  const env = {...process.env};
  for (const k of Object.keys(env)) {
    if (/^(?:NODE_OPTIONS|NODE_PATH|ELECTRON_RUN_AS_NODE|ELECTRON_NO_ASAR)$/i.test(k)) delete env[k];
  }
  return spawn(node,[file,...args],{cwd:dir,env,windowsHide:true,shell:false,detached,
    stdio:['ignore','ignore','ignore','ipc']});
}
function switchResult({root,info}) {
  try {
    const result = read(path.join(root,'switch-result.json'));
    if (result.marker!==records.marker || ![result.from,result.to].includes(info.id) ||
        !records.uuid.test(result.from) || !records.uuid.test(result.to) ||
        ![true,false,null].includes(result.ok) ||
        !['switching','ready','preflight','handshake','exit_timeout','activate','launch','early_exit','no_window'].includes(result.reason)) return null;
    const recovery = ['unchanged','state_changed','close_first','restored','manual'].includes(result.recovery)
      ? result.recovery : null;
    return {ok:result.ok,reason:result.reason,recovery};
  } catch { return null; }
}

function prepared(child,timeout=120000) {
  return new Promise((resolve,reject)=>{
    let finished = false;
    const timer = setTimeout(fail,timeout);
    function finish(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      child.off('message',onMessage);
      child.off('error',fail);
      child.off('exit',fail);
      if (error) {
        if (child.connected) child.disconnect();
        reject(error);
      } else resolve();
    }
    function fail() { finish(Error('更新助手未能验证已安装版本和暂存版本，当前应用保持运行')); }
    function onMessage(message) {
      if (message?.type!=='prepared' || !child.connected) return fail();
      child.off('message',onMessage);
      try { child.send({type:'continue'},error=>error ? fail() : finish()); }
      catch { fail(); }
    }
    child.once('message',onMessage);
    child.once('error',fail);
    child.once('exit',fail);
  });
}
function create() {
  let live = {}, installing = false;
  function status() {
    try {
      const ctx = current();
      const {info} = ctx;
      const next = pending(ctx);
      const staged = next && {
        targetAntigravityVersion:next.version,targetHakimiCommit:next.revision,
        targetHakimiCommitShort:next.revision?.slice(0,7),antigravityChanged:info.version!==next.version,
        hakimiChanged:info.revision!==next.revision,builtAt:next.created,
      };
      const lastUpgradeResult = switchResult(ctx);
      const phase = live.busy ? live.status : staged ? 'ready' : live.status || 'idle';
      return {ok:true,supported:true,windows:true,...live,lastUpgradeResult,status:phase,ready:phase==='ready',coldInstalling:installing,
        installed:{antigravityVersion:info.version,hakimiCommit:info.revision,hakimiCommitShort:info.revision?.slice(0,7)},staged};
    } catch(error) { return {ok:false,supported:false,status:'unsupported',error:error.message}; }
  }
  async function check(notify) {
    live = {busy:true,status:'checking'};
    notify();
    try {
      const ctx = current();
      const [official,hakimi] = await Promise.allSettled([
        feed.latest(),builder.checkHakimiMainUpdate({githubOwner:'qiqi0606',githubBranch:'windows-parity',installedCommit:ctx.info.revision}),
      ]);
      const errors = [];
      if (hakimi.status==='fulfilled') live.latestHakimi = hakimi.value;
      else errors.push('哈基米版本检查失败');
      if (official.status==='fulfilled') {
        const asset = official.value;
        live.latestOfficial = {version:asset.version};
        if (builder.compareSemver(asset.version,ctx.info.version)>0 && !pending(ctx)) {
          live.status='staging';
          notify();
          const exit = await new Promise((resolve,reject) => {
            const child = worker(ctx,'official.js',[],false);
            child.once('error',reject);
            child.once('close',resolve);
          });
          if (exit!==0 || !pending(ctx)) {
            live.incompatible = {antigravityVersion:asset.version,failedStage:'Windows stage',error:'构建未完成，请检查签名、7-Zip、磁盘空间和版本兼容性'};
          }
        }
      } else errors.push('官方版本检查失败');
      if (live.latestHakimi?.updateAvailable && !pending(ctx)) errors.push('检测到 Windows 分支更新，请使用已通过 CI 的构建工具准备新版');
      live.lastError = errors.join('。');
      live.status = live.incompatible ? 'incompatible' : errors.length ? 'error' : 'idle';
    } catch(error) { live.status='error'; live.lastError=error.message; }
    finally { live.busy=false;live.lastCheckedAt=new Date().toISOString();notify(); }
    return status();
  }
  async function install(notify) {
    if (installing || live.busy) return {ok:false,error:'正在更新'};
    try {
      const ctx = current();
      const dest = pending(ctx);
      if (!dest) throw Error('暂无可用更新');
      installing=true;
      notify();
      const proc = worker(ctx,'switch.js',[ctx.info.id,dest.id,String(process.pid)],true);
      await prepared(proc);
      proc.once('error',()=>{installing=false;notify();});
      proc.once('exit',code=>{
        installing=false;
        if (code!==0) live.lastError='更新未完成，请查看更新记录';
        notify();
      });
      proc.unref();
      require('electron').app.quit();
      return {ok:true,supported:true,coldInstalling:true};
    } catch(error) {
      installing=false;
      live.lastError=error.message;
      notify();
      return {ok:false,error:error.message};
    }
  }
  return {status,check,install};
}
module.exports = {create,pending,prepared,switchResult};
