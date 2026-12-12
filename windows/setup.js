'use strict';
// Native setup delegates to the same signed-source and deployment transactions
// as the in-app updater. Nothing in this module changes a service entitlement.
const fs=require('node:fs');
const path=require('node:path');
const state=require('../payload/dist/windows-state');
const {buildIdentity,readBuild}=require('../payload/dist/windows-integrity');
const {main}=require('./deploy');
const {profileIdle}=require('./observe');
const {launchVerified}=require('./switch');
const {acquire}=require('./official');
const {runWindowsDoctor}=require('./doctor');
const {verifyManifest}=require('./toolset');

const sources=['online','local','cached','folder'];
const phases=['manifest','cache','download','signature','extract','pack','promote','complete',
  'activate','launch','rollback','uninstall','recover','doctor'];
function supportedNode(version) {
  const hit=/^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return !!hit && (+hit[1]>22 || +hit[1]===22 && +hit[2]>=4);
}
function readableVersion(info) {
  if (!info) return '-';
  if (typeof info.version!=='string' || !/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(info.version) ||
      typeof info.revision!=='string' || !/^[a-f0-9]{40}$/.test(info.revision)) return '?';
  return info.version+'@'+info.revision.slice(0,7);
}
function selection(record,read) {
  const known=id=>{
    if (!id) return null;
    try {return read(id);} catch {return {damaged:true};}
  };
  const active=known(record.active),previous=known(record.previous);
  return {
    record,active,previous,
    stamp:buildIdentity({record,active,previous}),
    current:readableVersion(active),prior:readableVersion(previous),
  };
}
function backend(root) {
  const read=id=>readBuild(root,id);
  return {
    snapshot() {
      state.guard(root);
      const record=fs.existsSync(root) ? state.readState(root) : {marker:state.marker,active:null,previous:null};
      return selection(record,read);
    },
    read,doctor:runWindowsDoctor,
    main:(action,input,options)=>{
      if (action==='recover') {
        state.guard(root);
        if (!fs.existsSync(root)) return {recovered:false};
        if (!profileIdle(root)) throw Error('请先正常退出当前客户端');
      }
      return main(action,input,{...options,quiet:true});
    },
    acquire:options=>acquire({...options,quiet:true}),
    idle:()=>profileIdle(root),
    launch:(record,identity)=>launchVerified(root,record.active,identity,{expectedRecord:record}),
  };
}
function sourceFolder(value) {
  // Drive-relative and rooted-but-drive-less input depends on the current
  // directory. The offline source must identify a complete drive or UNC path.
  return typeof value==='string' && !/[\0\r\n]/.test(value) &&
    /^(?:[A-Za-z]:[\\/]|\\\\(?![.?]\\)[^\\/]+\\[^\\/]+(?:\\|$))/.test(value);
}
function stageOptions(action,record,onProgress) {
  return {local:action==='local',cached:action==='cached',expectedRecord:record,onProgress};
}

async function perform(action,{source,open=false,stamp,notify=()=>{}}={},deps) {
  if (action==='doctor') {
    notify('doctor');
    const {ok,counts}=deps.doctor();
    return {result:ok ? 'healthy':'diagnostic',counts};
  }
  if (action==='recover') {
    notify('recover');
    const result=deps.main('recover');
    if (result.removals?.retained || result.cleanup?.retained) return {result:'retained'};
    return {result:result.recovered ? 'recovered':'unchanged'};
  }
  const before=deps.snapshot();
  if (action==='status') return {result:'status',stamp:before.stamp,current:before.current,prior:before.prior};
  if (![...sources,'launch','rollback','uninstall'].includes(action)) throw Error('Invalid setup action');
  if (stamp!==before.stamp) throw Error('Installation selection changed');
  if (action==='folder' && !sourceFolder(source)) throw Error('Invalid offline source');
  const old=before.record;
  if (!deps.idle()) throw Error('请先正常退出当前客户端');
  if (action==='uninstall') {
    if (!old.active) throw Error('No active installation');
    notify('uninstall');
    deps.main('uninstall',undefined,{expectedRecord:old});
    return {result:'deactivated'};
  }
  if (action==='rollback') {
    if (!old.previous || before.prior==='?') throw Error('No verified previous version');
    notify('rollback');
    deps.main('rollback',undefined,{expectedRecord:old,expectedIdentity:buildIdentity(before.previous)});
    return {result:'restored'};
  }
  if (action==='launch') {
    if (!old.active || before.current==='?') throw Error('No verified active version');
    notify('launch');
    await deps.launch(old,buildIdentity(before.active));
    return {result:'opened'};
  }
  const options=stageOptions(action,old,notify);
  let staged;
  if (action==='folder') {
    notify('pack');
    staged=deps.main('stage',source,options);
  } else staged=await deps.acquire(options);
  const identity=buildIdentity(deps.read(staged.id));
  notify('activate');
  const current=deps.main('activate',staged.id,{
    expectedRecord:old,expectedStage:staged.id,expectedIdentity:identity,
  });
  if (!open) return {result:'installed'};
  notify('launch');
  try {
    await deps.launch(current,identity);
    return {result:'installed_open'};
  } catch (error) {
    // A timeout does not establish process exit. The version switch has
    // committed, so preserve the running profile and show a separate outcome.
    const reason=failure(error);
    if (reason==='changed') return {result:'installed_changed'};
    if (reason==='exited') return {result:'installed_exited'};
    return {result:'installed_unconfirmed'};
  }
}

// Only fixed result codes, public versions, checksums and counters cross the
// UI boundary. Never include exception text, paths, account data or raw logs.
function failure(error) {
  const message=String(error.message);
  if (error.code==='INCOMPATIBLE_ASAR') return 'incompatible';
  if (error.code==='ENOSPC') return 'disk';
  if (['EPERM','EACCES','EBUSY','ENOTEMPTY'].includes(error.code)) return 'locked';
  if (/正常退出当前|in use|正在切换|writer|busy/i.test(message)) return 'running';
  if (/selection changed|version changed|stage.*changed/i.test(message)) return 'changed';
  if (/recover|interrupted|中断|Unfinished/i.test(message)) return 'recover';
  if (/7-Zip/i.test(message)) return 'seven';
  if (/缓存安装包|download cache/i.test(message)) return 'cache';
  if (/没有匹配的官方|offline source|source and installation|source tree/i.test(message)) return 'source';
  if (/shortcut|desktop directory/i.test(message)) return 'shortcut';
  if (message==='early_exit') return 'exited';
  if (message==='no_window') return 'launch';
  if (/signature|sha512|digest|摘要|verification|verified|identity|modified|file changed/i.test(message)) return 'integrity';
  if (['ENOTFOUND','ECONNRESET','ETIMEDOUT','EAI_AGAIN'].includes(error.code) ||
      /download|request|HTTP|timed? ?out|网络|下载/i.test(message)) return 'network';
  return 'failed';
}
function progressMessage(phase,bytes,total) {
  if (!phases.includes(phase)) return null;
  const percent=phase==='download' && Number.isSafeInteger(bytes) && bytes>=0 &&
    Number.isSafeInteger(total) && total>0 && bytes<=total ? Math.floor(100*bytes/total) : -1;
  return ['phase',phase,percent];
}
async function run(args) {
  const send=(...values)=>process.stdout.write('HKSETUP|'+values.join('|')+'\n');
  const [action,mode,stamp]=args;
  const source=process.env.HK_SETUP_SOURCE;
  delete process.env.HK_SETUP_SOURCE;
  if (process.platform!=='win32' || process.arch!=='x64' || !supportedNode(process.versions.node)) {
    send('error','runtime');
    process.exitCode=1;
    return;
  }
  try {
    verifyManifest(path.resolve(__dirname,'..'));
  } catch {
    send('error','tools');
    process.exitCode=1;
    return;
  }
  try {
    const notify=(...args)=>{
      const message=progressMessage(...args);
      if (message) send(...message);
    };
    const root=path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
    state.guard(root);
    const result=await perform(action,{source,open:mode==='open',stamp,notify},backend(root));
    if (result.result==='status') send('status',result.stamp,result.current,result.prior);
    else if (result.counts) send('result',result.result,result.counts.ok,result.counts.warn,result.counts.fail);
    else send('result',result.result);
  } catch (error) {
    send('error',failure(error));
    process.exitCode=1;
  }
}
if (require.main===module) run(process.argv.slice(2));
module.exports={perform,backend,selection,readableVersion,supportedNode,sourceFolder,progressMessage,failure};
