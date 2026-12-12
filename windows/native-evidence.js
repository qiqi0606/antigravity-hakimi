'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {imageRecord}=require('./layout-evidence');

const executable='Hakimi-Setup.exe';
const deliverables=Object.freeze([executable,executable+'.config']);
const observations=Object.freeze([
  'native-window','source-default','autostart-default','isolated-status','empty-controls','busy-protection','refresh',
  'choice-online','choice-cached','choice-local','choice-folder','autostart-opt-out',
  'layout-Install','layout-Refresh','layout-Source','layout-AutoOpen','layout-Message','captured',
]);
const checksum=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
function nativeGate(record,revision) {
  const image=record?.screenshot;
  return typeof revision==='string' && /^[a-f0-9]{40}$/.test(revision) && record?.commit===revision &&
    record.compilerExit===0 && record.windowExit===0 && record.target==='net48-x64' && record.authenticode===false &&
    isDeepStrictEqual(record.checks,observations) &&
    checksum(record.manifest) && deliverables.every(name=>checksum(record.files?.[name])) &&
    Number.isSafeInteger(image?.width) && image.width>=460 && Number.isSafeInteger(image.height) && image.height>=340 &&
    Number.isSafeInteger(image.bytes) && image.bytes>1024 && checksum(image.sha256);
}
function readNative(folder) {
  try {
    const record=JSON.parse(fs.readFileSync(path.join(folder,'setup.json'),'utf8'));
    const checks=fs.readFileSync(path.join(folder,'setup-checks.txt'),'utf8').trimEnd().split(/\r?\n/);
    const image=imageRecord(fs.readFileSync(path.join(folder,'setup-window.png')));
    return image && isDeepStrictEqual(image,record.screenshot) && isDeepStrictEqual(checks,record.checks) ? record : null;
  } catch {return null;}
}
module.exports={executable,deliverables,observations,nativeGate,readNative};
