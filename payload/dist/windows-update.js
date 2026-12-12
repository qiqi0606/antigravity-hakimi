'use strict';
const path = require('path');
const records = require('./windows-state');
const {verifyWorker,readBuild,buildIdentity} = require('./windows-integrity');
const {spawn} = require('child_process');
const read = records.readJson;
const builder = require('./hakimi-builder');
const feed = require('./windows-feed');
const plan = require('./windows-plan');
const {assertNotOfficialAntigravityApp} = require('./asar-engine');


function current() {
  const dir = path.dirname(process.execPath);
  const root = path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  if (path.relative(root,path.dirname(dir))) throw Error('非托管版本');
  assertNotOfficialAntigravityApp(dir,'update');
  const state = records.readState(root);
  const info = readBuild(root,path.basename(dir));
  if (info.marker!==state.marker || state.active!==path.basename(dir) || info.id!==state.active) throw Error('当前版本不匹配');
  const seal = require('./hakimi-win-tools.json');
  if (seal.revision!==info.revision || seal.branch!==info.branch || !plan.versionPattern.test(info.version) ||
      !plan.revisionPattern.test(info.revision)) throw Error('更新清单与运行版本不符');
  return {dir,root,info,state};
}
function pending({root,info}) {
  try {
    const record = read(path.join(root,'staged.json'));
    if (record.base!==info.id || record.id===info.id || !records.uuid.test(record.id)) return null;
    const target = readBuild(root,record.id);
    if (target.id!==record.id || target.marker!==info.marker || builder.compareSemver(target.version,info.version)<0) return null;
    if (!plan.versionPattern.test(target.version) || plan.samePair(info,target) ||
        (info.revision && (!plan.revisionPattern.test(target.revision) || target.branch!==info.branch))) return null;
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
function readHistory(ctx) {
  try {
    const data=read(path.join(ctx.root,'hakimi-upgrade.json'));
    if (data.marker!==records.marker || data.active!==ctx.info.id) return {};
    const inc=data.incompatible;
    return {
      lastCheckedAt:Number.isFinite(Date.parse(data.lastCheckedAt)) ? new Date(data.lastCheckedAt).toISOString() : null,
      incompatible:plan.versionPattern.test(inc?.antigravityVersion) && plan.revisionPattern.test(inc?.testedHakimiCommit)
        ? plan.incompatibleRecord({version:inc.antigravityVersion,revision:inc.testedHakimiCommit}) : null,
    };
  } catch {return {};}
}
function writeHistory(ctx,live) {
  if (records.readState(ctx.root).active!==ctx.info.id) return;
  const dest=path.join(ctx.root,'hakimi-upgrade.json');
  if (records.regular(dest) && read(dest).marker!==records.marker) throw Error('Unexpected update record');
  records.atomic(dest,{marker:records.marker,active:ctx.info.id,lastCheckedAt:live.lastCheckedAt,incompatible:live.incompatible||null});
}
function cleanBase(ctx) {
  try {
    const dir=path.join(path.dirname(ctx.root),'HakimiDownloads');
    const data=read(path.join(dir,'clean-base.json'));
    if (data.kind!=='official-cache' || data.marker!==records.marker || !records.uuid.test(data.id) ||
        !plan.versionPattern.test(data.version)) return null;
    const file=path.join(dir,'base-'+data.id+'.exe');
    return records.regular(file)?{version:data.version}:null;
  } catch {return null;}
}
async function stageWorker(ctx,target,onProgress) {
  const cached=cleanBase(ctx)?.version===target.version;
  const local=!cached && !target.officialChanged &&
    require('./windows-products').desktopVersions().officialVersion===target.version;
  const args=plan.stageArgs(ctx.info,target,{cached,local});
  const outcome=await new Promise((resolve,reject)=>{
    const child=worker(ctx,'official.js',args,false);
    let incompatible=false,phase='worker';
    child.on('message',message=>{
      const progress=plan.progress(message);
      if (progress) {
        phase=progress.phase;
        onProgress(progress);
      }
      if (message?.type==='stage-error' && message.incompatible===true) incompatible=true;
    });
    child.once('error',reject);
    child.once('close',code=>resolve({code,phase,incompatible}));
  });
  return {...outcome,staged:plan.samePair(pending(ctx),target)};
}
function create({getContext=current,latest=feed.latest,checkSource=builder.checkHakimiMainUpdate,stage=stageWorker}={}) {
  let live={},installing=false,checking=null;
  function status() {
    try {
      const ctx=getContext();
      const {info}=ctx;
      const next=pending(ctx);
      const staged=next && {
        targetAntigravityVersion:next.version,targetHakimiCommit:next.revision,
        targetHakimiCommitShort:next.revision?.slice(0,7),antigravityChanged:info.version!==next.version,
        hakimiChanged:info.revision!==next.revision,builtAt:next.created,usingCustomIcon:Boolean(ctx.state?.icon),
      };
      const lastUpgradeResult=switchResult(ctx);
      const saved=readHistory(ctx);
      const phase=live.busy ? live.status : staged ? 'ready' : live.status || (saved.incompatible?'incompatible':'idle');
      return {ok:true,supported:true,windows:true,...saved,...live,lastUpgradeResult,status:phase,ready:phase==='ready',
        coldInstalling:installing,cleanBaseCache:cleanBase(ctx),
        installed:{antigravityVersion:info.version,hakimiCommit:info.revision,hakimiCommitShort:info.revision?.slice(0,7)},staged};
    } catch(error) { return {ok:false,supported:false,status:'unsupported',error:error.message}; }
  }
  async function performCheck(notify,options) {
    let ctx;
    const errors=[];
    live={busy:true,status:'checking',progress:null};
    notify();
    try {
      ctx=getContext();
      const previous=readHistory(ctx);
      const [ag,hk]=await Promise.allSettled([
        latest(),checkSource({githubOwner:'qiqi0606',githubRepo:'antigravity-hakimi',
          githubBranch:ctx.info.branch,installedCommit:ctx.info.revision}),
      ]);
      const official=ag.status==='fulfilled'?ag.value:null;
      const hakimi=hk.status==='fulfilled'?hk.value:null;
      if (!official) errors.push('官方版本检查失败');
      else live.latestOfficial={version:official.version};
      if (!hakimi) errors.push('哈基米版本检查失败');
      else live.latestHakimi={status:hakimi.status,sha:hakimi.latestSha,short:hakimi.latestShort,
        commitDate:hakimi.commitDate,aheadBy:hakimi.aheadBy??null,updateAvailable:hakimi.updateAvailable};
      const desired=plan.planUpdates(ctx.info,official,hakimi,options,previous.incompatible);
      live.incompatible=desired.skip||!official ? previous.incompatible||null : null;
      let sourceUnavailable=false;
      for (const target of desired.tasks) {
        if (sourceUnavailable && target.sourceChanged) continue;
        if (plan.samePair(pending(ctx),target)) break;
        live.status='staging';
        live.progress=null;
        notify();
        const result=await stage(ctx,target,progress=>{live.progress=progress;notify();});
        if (result.staged && plan.samePair(pending(ctx),target)) {
          if (result.code!==0) errors.push('已暂存，缓存保存或临时目录清理失败');
          break;
        }
        if (result.incompatible) {
          if (!live.incompatible || target.officialChanged) live.incompatible=plan.incompatibleRecord(target);
        } else if (['source_check','source_download'].includes(result.phase)) {
          sourceUnavailable=true;
          errors.push('Windows 分支校验未完成，请核对网络、提交及 CI 状态');
        } else {
          errors.push('新版未能暂存，请检查官方来源、签名、7-Zip 和磁盘空间');
        }
      }
      live.lastError=[...new Set(errors)].join('。');
      live.status=live.incompatible?'incompatible':errors.length?'error':desired.localDev?'local_dev':'idle';
    } catch {
      live.status='error';
      live.lastError='无法检查或准备 Windows 更新，请运行只读诊断';
    } finally {
      live.busy=false;
      live.progress=null;
      live.lastCheckedAt=new Date().toISOString();
      if (ctx) {
        try {writeHistory(ctx,live);}
        catch {
          live.lastError='更新检查记录未能保存';
          live.status='error';
        }
      }
      notify();
    }
    return status();
  }
  async function install(notify) {
    if (installing || live.busy) return {ok:false,error:'正在更新'};
    try {
      const ctx = getContext();
      const dest = pending(ctx);
      if (!dest) throw Error('暂无可用更新');
      installing=true;
      notify();
      const proc = worker(ctx,'switch.js',[ctx.info.id,dest.id,String(process.pid),buildIdentity(ctx.info),buildIdentity(dest)],true);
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
  function check(notify=()=>{},options={}) {
    if (installing) return Promise.resolve(status());
    if (!checking) checking=performCheck(notify,options).finally(()=>{checking=null;});
    return checking;
  }
  return {status,check,install};
}
module.exports = {create,pending,prepared,switchResult,stageWorker,readHistory};
