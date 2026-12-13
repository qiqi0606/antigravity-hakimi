'use strict';
// CI evidence only. No token, Git write access, automatic publishing or release.
const fs=require('node:fs');
const path=require('node:path');
const {repo}=require('./source');
const {files,identify,verifyManifest}=require('./toolset');
const {desktopGate,signedInEvidence}=require('./evidence');
const {verificationPlan,commandGate,rawEvidence}=require('./qualification');

function buildRecord(base,report,env) {
  const {revision,branch}=identify(env.GITHUB_SHA,env.GITHUB_REF_NAME);
  const run=Number(env.GITHUB_RUN_ID),attempt=Number(env.GITHUB_RUN_ATTEMPT);
  if (env.GITHUB_REPOSITORY!==repo || env.HK_PUBLIC!=='true' || env.RUNNER_ENVIRONMENT!=='github-hosted' ||
      env.GITHUB_EVENT_NAME!=='push' || !Number.isSafeInteger(run) || run<1 || !Number.isSafeInteger(attempt) ||
      attempt<1 || report?.ok!==true || report.commit!==revision || report.ref!==branch ||
      report.rendererCurrent!==true || report.desktop?.lifecycleComplete!==true || !desktopGate(report.desktop).observed ||
      !signedInEvidence(report.desktop) ||
      report.desktop.revision!==revision || report.run!=='https://github.com/'+repo+'/actions/runs/'+run+'/attempts/'+attempt ||
      !commandGate(verificationPlan(base),report).complete) throw Error('Missing Windows verification evidence');
  const tools=verifyManifest(base);
  if (tools.revision!==revision || tools.branch!==branch ||
      tools.sha256['payload/dist/meter-renderer.js']!==report.rendererSha256) throw Error('Build identity changed');
  return {schema:1,repository:repo,branch,source:revision,workflow:'windows-parity.yml',runner:'windows-2022',
    run,attempt,event:'push',desktopControls:true,accountRefresh:true,rendererCurrent:true,
    files:files.map(name=>({path:name,size:fs.statSync(path.join(base,name)).size,sha256:tools.sha256[name]}))};
}
if (require.main===module) {
  if (process.platform!=='win32' || process.env.GITHUB_ACTIONS!=='true') throw Error('Windows CI only');
  const base=path.resolve(__dirname,'..');
  const folder=path.join(base,'artifacts/verify/ci');
  const report=JSON.parse(fs.readFileSync(path.join(folder,'commands.json'),'utf8'));
  const audit=rawEvidence(verificationPlan(base),report,folder);
  if (!audit.complete || !require('node:util').isDeepStrictEqual(audit,report.rawEvidence)) {
    throw Error('Missing or inconsistent Windows verification artifacts');
  }
  const record=buildRecord(base,report,process.env);
  fs.writeFileSync(path.join(folder,'verified-source.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});
}
module.exports={buildRecord};
