'use strict';

// Diagnostics must never start the app, access account stores, request a URL,
// or try to repair a broken installation. Avoid personal paths in exports.
const fs = require('node:fs');
const path = require('node:path');
const {observe} = require('./observe');
const {builtinAsar,computeAsarHeaderSha256} = require('../payload/dist/asar-engine');
const {inspectDiskModules,checkAppVersionSync} = require('../payload/dist/modules-config');
const {companions,desktopVersions} = require('../payload/dist/windows-products');
const records = require('../payload/dist/windows-state');
const {guard,verify,versionPath,separate,checkSignature,digest} = require('./deploy');

function processCount(dir) {
  try { return observe(dir).count; } catch { return null; }
}

function runWindowsDoctor(options={}) {
  const checks = [];
  const add = (id,level,title,detail) => checks.push({id,level,title,detail});
  const check = (id,ok,title,detail) => add(id,ok?'OK':'FAIL',title,detail || (ok?'正常':'异常'));
  const env = options.env || process.env;
  const root = path.join(env.LOCALAPPDATA,'HakimiDesktop');
  const requested = options.appPath ? path.resolve(options.appPath) : null;
  let target, state;
  try {
    const record = path.join(root,'installation.json');
    guard(record);
    if (fs.existsSync(record)) {
      state = records.readState(root);
      const {incomplete,isolated}=require('./publication').unfinished(root);
      if (incomplete) add('unfinished_copy','WARN','未完成复制','临时目录 '+incomplete+' 个。只恢复有完整记录且校验相符的目录，其余保留');
      if (isolated) add('isolated_publication','WARN','已隔离暂存记录','发现 '+isolated+' 条已隔离记录，未移除关联文件');
      const reservation=records.readSwitch(root);
      if (reservation) {
        if (records.alive(reservation.pid)) add('switch_worker','WARN','正在切换','等待更新助手完成窗口确认');
        else add('switch_worker','FAIL','更新助手中断','请先正常退出两个版本后运行 node windows/deploy.js recover');
      }
      const removals=require('./removal').entries(root).length;
      if (removals) add('pending_removal','WARN','版本移除中断','保留了 '+removals+' 条移除记录。正常退出后运行 recover，内容变化的目录会继续保留');
      const deferred=require('./publication').retirements(root).length+require('./publication').deferred(root).length;
      if (deferred) add('stale_candidates','WARN','旧暂存版本','发现待清理记录 '+deferred+' 条。请确认文件占用或额外内容后运行 recover');
      if (records.regular(records.journalFile(root))) add('pending_recovery','FAIL','切换中断','请在应用正常退出后运行 node windows/deploy.js recover');
    }
    if (records.regular(require('./publication').file(root))) {
      const pending=records.readJson(require('./publication').file(root));
      const hint=pending.marker===records.marker && pending.kind==='publication' && typeof pending.id==='string' &&
        records.uuid.test(pending.id) ? ' 冲突时可仅隔离暂存记录，使用 isolate-stage '+pending.id : '';
      add('pending_publication','FAIL','暂存中断','运行 node windows/deploy.js recover 恢复未完成操作。'+hint);
    }
    if (requested) {
      target = versionPath(root,path.basename(requested));
      if (path.relative(target,requested)) throw Error('outside root');
    } else if (state?.active) target = versionPath(root,state.active);
  } catch {
    target = null;
    add('install_state','FAIL','安装记录','安装记录损坏或目标不属于当前用户的受管目录');
  }
  const officialApp = options.officialApp ? path.resolve(options.officialApp) : undefined;
  const {officialApp:official,officialVersion,hakimiVersion} = desktopVersions({env,officialApp,appPath:target});
  if (!official) {
    add('official_bundle',officialApp ? 'FAIL' : 'WARN','官方客户端','未检测到可比较的官方桌面版');
  } else {
    try {
      const archive = path.join(official,'resources','app.asar');
      const entries = builtinAsar.listPackage(archive);
      const clean = !entries.includes('/dist/meter-main.js') && !entries.includes('/dist/windows-profile.js');
      check('official_clean_asar',clean,'官方包隔离',clean ? 'v'+officialVersion+'，未发现哈基米模块' : '检测到哈基米模块');
      if (target) separate(fs.realpathSync(official),fs.realpathSync(target));
      if (!options.skipCodesign) {
        checkSignature(path.join(official,'Antigravity.exe'));
        add('official_signature','OK','官方 EXE','Google LLC 签名有效');
      }
    } catch { add('official_integrity','FAIL','官方包检查','签名、应用包或目录隔离检查失败'); }
  }
  if (!target || !fs.existsSync(target)) {
    add('managed_install',options.allowMissing ? 'WARN' : 'FAIL','受管安装','未找到已激活版本');
  } else {
    const id = path.basename(target);
    const archive = path.join(target,'resources','app.asar');
    try {
      const meta = verify(root,id);
      check('tree',true,'已安装文件摘要','独立版本目录与安装记录一致');
      check('header',meta.header===computeAsarHeaderSha256(archive),'ASAR 头部 SHA-256');
      check('version',Boolean(hakimiVersion) && meta.version===hakimiVersion,'客户端版本','v'+(hakimiVersion || '?'));
      if (official) {
        const sync = checkAppVersionSync({platform:'win32',officialApp:official,appPath:target});
        add('version_sync',sync.outdated ? 'WARN' : 'OK','版本同步',
          sync.outdated ? '官方版本较新' : sync.hakimiAhead ? '哈基米版本较新' : '版本相同');
        if (sync.officialVersion===sync.hakimiVersion) {
          const identical = digest(path.join(official,'resources','app.asar'))===meta.sourceSha256;
          add('source_match',identical?'OK':'WARN','原始 ASAR 比对',identical?'与构建时来源一致':'同版本但来源摘要不同，请核对渠道');
        }
      }
      if (options.skipCodesign) add('vendor_signature','WARN','签名','未检查签名');
      else {
        checkSignature(path.join(target,'Antigravity.exe'));
        add('vendor_signature','OK','客户端 EXE','原始 Google LLC 签名有效');
      }
      check('worker',path.relative(meta.node,process.execPath)==='' && digest(process.execPath)===meta.nodeHash,'更新运行时');
      if (meta.toolsHash) {
        const seal = JSON.parse(builtinAsar.extractFile(archive,'dist/hakimi-win-tools.json').toString('utf8'));
        require('../payload/dist/windows-integrity').verifyWorker(target,meta,seal,'switch.js');
        check('tools',true,'更新工具摘要');
      } else add('tools','WARN','更新工具摘要','缺少校验清单');
    } catch { add('install_integrity','FAIL','安装完整性','文件、签名或安装记录异常，保留当前目录进行排查'); }

    const disk = inspectDiskModules(archive);
    check('meter',disk.meterReady,'顶栏与额度模块');
    check('language',disk.chineseReady,'简体中文资源');
    check('markdown',disk.markdownFixReady,'Markdown 单波浪线修复');
    check('updater',disk.updaterSupported && disk.updaterReady,'更新入口');
    check('tabs',disk.windowTabsSupported && disk.windowTabsReady,'窗口标签页入口');
    check('power',disk.sleepBlockerSupported && disk.sleepBlockerReady,'防休眠入口');
    try {
      const text = file => builtinAsar.extractFile(archive,file).toString('utf8');
      const main = text(JSON.parse(text('package.json')).main);
      const profileAt = main.indexOf('windows-profile');
      check('startup',profileAt>=0 && profileAt<main.indexOf('.initializeNetwork()'),'配置隔离与代理初始化顺序');
      if (disk.sshSupported) {
        check('ssh_session',disk.sshManagerReady===true,'SSH 本地会话跟踪模块');
        check('ssh_bootstrap',disk.sshBootstrapUntagged===true,'SSH 引导无哈基米修改标记');
      } else add('ssh_session','WARN','SSH 会话跟踪','宿主没有可识别的 SSH 入口');
    } catch { add('startup_files','FAIL','启动文件','无法检查完整的启动入口'); }
    if (!options.skipProcess) {
      const count = processCount(target);
      add('process',count===null?'WARN':'OK','受管进程',count===null?'无法枚举进程':'同路径进程数 '+count);
    }
  }
  const tools = companions({env,homeDir:options.homeDir});
  add('cli',tools.cli?'OK':'WARN','agy CLI',tools.cli?'默认位置存在程序文件':'默认位置未检测到');
  add('vscode',tools.vscode || tools.insiders ? 'OK':'WARN','VS Code 扩展',
    [tools.vscode && '稳定版 '+tools.vscode,tools.insiders && 'Insiders '+tools.insiders].filter(Boolean).join(' / ') || '默认位置未检测到');
  const counts = {ok:0,warn:0,fail:0};
  for (const item of checks) counts[item.level.toLowerCase()]++;
  return { ok:counts.fail===0,checkedAt:new Date().toISOString(),officialApp:officialVersion || '—',
    hakimiApp:hakimiVersion || '—',counts,checks };
}
module.exports = {runWindowsDoctor};
