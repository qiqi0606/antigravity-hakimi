'use strict';
// Artifact validation is shared between the runner and source qualification.
const {isDeepStrictEqual}=require('node:util');
const {releases}=require('./upgrade-reference');
const {observedAt}=require('./profile-observation');
const phases=['initial','updated','rollback'];
const checkpoints=['before','installed','updated','rollback','removed'];
const hash=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const sha512=value=>typeof value==='string' && /^[A-Za-z0-9+/]{86}==$/.test(value) &&
  Buffer.from(value,'base64').toString('base64')===value;
function upgradeGate(row,commit) {
  if (!row || row.schema!==2 || row.authenticated!==false || row.commit!==commit ||
      typeof commit!=='string' || !/^[a-f0-9]{40}$/.test(commit) ||
      !Array.isArray(row.sources) || row.sources.length!==2 || !Array.isArray(row.windows) ||
      row.windows.length!==phases.length || !observedAt(row.defaults,checkpoints) || row.failure!==null) return false;
  for (const [i,ref] of releases.entries()) {
    const source=row.sources[i];
    if (source?.version!==ref.version || source.build!==ref.build || source.generation!==ref.generation ||
        source.size!==ref.size || source.crc32c!==ref.crc32c || source.googleSigned!==true ||
        source.digestSource!==(ref.sha512?'official-manifest':'measured') || !sha512(source.installerSha512) ||
        (ref.sha512 && ref.sha512!==source.installerSha512) || !hash(source.sourceSha256) ||
        !hash(source.identity) || source.unchanged!==true ||
        !isDeepStrictEqual(source.checkedAt,checkpoints.slice(1))) return false;
  }
  if (['identity','sourceSha256','installerSha512'].some(key=>row.sources[0][key]===row.sources[1][key])) return false;
  for (const [i,phase] of phases.entries()) {
    const window=row.windows[i],source=row.sources[i===1?1:0];
    const equalVersion=source.version===row.sources[1].version;
    if (!isDeepStrictEqual(window?.comparison,{source:'explicit-directory',official:row.sources[1].version,
      managed:source.version,ok:true,clean:'OK',signature:'OK',vendor:'OK',
      sync:equalVersion?'OK':'WARN',match:equalVersion?'OK':null})) return false;
    if (window?.phase!==phase || window.version!==source.version || window.identity!==source.identity ||
        window.shortcut!==true || window.clientResponsive!==true || window.clientExit!==0 ||
        window.fullyClosed!==true) return false;
  }
  const probe=row.profileChecks?.[0]?.sha256;
  if (!hash(probe) || !isDeepStrictEqual(row.profileChecks,
      [...phases,'removed'].map(phase=>({phase,sha256:probe})))) return false;
  const [old,next]=row.sources.map(item=>item.identity);
  const pair=[old,next].sort();
  if (!isDeepStrictEqual(row.installations,[
    {phase:'updated',active:next,previous:old,staged:false,unexpected:0,versions:pair,receipts:pair},
    {phase:'rollback',active:old,previous:next,staged:false,unexpected:0,versions:pair,receipts:pair},
    {phase:'removed',active:null,previous:null,staged:false,unexpected:0,versions:[],receipts:[]},
  ])) return false;
  const swap=row.switch;
  return swap?.staged===true && swap.workerVerified===true && swap.prepared===true &&
    swap.exit===0 && swap.result==='ready' && swap.from===row.sources[0].identity &&
    swap.to===row.sources[1].identity && row.rollbackVerified===true &&
    row.removed===true && row.profileRetained===true;
}
module.exports={upgradeGate};
