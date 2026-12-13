'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const feed = require('../payload/dist/windows-feed');
const {desktopVersions} = require('../payload/dist/windows-products');
const {uuid,regular} = require('../payload/dist/windows-state');
const {guard,checkSignature,main} = require('./deploy');
const {readCache,verifyInstaller,promote} = require('./cache');

function progress(phase,bytes=0,total=0) {
  if (process.connected) process.send({type:'progress',phase,bytes,total},()=>{});
  else if (phase!=='download' || !bytes) console.error('Windows stage · '+phase);
}
function parseOptions(args) {
  const options={};
  for (let i=0;i<args.length;i++) {
    const key=args[i];
    if (key==='--cached') options.cached=true;
    else if (key==='--local') options.local=true;
    else if (key==='--prefer-local') options.preferLocal=true;
    else if (key==='--revision' && args[i+1]) options.revision=args[++i];
    else if (key==='--branch' && args[i+1]) options.branch=args[++i];
    else if (key==='--base' && uuid.test(args[i+1])) options.expectedActive=args[++i];
    else if (key==='--target' && /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(args[i+1])) options.target=args[++i];
    else if (key==='--sha512' && /^[A-Za-z0-9+/]{86}==$/.test(args[i+1])) options.sha512=args[++i];
    else throw Error('Invalid staging parameters');
  }
  if ((options.local && (options.cached || options.sha512)) || (options.sha512 && !options.target) ||
      (options.cached && options.revision) || (options.preferLocal &&
      (options.local || options.cached || !options.expectedActive || !options.revision || !options.target))) {
    throw Error('Conflicting sources');
  }
  if (options.revision || options.branch) require('./toolset').identify(options.revision,options.branch);
  return options;
}
function temporary(root,prefix) {
  guard(root);
  const dir=fs.mkdtempSync(path.join(root,prefix));
  guard(dir);
  return {
    dir,remove() {
      guard(dir);
      if (path.relative(path.resolve(root),path.dirname(dir)) || !path.basename(dir).startsWith(prefix) ||
          path.relative(dir,fs.realpathSync(dir))) throw Error('Unexpected staging directory');
      fs.rmSync(dir,{recursive:true,force:true,maxRetries:2});
    },
  };
}
function extractInstaller(seven,installer,temp,asset) {
  const extract = (file,dest,extra=[]) => execFileSync(seven,['x','-y','-o'+dest,file,...extra],
    {windowsHide:true,stdio:'ignore',timeout:180000});
  // The installer is only read as an archive. Do not launch setup.
  extract(installer,temp,['-r','app-64.7z']);
  const nested = fs.readdirSync(temp,{recursive:true}).filter(p=>path.basename(p)==='app-64.7z');
  if (nested.length!==1) throw Error('Expected exactly one app-64.7z');
  const inner=path.join(temp,nested[0]);
  if (!regular(inner)) throw Error('Missing app-64.7z');
  const source=path.join(temp,'extracted');
  if (fs.existsSync(source)) throw Error('Unexpected extracted folder');
  extract(inner,source);
  const archive = path.join(source,'resources','app.asar');
  if (!regular(archive)) throw Error('Incomplete application archive');
  const {builtinAsar} = require('../payload/dist/asar-engine');
  const pkg = JSON.parse(builtinAsar.extractFile(archive,'package.json').toString('utf8'));
  if (pkg.version!==asset.version) throw Error('Version mismatch');
  return source;
}
async function chooseSource(options,cache,latest=feed.latest) {
  const exact = cache && (!options.target || cache.asset.version===options.target) &&
    (!options.sha512 || cache.asset.sha512===options.sha512);
  if (options.cached || (options.target && exact)) {
    if (!exact) throw Error('没有匹配的缓存安装包');
    return {...cache,kind:'cache'};
  }
  const asset=await latest(undefined,{requireDownload:true});
  if (options.target && asset.version!==options.target || options.sha512 && asset.sha512!==options.sha512) {
    throw Error('官方版本或摘要已变化，请重新检查更新');
  }
  if (cache && cache.asset.version===asset.version && cache.asset.sha512===asset.sha512) {
    return {file:cache.file,asset,kind:'cache'};
  }
  return {asset,kind:'download'};
}

async function chooseVerifiedSource(options,cache,{latest=feed.latest,signature=checkSignature,onPhase=progress}={}) {
  const choice=await chooseSource(options,cache,latest);
  if (choice.kind!=='cache') return choice;
  onPhase('cache');
  try {
    verifyInstaller(choice.file,choice.asset,signature);
    return choice;
  } catch (error) {
    if (options.cached) throw error;
    // Pin the requested version and any trusted pre-existing digest. A
    // changed cache must never pick an alternative version or authorize bytes.
    onPhase('manifest');
    const sha512=options.sha512 || (!options.target ? choice.asset.sha512 : undefined);
    return chooseSource({...options,target:choice.asset.version,sha512},null,latest);
  }
}

async function acquire(options={}) {
  if (options.cached && options.revision) throw Error('Conflicting sources');
  if (process.platform!=='win32' || process.arch!=='x64') throw Error('Windows x64 required');
  if (!options.revision) return prepareInstaller(options);
  require('./toolset').identify(options.revision,options.branch);
  const workspace=temporary(os.tmpdir(),'hakimi-update-');
  try {
    const toolRoot=path.join(workspace.dir,'verified');
    await require('./source').fetchVerifiedSource(toolRoot,options.revision,options.branch,progress);
    return await prepareInstaller({...options,toolRoot});
  } finally { workspace.remove(); }
}
async function prepareInstaller(options) {
  const notify = options.onProgress || progress;
  const stage = (source,sha512=null)=>{
    notify('pack');
    return main('stage',source,{...options,sha512});
  };
  if (options.local || options.preferLocal) {
    const official=desktopVersions();
    if (official.officialApp && (!options.target || options.target===official.officialVersion)) {
      try { return stage(official.officialApp); }
      catch (error) {
        if (!options.preferLocal || error.code!=='SOURCE_CHANGED') throw error;
        console.error('Local source differs from the original receipt. Checking the signed installer.');
      }
    } else if (options.local) throw Error('没有匹配的官方客户端');
  }
  const seven=path.join(process.env.ProgramFiles,'7-Zip','7z.exe');
  if (!fs.existsSync(seven)) throw Error('需要已安装的 64 位 7-Zip');
  const cache=path.join(process.env.LOCALAPPDATA,'HakimiDownloads');
  guard(cache);
  fs.mkdirSync(cache,{recursive:true});
  notify('manifest');
  let existing=null,preserveRecord=false;
  try { existing=readCache(cache); }
  catch (error) {
    if (options.cached) throw error;
    preserveRecord=true;
    console.error('Unrecognized cache record preserved. Checking official source.');
  }
  const choice=await chooseVerifiedSource(options,existing,{onPhase:notify});
  const {asset}=choice;
  const temp = temporary(os.tmpdir(),'hakimi-source-');
  let incoming=null;
  try {
    let installer=choice.file;
    if (choice.kind==='download') {
      incoming=temporary(cache,'incoming-');
      installer=path.join(incoming.dir,'setup.exe');
      notify('download',0,asset.size);
      let last=0;
      await feed.download(asset,installer,(bytes,total)=>{
        if (Date.now()-last>500 || bytes===asset.size) {
          notify('download',bytes,asset.size || total);
          last=Date.now();
        }
      });
      notify('signature');
      verifyInstaller(installer,asset,checkSignature);
    }
    notify('extract');
    const source=extractInstaller(seven,installer,temp.dir,asset);
    const result=stage(source,asset.sha512);
    if (incoming && !preserveRecord) {
      notify('promote');
      const stored=promote(cache,installer,asset,checkSignature);
      if (stored.previousRetained) console.error('Changed or locked previous cache retained');
    }
    notify('complete');
    return result;
  } finally {
    try {temp.remove();} finally {incoming?.remove();}
  }
}
function verifyStage(root,base,id,identity,verify=require('./deploy').verifyForActivation) {
  const state=require('../payload/dist/windows-state');
  if (![base,id].every(v=>typeof v==='string' && uuid.test(v)) ||
      id===base || typeof identity!=='string' || !/^[a-f0-9]{64}$/.test(identity)) throw Error('Invalid candidate');
  const matches=info=>{
    const staged=state.readJson(path.join(root,'staged.json'));
    const installed=state.readState(root);
    return installed.active===base && staged.base===base && staged.id===id &&
      (!info || state.currentStage(installed,staged,info));
  };
  if (!matches()) throw Error('Stage changed before verification');
  const info=verify(root,id,identity);
  if (require('../payload/dist/windows-integrity').buildIdentity(info)!==identity || !matches(info)) {
    throw Error('Stage changed during verification');
  }
  return {type:'verified',base,id,identity};
}
async function run(args) {
  if (args[0]==='--retire-superseded') {
    if (args.length!==2 || !process.connected || !uuid.test(args[1])) throw Error('Invalid retirement request');
    return main('reclaim',args[1]);
  }
  if (args[0]!=='--verify-stage') return acquire(parseOptions(args));
  if (args.length!==4 || !process.connected || process.platform!=='win32' || process.arch!=='x64') {
    throw Error('Invalid verification request');
  }
  const root=path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  guard(root);
  const reply=verifyStage(root,...args.slice(1));
  await new Promise((resolve,reject)=>process.send(reply,error=>error ? reject(error) : resolve()));
}
if (require.main===module) {
  Promise.resolve().then(()=>run(process.argv.slice(2))).catch(error=>{
    if (process.connected) process.send({type:'stage-error',incompatible:error.code==='INCOMPATIBLE_ASAR'},()=>{});
    console.error(error.message);
    process.exitCode=1;
  });
}
module.exports={acquire,chooseSource,chooseVerifiedSource,parseOptions,temporary,progress,verifyStage,extractInstaller};
