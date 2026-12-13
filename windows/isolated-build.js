'use strict';
// A short-lived artifact for isolated acceptance. This is deliberately separate
// from the update channel and the fully verified build. Keep the CI run red.
const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual:equal}=require('node:util');
const {repo}=require('./source');
const {identify,verifyManifest}=require('./toolset');
const {verificationPlan,commandGate,rawEvidence}=require('./qualification');
const {observedAt,runnerChecks}=require('./profile-observation');
const {desktopGate}=require('./evidence');
const {sameInstaller}=require('./native-evidence');

function isolatedCandidate(plan,report,env) {
  const source=env.GITHUB_SHA, branch=env.GITHUB_REF_NAME;
  if (env.GITHUB_REPOSITORY!==repo || env.GITHUB_ACTIONS!=='true' || env.HK_PUBLIC!=='true' ||
      env.RUNNER_ENVIRONMENT!=='github-hosted' || env.GITHUB_EVENT_NAME!=='push' ||
      !/^[1-9]\d*$/.test(env.GITHUB_RUN_ID) || !/^[1-9]\d*$/.test(env.GITHUB_RUN_ATTEMPT) ||
      report?.commit!==source || report.ref!==branch || report.rendererCurrent!==true ||
      report.ok!==false || !equal(report.verifiedFeatures,[]) ||
      report.run!=='https://github.com/'+repo+'/actions/runs/'+env.GITHUB_RUN_ID+'/attempts/'+env.GITHUB_RUN_ATTEMPT) return false;
  identify(source,branch);
  const desktop=report.desktop;
  if (desktop?.revision!==source || desktop.authenticated!==false || desktop.lifecycleComplete!==false ||
      desktop.officialVersion!=='2.40.0' || desktop.interactions?.liveQuotaRefresh!==false ||
      !sameInstaller(desktop,report.nativeSetup,source) || !observedAt(report.runnerDefaults,runnerChecks)) return false;
  const observed=desktopGate(desktop);
  const quotaOnly={observed:false,missing:['quota','defaultUsed','preferenceSurvivesRestart']};
  if (!equal(observed,quotaOnly) || !equal(observed,report.rendererGate) || !equal(observed,desktop.rendererGate) ||
      !desktop.windows.every(w=>w.interaction.googleContinueVisible===true && w.interaction.quota===false &&
        w.interaction.quotaDotVisible===false && w.interaction.defaultUsed===false &&
        w.interaction.remainingSelected===false && w.interaction.toggled===false &&
        w.interaction.restored===false && w.preferenceWritten===false && equal(w.missingControls,['quota']))) return false;
  if (!equal(report.commandGate,{complete:false,issues:['lifecycle']}) ||
      !equal(commandGate(plan,report),report.commandGate)) return false;
  const index=plan.commands.findIndex(task=>task.id==='lifecycle');
  const row=report.commands[index];
  return row?.id==='lifecycle' && row.kind==='signed-source-window-attempt' && row.executable==='node' &&
    equal(row.args,['windows/lifecycle.js']) && row.status==='failed' && row.exit===1 &&
    !row.error && !row.signal && !row.reason;
}

function assembleIsolated(base,env) {
  if (process.platform!=='win32' || process.arch!=='x64') throw Error('Windows x64 CI only');
  const folder=path.join(base,'artifacts/verify/ci');
  const report=JSON.parse(fs.readFileSync(path.join(folder,'commands.json'),'utf8'));
  const plan=verificationPlan(base);
  if (!isolatedCandidate(plan,report,env)) return false;
  const raw=rawEvidence(plan,report,folder);
  if (!raw.complete || !equal(raw,report.rawEvidence)) throw Error('Incomplete evidence');
  const commands=fs.readFileSync(path.join(folder,'lifecycle.txt'),'utf8').trimEnd().split(/\r?\n/);
  if (commands.at(-1)!=='Unverified real desktop observations '+report.rendererGate.missing.join(', ')) {
    throw Error('Desktop failure not identified');
  }
  const tools=verifyManifest(base);
  if (tools.revision!==report.commit || tools.branch!==report.ref ||
      tools.sha256['payload/dist/meter-renderer.js']!==report.rendererSha256 ||
      !plan.shortcutBuild || tools.sha256[plan.shortcutBuild.file]!==plan.shortcutBuild.sha256) {
    throw Error('Toolset changed');
  }
  const target=path.join(base,'artifacts/windows-isolated-check');
  const {assemble,packageInstaller}=require('./package-tools');
  assemble(base,target,report.commit,report.ref);
  packageInstaller(base,target,report.nativeSetup,report.commit);
  fs.writeFileSync(path.join(target,'START-HERE.txt'),[
    '哈基米 Windows x64  隔离验收包（未签名）',
    '完整验收未通过。仅供获准的隔离环境验证，不用于日常设备或自动更新。',
    '本包不含 Google 客户端和任何账户资料。安装、启动、回滚与卸载请参阅 windows/README.md。',
    '登录前未显示额度卡。真实登录、余额与偏好跨重启保存尚未验证。',
    '其余功能差距见同一提交下的 windows/PARITY.md 与 artifacts/verify/VERIFICATION_REPORT.md。',
    'Commit '+report.commit,report.run,'',
  ].join('\r\n'),{encoding:'utf8',flag:'wx'});
  return true;
}

if (require.main===module && assembleIsolated(path.resolve(__dirname,'..'),process.env)) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'isolated=true\n');
}
module.exports={isolatedCandidate};
