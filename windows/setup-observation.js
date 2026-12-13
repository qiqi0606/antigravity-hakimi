'use strict';
// Hosted lifecycle observer. Never log a child stream if the setup protocol is
// broken. Persist only recognized actions, phases and terminal result codes.
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {isDeepStrictEqual}=require('node:util');

const expected=[
  ['online','installed',['manifest','download','signature','extract','pack','promote','complete','activate']],
  ['doctor','healthy',['doctor']],
  ['cached','installed',['manifest','cache','extract','pack','complete','activate']],
  ['rollback','restored',['rollback']],
  ['uninstall','deactivated',['uninstall']],
];
function parse(stream) {
  const lines=stream.replace(/\r?\n$/,'').split(/\r?\n/);
  const last=lines.pop().split('|');
  const phases=[];
  for (const line of lines) {
    const match=/^HKSETUP\|phase\|(manifest|cache|download|signature|extract|pack|promote|complete|activate|doctor|rollback|uninstall)\|(-1|\d{1,3})$/.exec(line);
    if (!match || Number(match[2])>100 || match[1]!=='download' && match[2]!=='-1') {
      throw Error('Unexpected installer progress');
    }
    if (match[1]!=='download' || phases.at(-1)!=='download') phases.push(match[1]);
  }
  if (last[0]!=='HKSETUP') throw Error('Missing installer record');
  if (last[1]==='status' && last.length===5 && !phases.length && /^[a-f0-9]{64}$/.test(last[2]) &&
      last.slice(3).every(v=>/^(?:-|\d{1,5}(?:\.\d{1,5}){1,3}@[a-f0-9]{7})$/.test(v))) {
    return {stamp:last[2],current:last[3],prior:last[4]};
  }
  if (last[1]==='result' && last.length===3 && ['installed','restored','deactivated'].includes(last[2])) {
    return {result:last[2],phases};
  }
  if (last[1]==='result' && last.length===6 && last.slice(3).every(v=>/^\d+$/.test(v))) {
    if (last[2]==='healthy' && Number(last[3])>0 && last[5]==='0') return {result:'healthy',phases};
    if (last[2]==='diagnostic' && Number(last[5])>0) return {result:'diagnostic',phases};
  }
  throw Error('Unexpected installer result');
}
function observed(rows) {
  return Array.isArray(rows) && rows.length===expected.length &&
    expected.every(([action,result,phases],i)=>rows[i]?.action===action && rows[i].result===result &&
      rows[i].exit===0 && rows[i].statusExit===0 && rows[i].protocol===true &&
      isDeepStrictEqual(rows[i].phases,phases));
}
function runAction(rows,action) {
  const expectation=expected[rows.length];
  if (!expectation || expectation[0]!==action) throw Error('Unexpected installer action');
  const entry={action,statusExit:null,exit:null,protocol:false};
  rows.push(entry);
  function invoke(name,stamp='-') {
    const result=spawnSync(process.execPath,[path.join(__dirname,'setup.js'),name,'hold',stamp],{
      encoding:'utf8',shell:false,windowsHide:true,stdio:['ignore','pipe','pipe'],
      maxBuffer:512*1024,timeout:name==='online'?420000:180000,
    });
    entry[name==='status'?'statusExit':'exit']=result.status;
    if (result.error || result.status!==0 || result.signal) {
      const code=/^HKSETUP\|error\|(running|locked|network|seven|incompatible|integrity|source|changed|runtime|tools|cache|disk|shortcut|failed)$/m
        .exec(result.stdout || '')?.[1];
      if (code) entry.reason=code;
      const phases=[...(result.stdout || '').matchAll(/^HKSETUP\|phase\|(manifest|cache|download|signature|extract|pack|promote|complete|activate|doctor|rollback|uninstall)\|(?:-1|\d{1,3})$/gm)];
      if (phases.length) entry.lastPhase=phases.at(-1)[1];
      throw Error('Installer command failed: '+name);
    }
    return parse(result.stdout);
  }
  const status=invoke('status');
  if (!status.stamp || (action==='online' && (status.current!=='-' || status.prior!=='-')) ||
      (action!=='online' && status.current==='-')) throw Error('Unexpected initial installation state');
  const result=invoke(action,status.stamp);
  // A valid negative diagnosis still leaves independent window checks to run.
  const unhealthy=action==='doctor' && result.result==='diagnostic';
  if ((!unhealthy && result.result!==expectation[1]) || !isDeepStrictEqual(result.phases,expectation[2])) {
    throw Error('Missing installer step');
  }
  Object.assign(entry,result,{protocol:true});
}
module.exports={parse,observed,runAction};
