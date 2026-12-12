'use strict';
// Assemble the downloadable tools from the same manifest as offline updates.
// Never publish the temporary installer, installed app, profile or CI workspace.
const fs=require('node:fs');
const path=require('node:path');
const {copyTools,verifyManifest}=require('./toolset');
const {regular}=require('../payload/dist/windows-state');
const docs=Object.freeze(['README.md','package.json','windows/README.md','windows/FORK_ACCEPTANCE.md']);

function assemble(base,target,revision,branch) {
  const listed=verifyManifest(base);
  if (listed.revision!==revision || listed.branch!==branch) throw Error('Wrong Windows tools revision');
  const packaged=copyTools(base,target);
  for (const name of docs) {
    if (!regular(path.join(base,name))) throw Error('Missing Windows documentation: '+name);
    fs.copyFileSync(path.join(base,name),path.join(target,name),fs.constants.COPYFILE_EXCL);
  }
  if (JSON.stringify(packaged)!==JSON.stringify(listed)) throw Error('Windows tool manifest changed');
  return packaged;
}
if (require.main===module) {
  const env=process.env;
  if (process.platform!=='win32' || process.arch!=='x64' || env.GITHUB_ACTIONS!=='true' ||
      env.RUNNER_ENVIRONMENT!=='github-hosted' || env.HK_PUBLIC!=='true' ||
      env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi') throw Error('Hosted Windows build only');
  const base=path.resolve(__dirname,'..');
  const report=JSON.parse(fs.readFileSync(path.join(base,'artifacts/verify/ci/commands.json'),'utf8'));
  if (report.ok!==true || report.commit!==env.GITHUB_SHA || report.ref!==env.GITHUB_REF_NAME ||
      report.rendererCurrent!==true) throw Error('Incomplete Windows verification');
  assemble(base,path.join(base,'artifacts/windows-build-tools'),env.GITHUB_SHA,env.GITHUB_REF_NAME);
}
module.exports={assemble,docs};
