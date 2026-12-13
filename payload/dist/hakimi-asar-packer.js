'use strict';

/**
 * Self-contained Hakimi ASAR packer shared by:
 * - `scripts/pack-hakimi-asar.js` (CLI & repo builds)
 * - `payload/dist/hakimi-builder.js` (in-app self-update stage builds)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  assertNotOfficialAntigravityApp,
  readAsarHeader,
  computeAsarHeaderSha256,
  collectUnpackedFiles,
  builtinAsar,
} = require('./asar-engine');

const {
  WINDOW_LOAD_ANCHOR_RE,
  validateSyntax,
  generateMeterUtilsCode,
  generateSleepBlockerUtilsCode,
  generateWindowTabsOptionsUtilsCode,
  generateWindowTabsAttachUtilsCode,
  generateMeterPreloadCode,
  generateMarkdownPreloadCode,
  generateChinesePreloadCode,
  generateUpdaterWrapperSource,
  isUpdaterWrappedSource,
  cleanMainNetworkSource,
  injectMainNetworkSource,
  cleanUtilsSource,
  cleanPreloadSource,
  cleanSshBootstrapSource,
  injectSshBootstrapSource,
  cleanRemoteManagerSource,
  injectRemoteManagerSource,
  patchWcvBrowserRegistrySource,
  verifyCleanStructure,
} = require('./modular-installer');

const {
  DEFAULT_CONFIG,
  normalizeClientLanguage,
  getModulesConfigPath,
  loadModulesConfig,
  saveModulesConfig,
  inspectDiskModules,
} = require('./modules-config');

const PAYLOAD_FILES = [
  'asar-engine.js',
  'binary-utils.js',
  'hakimi-asar-packer.js',
  'hakimi-builder.js',
  'hakimi-codesign.js',
  'hakimi-icon-manager.js',
  'hakimi-network.js',
  'hakimi-power-save.js',
  'hakimi-window-tabs.js',
  'windows-tabs.js',
  'windows-icon.js',
  'windows-icon-selection.js',
  'windows-image.js',
  'windows-shell.js',
  'windows-path.js',
  'windows-local.js',
  'windows-apps.js',
  'windows-feed.js',
  'windows-profile.js',
  'windows-usage.js',
  'windows-preferences.js',
  'windows-unread.js',
  'windows-sender.js',
  'windows-state.js',
  'windows-integrity.js',
  'windows-products.js',
  'windows-update.js',
  'windows-plan.js',
  'hakimi-upgrade-helper.js',
  'hakimi-updater.js',
  'local-api.js',
  'meter-account-cold-helper.js',
  'meter-account-switcher.js',
  'meter-cli-unlock.js',
  'meter-collector.js',
  'meter-core.js',
  'meter-enhance.js',
  'meter-file-actions.js',
  'meter-main.js',
  'meter-quota-cycle.js',
  'meter-region-unlock.js',
  'meter-renderer.js',
  'meter-shell-runner.js',
  'meter-ssh.js',
  'meter-storage.js',
  'modular-installer.js',
  'modules-config.js',
  'region-unlock-core.py',
  path.join('i18n', 'zh-CN.json'),
  path.join('i18n', 'i18n-runtime.js'),
];

// Windows uses the signed host's supported services and original SSH
// bootstrap. Keep the other platforms' patch helpers out of both Windows
// installations and the offline update toolset.
const OTHER_PLATFORM_FILES = new Set(['meter-cli-unlock.js','meter-region-unlock.js','region-unlock-core.py']);
const WINDOWS_PAYLOAD_FILES = Object.freeze(PAYLOAD_FILES.filter(name => !OTHER_PLATFORM_FILES.has(name)));

function replaceUniqueExact(source, search, replacement, label) {
  const parts = source.split(search);
  if (parts.length !== 2) {
    throw new Error(`Expected exact unique anchor for ${label} (matches=${parts.length - 1})`);
  }
  return parts[0] + replacement + parts[1];
}

function replaceUniqueRegex(source, regex, replacer, label) {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const globalRe = new RegExp(regex.source, flags);
  const matches = source.match(globalRe);
  if (!matches || matches.length !== 1) {
    throw new Error(`Expected unique regex anchor for ${label} (matches=${matches ? matches.length : 0})`);
  }
  return source.replace(regex, replacer);
}

function collectAsarEntries(node, prefix = '', dirs = new Set(), files = new Map()) {
  if (!node || !node.files) return { dirs, files };
  for (const name of Object.keys(node.files)) {
    const child = node.files[name];
    const rel = prefix ? `${prefix}/${name}` : name;
    if (child && child.files) {
      if (child.unpacked === true) {
        throw new Error(`Directory entry unexpectedly marked unpacked in dest ASAR: ${rel}`);
      }
      dirs.add(rel);
      collectAsarEntries(child, rel, dirs, files);
    } else {
      files.set(rel, child || {});
    }
  }
  return { dirs, files };
}

function verifyHeaderMetadataPreserved(
  srcAsar,
  destAsar,
  skipFiles = new Set([
    'dist/utils.js',
    'dist/preload.js',
    'dist/updater.js',
    'dist/remote/bootstrapScript.js',
    'dist/remote/remoteManager.js',
  ])
) {
  const srcParsed = readAsarHeader(srcAsar);
  const destParsed = readAsarHeader(destAsar);

  const srcCollected = collectAsarEntries(srcParsed.header);
  const destCollected = collectAsarEntries(destParsed.header);

  for (const [rel, srcNode] of srcCollected.files.entries()) {
    const destNode = destCollected.files.get(rel);
    if (!destNode) {
      throw new Error(`Missing source file in packed ASAR: ${rel}`);
    }
    if (skipFiles.has(rel)) {
      continue;
    }
    if (srcNode.link) {
      if (destNode.link !== srcNode.link) {
        throw new Error(`Symlink mismatch for ${rel}: expected ${srcNode.link}, got ${destNode.link}`);
      }
      continue;
    }
    if (Boolean(destNode.unpacked) !== Boolean(srcNode.unpacked)) {
      throw new Error(
        `Unpacked flag mismatch for ${rel}: expected ${Boolean(srcNode.unpacked)}, got ${Boolean(destNode.unpacked)}`
      );
    }
    if (Boolean(destNode.executable) !== Boolean(srcNode.executable)) {
      throw new Error(
        `Executable flag mismatch for ${rel}: expected ${Boolean(srcNode.executable)}, got ${Boolean(destNode.executable)}`
      );
    }
  }
}

function packHakimiAsar(rawOpts = {}) {
  const srcAsar = path.resolve(String(rawOpts.srcAsar || ''));
  const destAsar = path.resolve(String(rawOpts.destAsar || ''));
  const payloadDistDir = rawOpts.payloadDistDir
    ? path.resolve(String(rawOpts.payloadDistDir))
    : __dirname;

  if (!srcAsar || !fs.existsSync(srcAsar)) {
    throw new Error(`Source ASAR not found: ${srcAsar}`);
  }
  assertNotOfficialAntigravityApp(destAsar, 'pack ASAR');

  if (rawOpts.windowsProfile === true) {
    // Filtering newly copied files is insufficient when an offline source
    // already contains earlier platform-specific additions, even unpacked.
    for (const entry of builtinAsar.listPackage(srcAsar)) {
      const name = entry.replace(/\\/g,'/').toLowerCase();
      if (name.startsWith('/dist/') && OTHER_PLATFORM_FILES.has(name.slice(6))) {
        const error = new Error('Windows requires an unmodified official source');
        error.code = 'INCOMPATIBLE_ASAR';
        throw error;
      }
    }
  }

  const hasExplicitLang = Boolean(rawOpts.hasExplicitLang);
  const clientLang = rawOpts.clientLang || 'zh-CN';
  const forceConfig = Boolean(rawOpts.forceConfig);
  const skipConfig = Boolean(rawOpts.skipConfig);

  const prevEnvStateDir = process.env.AG_METER_STATE_DIR;
  if (rawOpts.stateDir) {
    process.env.AG_METER_STATE_DIR = path.resolve(rawOpts.stateDir);
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hakimi-asar-'));
  try {
    builtinAsar.extractAll(srcAsar, workDir);

    // Run before the official entry loads any code that can spawn language_server.
    const pkg = JSON.parse(fs.readFileSync(path.join(workDir, 'package.json'), 'utf8'));
    if (!pkg || typeof pkg.main !== 'string' || !pkg.main.trim()) {
      throw new Error('Extracted ASAR package.json missing main entrypoint');
    }
    const mainPath = path.join(workDir, pkg.main);
    const mainRelative = path.relative(workDir, mainPath);
    if (path.isAbsolute(mainRelative) || mainRelative.split(path.sep)[0] === '..') {
      throw new Error('ASAR main outside package');
    }
    if (!fs.existsSync(mainPath)) {
      throw new Error(`Extracted ASAR missing main entrypoint: ${pkg.main}`);
    }
    const relNetworkModule = path
      .relative(path.dirname(mainPath), path.join(workDir, 'dist', 'hakimi-network'))
      .split(path.sep)
      .join('/');
    const networkModule = relNetworkModule.startsWith('.') ? relNetworkModule : `./${relNetworkModule}`;
    const rawMain = fs.readFileSync(mainPath, 'utf8');
    const injectedMain = injectMainNetworkSource(rawMain, networkModule, rawOpts.windowsProfile === true);
    if (!validateSyntax(injectedMain, pkg.main)) {
      throw new Error(`Syntax validation failed for injected ${pkg.main}`);
    }
    if (!validateSyntax(cleanMainNetworkSource(injectedMain), `${pkg.main} (cleaned)`)) {
      throw new Error(`Syntax validation failed for round-trip cleaned ${pkg.main}`);
    }
    fs.writeFileSync(mainPath, injectedMain, 'utf8');

    // 1. Clean & inject dist/utils.js
    const utilsPath = path.join(workDir, 'dist', 'utils.js');
    if (!fs.existsSync(utilsPath)) {
      throw new Error('Extracted ASAR missing dist/utils.js');
    }
    const rawUtils = fs.readFileSync(utilsPath, 'utf8');
    let utils = cleanUtilsSource(rawUtils);
    if (!verifyCleanStructure(utils)) {
      throw new Error('cleanUtilsSource failed verifyCleanStructure check on dist/utils.js');
    }

    const hooks = generateMeterUtilsCode(rawOpts.windowsProfile === true);
    utils = replaceUniqueRegex(
      utils,
      /function createWindow\([^)]*\)\s*\{/,
      (m) => m + hooks.storageFallback,
      'createWindow'
    );
    const hasWindowOptionsLayout =
      utils.includes('const windowOptions = {') && /^ {4}let win;(?=\r?$)/m.test(utils);
    if (hasWindowOptionsLayout) {
      utils = replaceUniqueRegex(
        utils,
        /^ {4}let win;(?=\r?$)/m,
        (m) => `${generateWindowTabsOptionsUtilsCode()}${m}`,
        'createWindow windowOptions'
      );
    }
    utils = replaceUniqueRegex(
      utils,
      WINDOW_LOAD_ANCHOR_RE,
      (m) => `${hooks.windowLoadHook}${hasWindowOptionsLayout ? generateWindowTabsAttachUtilsCode() : ''}${m}`,
      'win.loadURL/loadHubWindowUrl'
    );
    utils = replaceUniqueExact(
      utils,
      '        wins[0].focus();',
      `        wins[0].focus();${hooks.focusHook}`,
      'wins[0].focus'
    );
    utils = replaceUniqueExact(
      utils,
      '        createWindow(`${constants_1.WINDOW_ORIGIN}:${port}/`);',
      `        const _mWin = createWindow(\`\${constants_1.WINDOW_ORIGIN}:\${port}/\`);${hooks.createHook}`,
      'showOrCreateWindow'
    );
    if (/\bclass\s+SleepBlocker\b/.test(utils) || utils.includes('exports.SleepBlocker = SleepBlocker;')) {
      utils = replaceUniqueExact(
        utils,
        'exports.SleepBlocker = SleepBlocker;',
        `exports.SleepBlocker = SleepBlocker;${generateSleepBlockerUtilsCode()}`,
        'SleepBlocker'
      );
    }

    if (!validateSyntax(utils, 'dist/utils.js')) {
      throw new Error('Syntax validation failed for injected dist/utils.js');
    }
    if (!verifyCleanStructure(cleanUtilsSource(utils))) {
      throw new Error('Round-trip cleanUtilsSource failed verifyCleanStructure check');
    }
    fs.writeFileSync(utilsPath, utils, 'utf8');

    // 2. Clean & inject dist/preload.js
    const preloadPath = path.join(workDir, 'dist', 'preload.js');
    if (!fs.existsSync(preloadPath)) {
      throw new Error('Extracted ASAR missing dist/preload.js');
    }
    const rawPreload = fs.readFileSync(preloadPath, 'utf8');
    let preload = cleanPreloadSource(rawPreload);
    const dictContent = fs.readFileSync(path.join(payloadDistDir, 'i18n', 'zh-CN.json'), 'utf8');
    const parsedDict = JSON.parse(dictContent);
    if (!parsedDict || typeof parsedDict !== 'object' || !parsedDict.exact || Object.keys(parsedDict.exact).length === 0) {
      throw new Error('i18n/zh-CN.json is empty or missing exact dictionary entries');
    }
    const runtimeContent = fs.readFileSync(path.join(payloadDistDir, 'i18n', 'i18n-runtime.js'), 'utf8');
    preload +=
      generateMeterPreloadCode(rawOpts.windowsProfile === true) +
      generateMarkdownPreloadCode() +
      generateChinesePreloadCode(dictContent, runtimeContent);

    if (!validateSyntax(preload, 'dist/preload.js')) {
      throw new Error('Syntax validation failed for injected dist/preload.js');
    }
    if (!validateSyntax(cleanPreloadSource(preload), 'dist/preload.js (cleaned)')) {
      throw new Error('Syntax validation failed for round-trip cleaned dist/preload.js');
    }
    fs.writeFileSync(preloadPath, preload, 'utf8');

    // 2.5 Clean & inject Remote SSH hooks when present
    const sshBootstrapPath = path.join(workDir, 'dist', 'remote', 'bootstrapScript.js');
    // Windows uses the host's supported SSH bootstrap, including during offline repacks.
    if (!rawOpts.windowsProfile && !rawOpts.preserveOfficialBootstrap && fs.existsSync(sshBootstrapPath)) {
      const rawBootstrap = fs.readFileSync(sshBootstrapPath, 'utf8');
      const injectedBootstrap = injectSshBootstrapSource(rawBootstrap);
      if (!validateSyntax(injectedBootstrap, 'dist/remote/bootstrapScript.js')) {
        throw new Error('Syntax validation failed for injected dist/remote/bootstrapScript.js');
      }
      if (!validateSyntax(cleanSshBootstrapSource(injectedBootstrap), 'dist/remote/bootstrapScript.js (cleaned)')) {
        throw new Error('Syntax validation failed for round-trip cleaned dist/remote/bootstrapScript.js');
      }
      fs.writeFileSync(sshBootstrapPath, injectedBootstrap, 'utf8');
    }

    const remoteManagerPath = path.join(workDir, 'dist', 'remote', 'remoteManager.js');
    if (fs.existsSync(remoteManagerPath)) {
      const rawManager = fs.readFileSync(remoteManagerPath, 'utf8');
      const injectedManager = injectRemoteManagerSource(rawManager);
      if (!validateSyntax(injectedManager, 'dist/remote/remoteManager.js')) {
        throw new Error('Syntax validation failed for injected dist/remote/remoteManager.js');
      }
      if (!validateSyntax(cleanRemoteManagerSource(injectedManager), 'dist/remote/remoteManager.js (cleaned)')) {
        throw new Error('Syntax validation failed for round-trip cleaned dist/remote/remoteManager.js');
      }
      fs.writeFileSync(remoteManagerPath, injectedManager, 'utf8');
    }

    // 2.6 Module-boundary wrapper for dist/updater.js (disables Squirrel.Mac & hands over to hakimi-updater)
    const updaterPath = path.join(workDir, 'dist', 'updater.js');
    if (fs.existsSync(updaterPath)) {
      const rawUpdater = fs.readFileSync(updaterPath, 'utf8');
      const origBackupPath = path.join(workDir, 'dist', 'updater.orig.js');
      if (!isUpdaterWrappedSource(rawUpdater) && !fs.existsSync(origBackupPath)) {
        fs.writeFileSync(origBackupPath, rawUpdater, 'utf8');
      }
      const wrappedUpdater = generateUpdaterWrapperSource();
      if (!validateSyntax(wrappedUpdater, 'dist/updater.js')) {
        throw new Error('Syntax validation failed for wrapped dist/updater.js');
      }
      fs.writeFileSync(updaterPath, wrappedUpdater, 'utf8');
    }

    // 2.7 Optional self-retiring guard for upstream WebContentsView teardown audio-state-changed crash
    const wcvRegistryPath = path.join(workDir, 'dist', 'wcvBrowserRegistry.js');
    if (fs.existsSync(wcvRegistryPath)) {
      const rawWcvRegistry = fs.readFileSync(wcvRegistryPath, 'utf8');
      const patchedWcvRegistry = patchWcvBrowserRegistrySource(rawWcvRegistry);
      if (patchedWcvRegistry !== rawWcvRegistry && validateSyntax(patchedWcvRegistry, 'dist/wcvBrowserRegistry.js')) {
        fs.writeFileSync(wcvRegistryPath, patchedWcvRegistry, 'utf8');
      }
    }

    // 3. Copy payload files into workDir/dist (using Buffer read/write so virtual app.asar sources work reliably)
    if (rawOpts.windowsProfile && rawOpts.windowsToolSeal) {
      const sealFile = path.join(workDir,'dist','hakimi-win-tools.json');
      fs.writeFileSync(sealFile,JSON.stringify(rawOpts.windowsToolSeal),{flag:'wx'});
    }
    const payloadFiles = rawOpts.windowsProfile === true ? WINDOWS_PAYLOAD_FILES : PAYLOAD_FILES;
    for (const rel of payloadFiles) {
      const srcFile = path.join(payloadDistDir, rel);
      if (!fs.existsSync(srcFile)) {
        throw new Error(`Missing payload file: ${srcFile}`);
      }
      const destFile = path.join(workDir, 'dist', rel);
      fs.mkdirSync(path.dirname(destFile), { recursive: true });
      const buf = fs.readFileSync(srcFile);
      fs.writeFileSync(destFile, buf);

      if (rel.endsWith('.js')) {
        const jsCode = buf.toString('utf8');
        const cleanJs = jsCode.startsWith('#!') ? '//' + jsCode.slice(2) : jsCode;
        if (!validateSyntax(cleanJs, `dist/${rel}`)) {
          throw new Error(`Syntax validation failed for payload file: dist/${rel}`);
        }
      }
    }

    // 3.5 Optional custom Dock icon (512x512 PNG at app.asar root)
    if (rawOpts.iconPng) {
      const customIconPath = path.resolve(String(rawOpts.iconPng));
      if (!fs.existsSync(customIconPath) || !fs.statSync(customIconPath).isFile()) {
        throw new Error(`Custom icon PNG not found: ${rawOpts.iconPng}`);
      }
      const destIconPng = path.join(workDir, 'icon.png');
      fs.writeFileSync(destIconPng, fs.readFileSync(customIconPath));
      fs.chmodSync(destIconPng, 0o644);
    }

    // 4. Repack ASAR while dynamically preserving source unpacked entries without duplicating .unpacked
    const unpackedFiles = collectUnpackedFiles(srcAsar);
    const executableFiles = process.platform === 'win32'
      ? new Set([...collectAsarEntries(readAsarHeader(srcAsar).header).files]
        .filter(([,node]) => node.executable).map(([file]) => file))
      : undefined;
    builtinAsar.createPackageWithOptions(workDir, destAsar, {
      executableFiles,
      unpack: (rel) => unpackedFiles.has(rel),
      skipUnpackedWrite: true,
    });

    verifyHeaderMetadataPreserved(srcAsar, destAsar);

    const inspect = inspectDiskModules(destAsar);
    if (rawOpts.windowsProfile && inspect.sshSupported) {
      const entry = 'dist/remote/bootstrapScript.js';
      if (!inspect.sshReady || !inspect.sshBootstrapUntagged ||
          !builtinAsar.extractFile(srcAsar,entry).equals(builtinAsar.extractFile(destAsar,entry))) {
        const error = new Error('Windows SSH requires the original bootstrap and local session tracking');
        error.code = 'INCOMPATIBLE_ASAR';
        throw error;
      }
    }
    if (
      !inspect.found ||
      !inspect.meterReady ||
      !inspect.markdownFixReady ||
      !inspect.chineseReady ||
      inspect.chineseStatus !== 'ready' ||
      (inspect.updaterSupported && !inspect.updaterReady) ||
      (inspect.sleepBlockerSupported && !inspect.sleepBlockerReady)
    ) {
      throw new Error(`Packed ASAR failed inspectDiskModules check: ${JSON.stringify(inspect)}`);
    }

    const sha256 = computeAsarHeaderSha256(destAsar);
    if (rawOpts.hashOut) {
      const hashOutPath = path.resolve(rawOpts.hashOut);
      fs.mkdirSync(path.dirname(hashOutPath), { recursive: true });
      fs.writeFileSync(hashOutPath, `${sha256}\n`, 'utf8');
    }

    let configPath = null;
    if (!skipConfig) {
      configPath = getModulesConfigPath();
      const cfgExists = fs.existsSync(configPath);
      const cfg = cfgExists
        ? loadModulesConfig()
        : JSON.parse(JSON.stringify(DEFAULT_CONFIG));

      let dirty = !cfgExists || forceConfig;
      if (!cfgExists || forceConfig || hasExplicitLang) {
        cfg.modules.chinese.language = normalizeClientLanguage(clientLang);
        cfg.modules.chinese.enabled = cfg.modules.chinese.language !== 'en';
        dirty = true;
      }
      if (dirty) {
        cfg.modules.chinese.lastUpdated = new Date().toISOString();
        saveModulesConfig(cfg);
      }
    }

    return {
      ok: true,
      destAsar,
      sha256,
      inspect,
      configPath,
    };
  } finally {
    if (rawOpts.stateDir) {
      if (prevEnvStateDir === undefined) delete process.env.AG_METER_STATE_DIR;
      else process.env.AG_METER_STATE_DIR = prevEnvStateDir;
    }
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}

module.exports = {
  PAYLOAD_FILES,
  WINDOWS_PAYLOAD_FILES,
  packHakimiAsar,
  verifyHeaderMetadataPreserved,
};
