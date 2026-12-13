'use strict';
// Synthetic Edge captures only. No account data or desktop screenshots.
const path=require('node:path');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const scales=[1,1.5,2];
const captures=scales.flatMap(scale=>['dashboard','menu'].map(scene=>({
  scene,scale,base:'fixture-'+(scene==='menu'?'menu-':'')+scale,
}))).concat(scales.map(scale=>({scene:'session',scale,base:'fixture-session-'+scale})));
const sessionChecks=['renderer','home','cold','low','idleBadges','network','recovery','polling','receipts','history',
  'unique','detail','completed'];
// Context percent, output tok/s, cache per mille, weekly and five-hour
// consumption percentages, cumulative thousands of tokens. A failed response
// contributes no generation metrics and cannot advance the usage counters.
const sessionReadings=[
  [20,50,0,38,28,20],
  [40,100,116,46,88,60],
  [null,null,null,46,88,60],
  [60,150,750,53,90,120],
];
const checks=[
  'renderer','forkLabels','forkHit','forkEvents','forkCode','forkScene','placement','week','hour',
  'defaultShare','remaining','used','collapse','singleRing','restoreSingle','expandHours','doubleRing',
  'restoreDouble','english','traditional','chinese','refresh',
  'keyOpen','keyBounds','keyEmpty','keyPrompt','keyIme','keyBind','keyConflict','keyCancel','keyClear','keyClose',
  'cycleDefaults','cycleEnable','cycleAlert','cycleEntry','cyclePanel','cycleCopy','cycleDrawer','cycleFields',
  'cycleWeights','cycleSave','cycleManual','cycleAuto','cycleSingle','cycleArm','cycleReset','cycleDisable',
  'compactEntry','menuEntry','menuHistory','ringOnly','widthRestore','directEntry','closeHistory',
  'light','dark','panel','history','periodGroups','daily','weekly','monthly','yearly','cum','topbar','card','unique','completed',
];
function imageRecord(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length<45 || bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' ||
      bytes.readUInt32BE(8)!==13 || bytes.toString('ascii',12,16)!=='IHDR' ||
      bytes.subarray(-12).toString('hex')!=='0000000049454e44ae426082') return null;
  return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),bytes:bytes.length,
    sha256:createHash('sha256').update(bytes).digest('hex')};
}
function validCapture(item,{scene,scale}) {
  const result=item?.result,image=item?.screenshot;
  const required=scene==='session'?sessionChecks:checks;
  if (scene==='session' && !isDeepStrictEqual(result?.timeline,sessionReadings)) return false;
  return item?.synthetic===true && item.code===0 && item.scene===scene && item.requestedScale===scale &&
    result?.scene===scene && result.scale===scale && result.before===38 && result.after===53 &&
    result.failure===null && required.every(k=>result.checks?.[k]===true) &&
    Object.values(result.checks).every(v=>v===true) &&
    Number.isSafeInteger(image?.width) && image.width>=640 && Number.isSafeInteger(image.height) && image.height>=360 &&
    Number.isSafeInteger(image.bytes) && image.bytes>45 && typeof image.sha256==='string' &&
    /^[a-f0-9]{64}$/.test(image.sha256);
}
function readLayout(folder) {
  return captures.map(({base})=>{
    try {
      const sample=JSON.parse(fs.readFileSync(path.join(folder,base+'.json'),'utf8'));
      const image=imageRecord(fs.readFileSync(path.join(folder,base+'.png')));
      return image && isDeepStrictEqual(sample.screenshot,image) ? sample : null;
    } catch {return null;}
  });
}
function layoutGate(rows) {
  if (!Array.isArray(rows) || rows.length!==captures.length) return false;
  const seen=new Set();
  for (const [index,expected] of captures.entries()) {
    const item=rows[index];
    if (item?.ok!==true || !validCapture(item,expected) || seen.has(item.screenshot.sha256)) return false;
    seen.add(item.screenshot.sha256);
    if (expected.scene!=='dashboard') {
      const other=rows.find(row=>row?.scene==='dashboard' && row.requestedScale===expected.scale)?.screenshot;
      if (!other) return false;
      if (other.width!==item.screenshot.width ||
          other.height!==item.screenshot.height) return false;
    }
  }
  return true;
}
module.exports={captures,checks,sessionChecks,imageRecord,validCapture,readLayout,layoutGate};
