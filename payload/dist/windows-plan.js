'use strict';
const {compareSemver}=require('./hakimi-builder');

const versionPattern=/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
const revisionPattern=/^[a-f0-9]{40}$/;
const progressStages=new Set(['source_check','source_download','manifest','cache','download','signature','extract','pack','promote','complete']);
function progress(message) {
  if (message?.type!=='progress' || !progressStages.has(message.phase)) return null;
  const size=n=>Number.isSafeInteger(n) && n>=0 && n<=2*1024*1024*1024 ? n : 0;
  const bytes=size(message.bytes),total=size(message.total);
  return {phase:message.phase,bytes,total,percent:total ? Math.min(100,Math.floor(bytes*100/total)) : null};
}
function samePair(build,target) {
  return Boolean(build && build.version===target.version && build.revision===target.revision);
}
function planUpdates(info,official,hakimi,options={},incompatible=null) {
  const localDev=['local_unpushed','local_ahead','diverged'].includes(hakimi?.status);
  const force=options.manual===true && options.forceMainSync===true;
  const newerOfficial=versionPattern.test(official?.version) && compareSemver(official.version,info.version)>0;
  const newRevision=revisionPattern.test(hakimi?.latestSha) && hakimi.latestSha!==info.revision &&
    (force || (hakimi.status==='ahead' && hakimi.updateAvailable===true));
  function target(ag,hk) {
    return {version:ag ? official.version : info.version,revision:hk ? hakimi.latestSha : info.revision,
      officialChanged:ag,sourceChanged:hk,sha512:ag ? official.sha512 : null};
  }
  const primary=(newerOfficial || newRevision) && target(newerOfficial,newRevision);
  const skip=Boolean(primary && !options.manual && incompatible?.antigravityVersion===primary.version &&
    incompatible.testedHakimiCommit===primary.revision);
  const tasks=[];
  if (primary && !skip) tasks.push(primary);
  if (newerOfficial && newRevision) {
    // Fall back independently. Never downgrade the official client.
    tasks.push(target(false,true));
    if (!skip) tasks.push(target(true,false));
  }
  return {tasks,localDev,skip};
}
function stageArgs(info,target,{cached=false,local=false}={}) {
  const args=['--base',info.id,'--target',target.version];
  if (target.officialChanged && target.sha512) args.push('--sha512',target.sha512);
  if (target.sourceChanged) args.push('--revision',target.revision,'--branch',info.branch);
  if (!target.officialChanged) {
    // --target already prefers a matching cache. Reserve --cached for an
    // explicit offline request so an invalid file cannot pin automatic updates.
    if (!cached && local && info.sourceTree && info.sourceSha256) args.push('--prefer-local');
    if (info.installerSha512) args.push('--sha512',info.installerSha512);
  }
  return args;
}
function incompatibleRecord(target) {
  return {
    antigravityVersion:target.version,testedHakimiCommit:target.revision,testedHakimiCommitShort:target.revision.slice(0,7),
    failedStage:'pack',error:'官方应用包结构与此版本的哈基米不兼容',
  };
}
module.exports={versionPattern,revisionPattern,progress,samePair,planUpdates,stageArgs,incompatibleRecord};
