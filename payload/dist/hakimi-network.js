'use strict';

const { loadModulesConfig, saveModulesConfig } = require('./modules-config');

const ENV_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'NO_PROXY', 'no_proxy'];
const WINDOWS_ENV_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY'];
const ORIGINAL_ENV = 'HAKIMI_NETWORK_ORIGINAL_ENV';
let active = { enabled: false, url: '' };

const INVALID_PROXY_URL_MSG = '请填写无用户名密码的 HTTP 代理地址，例如 http://127.0.0.1:7897';

function normalizeProxy(config) {
  const raw = config && typeof config === 'object' && !Array.isArray(config) ? config : {};
  const enabled = raw.enabled === true;
  const url = String(raw.url || '').trim();
  let normalizedUrl = '';
  if (url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(INVALID_PROXY_URL_MSG);
    }
    if (parsed.protocol !== 'http:' || parsed.username || parsed.password ||
        parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error(INVALID_PROXY_URL_MSG);
    }
    normalizedUrl = parsed.origin;
  }
  if (enabled && !normalizedUrl) throw new Error('请填写代理服务器地址');
  return { enabled, url: normalizedUrl };
}

function readOriginalEnvSnapshot(env, keys) {
  if (typeof env[ORIGINAL_ENV] === 'string' && env[ORIGINAL_ENV].trim()) {
    try {
      const parsed = JSON.parse(env[ORIGINAL_ENV]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out = {};
        for (const key of keys) {
          // A snapshot from a previous launcher may only use the lower-case
          // spelling. Windows process.env exposes both aliases as one slot.
          const value = keys === WINDOWS_ENV_KEYS ? parsed[key] ?? parsed[key.toLowerCase()] : parsed[key];
          if (typeof value === 'string') out[key] = value;
        }
        return out;
      }
    } catch {}
  }
  return Object.fromEntries(keys.filter(key => env[key] !== undefined).map(key => [key, env[key]]));
}

// Preserve the launcher's environment across app.relaunch and detached cold restarts.
// The snapshot travels only with the process environment, never in saved settings.
function applyProxyEnvironment(config, env = process.env) {
  const windows = process.platform === 'win32' && env === process.env;
  const keys = windows ? WINDOWS_ENV_KEYS : ENV_KEYS;
  if (windows && !config?.enabled && env[ORIGINAL_ENV] === undefined) return;
  const original = readOriginalEnvSnapshot(env, keys);
  for (const key of keys) {
    if (original[key] === undefined) delete env[key];
    else env[key] = original[key];
  }
  delete env[ORIGINAL_ENV];
  if (!config || !config.enabled || !config.url) return;

  env[ORIGINAL_ENV] = JSON.stringify(original);
  for (const key of keys) if (key.toUpperCase() !== 'NO_PROXY') env[key] = config.url;
  const bypass = [...new Set([
    ...(original.NO_PROXY || '').split(','),
    ...(original.no_proxy || '').split(','),
    'localhost', '127.0.0.1', '::1'
  ].filter(Boolean))].join(',');
  env.NO_PROXY = bypass;
  if (!windows) env.no_proxy = bypass;
}

function isIsolatedOrRemoteSession(ses, electronMod) {
  if (!ses || typeof ses !== 'object') return false;
  try {
    const sec = require('./remote/remoteWindowSecurity');
    if (sec && typeof sec.isRemoteSession === 'function' && sec.isRemoteSession(ses)) {
      return true;
    }
  } catch {}
  try {
    const mod = electronMod !== undefined ? electronMod : require('electron');
    const defaultSes = mod && mod.session && mod.session.defaultSession;
    if (defaultSes && ses !== defaultSes) {
      return true;
    }
    // Never guess the default partition during early Windows SSH startup.
    if (!defaultSes && process.platform === 'win32') return true;
  } catch {
    if (process.platform === 'win32') return true;
  }
  return false;
}

function configureProxySession(ses, electronMod) {
  if (!active.enabled || !ses || typeof ses.setProxy !== 'function') return Promise.resolve();
  if (isIsolatedOrRemoteSession(ses, electronMod)) return Promise.resolve();
  return Promise.resolve(ses.setProxy({
    mode: 'fixed_servers',
    proxyRules: active.url,
    proxyBypassRules: '<local>'
  }));
}

function initializeNetwork(electron) {
  try {
    active = normalizeProxy(loadModulesConfig().networkProxy);
    applyProxyEnvironment(active);
    if (active.enabled) {
      const electronMod = electron === undefined ? require('electron') : electron;
      if (electronMod?.app && typeof electronMod.app.whenReady === 'function') {
        Promise.resolve(electronMod.app.whenReady())
          .then(() => configureProxySession(electronMod?.session?.defaultSession, electronMod))
          .catch((err) => {
            try { console.warn('[HakimiNetwork] Failed to configure defaultSession proxy:', err?.message || err); } catch {}
          });
      }
    }
  } catch (err) {
    // Fail-open at Electron entrypoint so corrupted proxy config never bricks app startup.
    active = { enabled: false, url: '' };
    try { applyProxyEnvironment(active); } catch {}
    try { console.warn('[HakimiNetwork] Failed to initialize proxy, falling back to disabled:', err?.message || err); } catch {}
  }
}

function getNetworkSettings() {
  const config = loadModulesConfig().networkProxy;
  return {
    ...config,
    restartRequired: config.enabled !== active.enabled || (config.enabled && config.url !== active.url)
  };
}

function saveNetworkSettings(input) {
  const config = loadModulesConfig();
  config.networkProxy = normalizeProxy(input);
  saveModulesConfig(config);
  return getNetworkSettings();
}

module.exports = {
  normalizeProxy, applyProxyEnvironment, configureProxySession, initializeNetwork,
  getNetworkSettings, saveNetworkSettings
};
