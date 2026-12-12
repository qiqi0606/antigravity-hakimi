'use strict';

// Excluded cases remain in the report with no Windows pass credit. Match only
// audited names. New tests run by default and renamed cases require review.
const mac = '需要 macOS 原生工具或官方 macOS 包';
const other = '仅适用于其他平台的安装器或终端';
// Windows 地区受限场景的离线模拟约定（尚未实现，不影响真实账号）
// 提示文案为「此功能为安全测试功能，默认开启，正式使用前请关闭。」
// 仅首次未配置时取默认值。此后只允许用户手动切换，禁止自动开启或关闭。
const service = '涉及未启用的服务限制修改或远端账号替换';
const exclusions = {
  'asar-and-pruning': [
    ["macOS symlink to the installed official application is protected",mac],
    ["computeAsarHeaderSha256 matches official Info.plist ElectronAsarIntegrity hash when official app is installed",mac],
    ["buildMacosIcon converts JPEG/PNG/ICNS and packHakimiAsar optionally swaps app.asar icon.png",mac],
    ["meter-enhance ps lookup preserves UTF-8 non-ASCII bundle paths under stripped C locale",mac],
    ["build-hakimi.sh and set-hakimi-icon.sh escalate to SIGKILL on stuck processes, clean stale SingletonLock, and use open -n",mac],
    ["markdown preload patch prevents single-tilde strikethrough in real language_server remark-gfm bundle",mac],
  ],
  'icon-manager': [
    ["renderIconPreview renders masked, raw, transparent-corner, and icns previews accurately on macOS",mac],
    ["stageIconSwapBundle applies custom icon, auto-snapshots default icon, and restores via official-app, icon-backup, and clean-base-zip",mac],
  ],
  'hakimi-updater': [
    ["build-hakimi.sh defaults to one-shot latest/overwrite/launch/cli-unlock with opt-out flags, conflict guards, and promote-clean-base CLI",other],
    ["real official Antigravity.app passes verifyOfficialGoogleBundleSignature when installed",mac],
  ],
  'codesign': [
    ["hakimi-codesign CLI resolve prints error to stderr and exits non-zero when explicit identity does not exist",mac],
    ["build-hakimi.sh and set-hakimi-icon.sh pass bash -n and enforce --sign-identity / --adhoc conflict guards",other],
  ],
  'ssh-remote': [
    ["ELF64 x86-64 PIE adaptive region unlock patches cleanly and preserves allowedTiers",service],
    ["ELF64 arm64 adaptive region unlock patches cleanly and preserves allowedTiers",service],
    ["embedded Python3 remote patcher matches Node ELF64 region engine on both x86-64 PIE and arm64",service],
    ["decorateBootstrapScript produces valid POSIX sh syntax and packHakimiAsar injects SSH hooks cleanly",other],
    ["decorateBootstrapScript injects one-shot remote account swap hook, passes POSIX sh execution with 0600 atomicity, and blocks running remote agy CLI",service],
    ["prepareRemoteHostAccountSwitch orchestrates restart, concurrency guard, agy CLI reattach, and same-PID detection",service],
    ["ELF64 arm64 + embedded Python3 remote patcher support extracted checkFreeTierEligibility with early return-nil allowedTiers",service],
    ["ELF64 arm64 + embedded Python3 remote patcher support 1.5.28+ checkFreeTierEligibility selected-tier gate",service],
    ["decorateBootstrapScript supports macOS (Darwin) target: priority live desktop hub attach, lspPort normalization, replace/swap protection, and headless Mach-O fallback",mac],
  ],
  'arm64-patches': [
    ["meter-region-unlock dynamically locates ineligibleTiers free-tier check while leaving allowedTiers loop and missing logic safe",service],
    ["meter-cli-unlock applies Mach-O ARM64 region unlock, detects broken symlinks, and blocks official app",service],
    ["ARM64 region unlock supports extracted authclient.checkFreeTierEligibility with early return-nil allowedTiers and fails closed on dual match",service],
    ["ARM64 region unlock supports 1.5.28+ checkFreeTierEligibility selected-tier gate with post-patch decoy immunity and fail-closed guards",service],
  ],
  'cli-linux-elf': [
    ["meter-cli-unlock detects & patches Linux ELF64 x86-64 PIE agy CLI region unlock cleanly",service],
    ["meter-cli-unlock patches Linux ELF64 arm64 agy CLI region unlock cleanly",service],
    ["unlock/agy-cli/agy-patch.py matches Node ELF64 CLI region unlock on both x86-64 PIE and arm64",service],
    ["build-hakimi.sh --cli-only patches Linux ELF64 agy CLI without requiring macOS desktop bundle or codesign",service],
    ["linux/hakimi-linux.py and hakimi-linux.sh pass syntax check, patch/restore agy + hub language_server, and enforce guards",service],
    ["Node, agy-patch.py, and hakimi-linux.py all support refactored authclient.checkFreeTierEligibility on Linux x86-64 PIE and fail closed on ambiguity",service],
    ["Node, agy-patch.py, and hakimi-linux.py all support 1.5.28+ x86-64 selected-tier gate with alignment NOP and reject decoy jumps",service],
  ],
  'cli-region-unlock': [
    ["Homebrew agy discovery follows command wrappers and preserves broken-link diagnostics",mac],
    ["CLI apply patches the Homebrew binary without changing its wrapper or entry link",service],
    ["Homebrew discovery never executes scripts or follows dynamic, extra-command or missing targets",mac],
    ["Homebrew wrapper targets retain official bundle protection, including symlinks",mac],
    ["Python fallback analyzes Homebrew wrappers automatically and via --binary without writes",mac],
    ["Python fallback rejects unsupported wrapper commands without executing them",mac],
    ["CLI apply consumes the App analyzer branchOffset/patchedWord contract",service],
    ["CLI apply refuses a present but unrecognised region function before writing",service],
  ],
  'vscode-antigravity-region-unlock': [
    ["VSCode adapter selects the extension-managed binary and does not fall back to another agy",mac],
    ["VSCode adapter analyzes, patches, backs up and idempotently rechecks the default backend",service],
    ["VSCode adapter expands ~ and patches through a custom symlink path containing spaces",service],
    ["VSCode adapter preserves official Antigravity.app protection and CLI exit codes/reasons",service],
  ],
};
function suitePlan(name,source) {
  const rules=exclusions[name] || [];
  const tests=[];
  const declarations=[...source.matchAll(/^[ \t]*test\(\s*(['"\x60])((?:\\.|(?!\1)[^\r\n])+)\1\s*,/gm)];
  if (declarations.length!==[...source.matchAll(/^[ \t]*test(?:\.(?:skip|only|todo))?\(/gm)].length) {
    throw Error('Review dynamic test declaration in '+name);
  }
  for (const m of declarations) {
    const line=source.slice(0,m.index).split('\n').length;
    const title=m[2].replace(/\\(['"\\])/g,'$1');
    if (m[1]==='\x60' && title.includes('$'+'{')) {
      if (name!=='macos-window-reopen' || !title.startsWith('$'+'{platform} ') ||
          !source.includes("for (const platform of ['win32', 'linux'])")) {
        throw Error('Review parameterized test in '+name+' at '+line);
      }
      for (const platform of ['win32','linux']) tests.push({name:title.replace('$'+'{platform}',platform),line});
    } else tests.push({name:title,line});
  }
  const excluded=[];
  if (new Set(tests.map(row=>row.name)).size!==tests.length) throw Error('Duplicate test title in '+name);
  for (const [title,reason] of rules) {
    const item=tests.find(t=>t.name===title);
    if (!item) throw Error('Review obsolete test scope for '+name+' / '+title);
    excluded.push({...item,reason,credit:false});
  }
  const expected=tests.filter(t=>!excluded.some(e=>e.name===t.name));
  if (!expected.length) throw Error('No applicable test names for '+name);
  const escape = value=>value.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
  const args = ['--test','--test-reporter=tap','--test-timeout=90000'];
  if (rules.length) args.push('--test-skip-pattern=^(?:'+rules.map(([title])=>escape(title)).join('|')+')$');
  args.push('test/'+name+'.test.js');
  return {args,excluded,expected,minimum:expected.length};
}
function tapResult(output,minimum) {
  const totals={};
  for (const key of ['tests','pass','fail','skipped','cancelled','todo']) {
    const found=[...output.matchAll(new RegExp('^# '+key+' (\\d+)\\s*$','gm'))];
    totals[key] = found.length===1 ? Number(found[0][1]) : null;
  }
  const complete = Object.values(totals).every(Number.isSafeInteger) &&
    totals.tests>=minimum && totals.tests===totals.pass && !totals.fail &&
    !totals.skipped && !totals.cancelled && !totals.todo;
  return {complete,...totals};
}
module.exports = {exclusions,suitePlan,tapResult};
