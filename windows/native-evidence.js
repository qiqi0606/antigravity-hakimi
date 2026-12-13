'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {imageRecord}=require('./layout-evidence');

const executable='Hakimi-Setup.exe';
const deliverables=Object.freeze([executable,executable+'.config']);
const observations=Object.freeze([
  'native-window','preview-notice','source-default','autostart-default','isolated-status','empty-controls','busy-protection','refresh',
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
const uiChecks=Object.freeze(['attached','initiallyInactive','defaultOnline','autoOpen','selectedCached',
  'invoked','busy','complete','refreshed','setupClosed']);
const clientChecks=Object.freeze(['packaged','runtimeVerified','buildVerified','shortcutVerified','clientResponsive','fullyClosed',
  'deactivated','removedAndProfileRetained','cacheIntact','defaultLocationsAbsent']);
function validInteraction(ui) {
  return !!ui && Object.keys(ui).length===uiChecks.length && uiChecks.every(k=>ui[k]===true);
}
function clickGate(desktop) {
  const row=desktop?.installClick;
  return !!row && !row.failure && row.source==='cached' && row.observerExit===0 && row.installerExit===0 &&
    row.runtime?.exit===0 && row.runtime.platform==='win32' && row.runtime.arch==='x64' &&
    typeof row.runtime.version==='string' && require('./setup').supportedNode(row.runtime.version) &&
    checksum(row.runtime.sha256) && row.clientExit===0 && typeof row.commit==='string' && /^[a-f0-9]{40}$/.test(row.commit) &&
    row.commit===desktop.revision && typeof row.version==='string' && /^\d+(?:\.\d+){1,3}$/.test(row.version) &&
    row.version===desktop.officialVersion && checksum(row.sourceSha256) && row.sourceSha256===desktop.sourceSha256 &&
    checksum(row.manifest) && deliverables.every(name=>checksum(row.files?.[name])) &&
    validInteraction(row.ui) && clientChecks.every(k=>row[k]===true);
}
function sameInstaller(desktop,installer,revision) {
  return nativeGate(installer,revision) && clickGate(desktop) && desktop.revision===revision &&
    desktop.installClick.manifest===installer.manifest && isDeepStrictEqual(desktop.installClick.files,installer.files);
}
module.exports={executable,deliverables,observations,nativeGate,readNative,
  uiChecks,clientChecks,validInteraction,clickGate,sameInstaller};
