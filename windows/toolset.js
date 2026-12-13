'use strict';
// This list is owned by the installed build. An update cannot add an arbitrary
// executable to the installation by changing a remote manifest.
const fs=require('node:fs');
const path=require('node:path');
const {WINDOWS_PAYLOAD_FILES}=require('../payload/dist/hakimi-asar-packer');
const {digest}=require('../payload/dist/windows-integrity');
const {regular,readJson,guard}=require('../payload/dist/windows-state');
const linkAssembly='windows/HakimiLink.dll';
const files=Object.freeze([
  'windows/HakimiLink.cs',
  ...(process.platform==='win32'?[linkAssembly]:[]),
  ...WINDOWS_PAYLOAD_FILES.map(file=>'payload/dist/'+file.replace(/\\/g,'/')),
  ...['cache.js','desktop.ps1','deploy.js','doctor.js','observe.js','official.js','publication.js','removal.js','setup.js','switch.js','toolset.js','source.js']
    .map(file=>'windows/'+file),
  'scripts/doctor.js','scripts/pack-hakimi-asar.js',
].sort());
const manifest='windows/toolset.json';
const branchPattern=/^windows-parity(?:-[A-Za-z0-9._-]+)?$/;
const revisionPattern=/^[a-f0-9]{40}$/;
function identify(revision,branch) {
  if (typeof revision!=='string' || !revisionPattern.test(revision) ||
      typeof branch!=='string' || !branchPattern.test(branch) || branch.length>100 ||
      branch.includes('..') || branch.endsWith('.')) throw Error('Invalid Windows source identity');
  return {revision,branch};
}
function describe(base,revision,branch) {
  const info={schema:1,...identify(revision,branch),sha256:{}};
  for (const file of files) {
    const full=path.join(base,file);
    const stat=regular(full);
    if (!stat || stat.size>16*1024*1024) throw Error('Invalid tool '+file);
    info.sha256[file]=digest(full);
  }
  return info;
}
function writeManifest(base,revision,branch) {
  const data=describe(base,revision,branch);
  const file=path.join(base,manifest);
  guard(file);
  fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx',flush:true});
  return data;
}
function verifyManifest(base) {
  const data=readJson(path.join(base,manifest));
  const calculated=describe(base,data.revision,data.branch);
  if (data.schema!==calculated.schema || !data.sha256 || Object.keys(data.sha256).length!==files.length ||
      files.some(name=>calculated.sha256[name]!==data.sha256[name])) throw Error('构建工具摘要不匹配，请重新取得 CI 工具');
  return calculated;
}
function copyTools(base,target) {
  const before=verifyManifest(base);
  guard(target);
  fs.mkdirSync(target);
  for (const name of [...files,manifest]) {
    const dest=path.join(target,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(base,name),dest,fs.constants.COPYFILE_EXCL);
  }
  const after=verifyManifest(target);
  if (JSON.stringify(before)!==JSON.stringify(after)) throw Error('Toolset changed during copy');
  return after;
}
module.exports={files,linkAssembly,manifest,identify,writeManifest,verifyManifest,copyTools};
