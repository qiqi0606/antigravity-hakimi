'use strict';

// Excluded cases remain in the report with no Windows pass credit. Match only
// audited prefixes. New tests run by default and renamed cases require review.
const mac = '需要 macOS 原生工具或官方 macOS 包';
const other = '仅适用于其他平台的安装器或终端';
// Windows 地区受限场景的离线模拟约定（尚未实现，不影响真实账号）
// 提示文案为「此功能为安全测试功能，默认开启，正式使用前请关闭。」
// 仅首次未配置时取默认值。此后只允许用户手动切换，禁止自动开启或关闭。
const service = '涉及未启用的服务限制修改或远端账号替换';
const exclusions = {
  'asar-and-pruning': [
    ['computeAsarHeaderSha256 matches official Info.plist',mac],
    ['buildMacosIcon converts',mac],
    ['meter-enhance ps lookup',mac],
    ['build-hakimi.sh and set-hakimi-icon.sh escalate',mac],
    ['markdown preload patch prevents single-tilde strikethrough in real language_server',mac],
  ],
  'icon-manager': [
    ['renderIconPreview renders masked',mac],
    ['stageIconSwapBundle applies custom icon',mac],
  ],
  'hakimi-updater': [
    ['build-hakimi.sh defaults',other],
    ['real official Antigravity.app passes',mac],
  ],
  codesign:[['build-hakimi.sh and set-hakimi-icon.sh pass bash',other]],
  'ssh-remote': [
    ['ELF64 ',service],['embedded Python3 remote patcher',service],
    ['decorateBootstrapScript produces valid POSIX',other],
    ['decorateBootstrapScript injects one-shot',service],
    ['decorateBootstrapScript supports macOS',mac],
    ['prepareRemoteHostAccountSwitch orchestrates',service],
  ],
  'arm64-patches':[['meter-region-unlock ',service],['meter-cli-unlock applies',service],['ARM64 region unlock ',service]],
  'cli-linux-elf':[
    ['meter-cli-unlock ',service],['unlock/agy-cli/',service],['build-hakimi.sh --cli-only',service],
    ['linux/hakimi-linux.py',service],['Node, agy-patch.py',service],
  ],
  'cli-region-unlock':[
    ['Homebrew ',mac],['CLI apply ',service],['Python fallback ',mac],
  ],
  'vscode-antigravity-region-unlock':[
    ['VSCode adapter selects',mac],['VSCode adapter analyzes',service],
    ['VSCode adapter expands',service],['VSCode adapter preserves official',service],
  ],
};
function suitePlan(name,source) {
  const rules = exclusions[name] || [];
  const tests = [...source.matchAll(/^test\(\s*(['"\x60])((?:\\.|(?!\1)[^\r\n])+)\1\s*,/gm)]
    .map(m=>({name:m[2],line:source.slice(0,m.index).split('\n').length}));
  const excluded = [];
  for (const [prefix,reason] of rules) {
    const matches = tests.filter(t=>t.name.startsWith(prefix));
    if (!matches.length) throw Error('Review obsolete test scope for '+name+' / '+prefix);
    for (const item of matches) excluded.push({...item,reason,credit:false});
  }
  const escape = value=>value.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
  const args = ['--test','--test-reporter=tap','--test-timeout=90000'];
  if (rules.length) args.push('--test-skip-pattern=^(?:'+rules.map(([prefix])=>escape(prefix)).join('|')+')');
  args.push('test/'+name+'.test.js');
  return {args,excluded,minimum:Math.max(1,tests.length-excluded.length)};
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
