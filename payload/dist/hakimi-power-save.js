'use strict';

const { loadModulesConfig, saveModulesConfig } = require('./modules-config');

const BLOCKER_APP_SUSPENSION = 'prevent-app-suspension';
const BLOCKER_DISPLAY_SLEEP = 'prevent-display-sleep';
const PATCHED_FLAG = '__hakimiSleepBlockerPatched';

let activeBinding = null;

function normalizeSleepBlockerConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    keepDisplayAwake: src.keepDisplayAwake === true,
  };
}

function resolveBlockerType(config) {
  return config && config.keepDisplayAwake === true
    ? BLOCKER_DISPLAY_SLEEP
    : BLOCKER_APP_SUSPENSION;
}

function readStoredConfigSafe() {
  try {
    return normalizeSleepBlockerConfig(loadModulesConfig().sleepBlocker);
  } catch {
    return { keepDisplayAwake: false };
  }
}

function getTrackedInstance(binding = activeBinding) {
  if (!binding) return null;
  if (binding.lastInstance) return binding.lastInstance;
  if (binding.SleepBlockerClass && binding.SleepBlockerClass.instance) {
    return binding.SleepBlockerClass.instance;
  }
  return null;
}

// Track requested state separately from the handles Electron still owns.
// On Windows an interrupted mode change can leave the stronger display
// blocker active. Keep its ID until a later stop or a confirmed expiration.
const windowsRetiring = new WeakMap();
function windowsStarted(psb, id) {
  if (!Number.isInteger(id)) return false;
  if (typeof psb.isStarted !== 'function') return true;
  try { return Boolean(psb.isStarted(id)); } catch { return null; }
}
function windowsActiveType(instance, psb) {
  if (!instance || !psb) return null;
  let active = null;
  if (windowsStarted(psb, instance.currentBlockerId)) {
    active = instance._hakimiBlockerType || BLOCKER_DISPLAY_SLEEP;
  }
  for (const [id, mode] of windowsRetiring.get(instance) || []) {
    if (windowsStarted(psb, id) && (!active || mode === BLOCKER_DISPLAY_SLEEP)) active = mode;
  }
  return active;
}
function applyWindowsBlocker(instance, psb, keep, desired) {
  const retiring = windowsRetiring.get(instance) || new Map();
  const previous = instance.currentBlockerId;
  const live = windowsStarted(psb, previous);
  const before = instance._hakimiBlockerType || BLOCKER_DISPLAY_SLEEP;
  if (!keep || live === false) {
    if (live !== false) retiring.set(previous, before);
    instance.currentBlockerId = null;
    instance._hakimiBlockerType = null;
  }
  // An unavailable status query is not evidence that we need a second handle.
  if (keep && (live === false || (live === true && before !== desired))) {
    let next;
    try { next = psb.start(desired); } catch {}
    if (Number.isInteger(next)) {
      const started = windowsStarted(psb, next);
      // If this is the only handle, an inconclusive first query cannot
      // justify stopping it. A later status read can confirm the same ID.
      if (started === true || (started === null && live === false)) {
        if (live && previous !== next) retiring.set(previous, before);
        retiring.delete(next);
        instance.currentBlockerId = next;
        instance._hakimiBlockerType = desired;
      } else if (started === null && next !== previous) retiring.set(next, desired);
    }
  }
  for (const id of retiring.keys()) {
    if (windowsStarted(psb, id) === false) {
      retiring.delete(id);
      continue;
    }
    try {
      if (psb.stop(id) !== false) retiring.delete(id);
    } catch {}
  }
  if (retiring.size) windowsRetiring.set(instance, retiring);
  else windowsRetiring.delete(instance);
}

function isBlockerActive(instance, powerSaveBlocker) {
  if (!instance) return false;
  if (instance._hakimiWantAwake === true) return true;
  if (instance.currentBlockerId === null || instance.currentBlockerId === undefined) return false;
  if (powerSaveBlocker && typeof powerSaveBlocker.isStarted === 'function') {
    try {
      return Boolean(powerSaveBlocker.isStarted(instance.currentBlockerId));
    } catch {
      return true;
    }
  }
  return true;
}

function applyBlockerState(instance, powerSaveBlocker, keep, config) {
  if (!instance || !powerSaveBlocker || typeof powerSaveBlocker.start !== 'function' || typeof powerSaveBlocker.stop !== 'function') {
    return;
  }
  const wantAwake = Boolean(keep);
  instance._hakimiWantAwake = wantAwake;
  if (process.platform === 'win32') {
    applyWindowsBlocker(instance, powerSaveBlocker, wantAwake, resolveBlockerType(config || readStoredConfigSafe()));
    return;
  }

  if (wantAwake) {
    const desiredType = resolveBlockerType(config || readStoredConfigSafe());
    const hasCurrent = instance.currentBlockerId !== null && instance.currentBlockerId !== undefined;
    const stillStarted =
      hasCurrent &&
      (typeof powerSaveBlocker.isStarted !== 'function' || powerSaveBlocker.isStarted(instance.currentBlockerId));

    if (stillStarted && instance._hakimiBlockerType === desiredType) {
      return;
    }

    const prevId = hasCurrent ? instance.currentBlockerId : null;
    const nextId = powerSaveBlocker.start(desiredType);
    instance.currentBlockerId = nextId;
    instance._hakimiBlockerType = desiredType;
    if (prevId !== null && prevId !== nextId) {
      try {
        powerSaveBlocker.stop(prevId);
      } catch {}
    }
    try {
      console.log(`[HakimiPowerSave] Power save blocker started (${desiredType}):`, nextId);
    } catch {}
  } else {
    if (instance.currentBlockerId !== null && instance.currentBlockerId !== undefined) {
      const prevId = instance.currentBlockerId;
      powerSaveBlocker.stop(prevId);
      try {
        console.log('[HakimiPowerSave] Power save blocker stopped:', prevId);
      } catch {}
      instance.currentBlockerId = null;
    }
    instance._hakimiBlockerType = null;
  }
}

function patchSleepBlocker(SleepBlockerClass, powerSaveBlocker) {
  if (!SleepBlockerClass || !SleepBlockerClass.prototype || !powerSaveBlocker) {
    return false;
  }
  const proto = SleepBlockerClass.prototype;
  if (proto[PATCHED_FLAG]) {
    activeBinding = {
      SleepBlockerClass,
      powerSaveBlocker,
      lastInstance: (activeBinding && activeBinding.SleepBlockerClass === SleepBlockerClass)
        ? activeBinding.lastInstance
        : (SleepBlockerClass.instance || null),
    };
    return true;
  }

  const binding = {
    SleepBlockerClass,
    powerSaveBlocker,
    lastInstance: SleepBlockerClass.instance || null,
  };
  activeBinding = binding;

  proto.shouldKeepComputerAwake = function hakimiShouldKeepComputerAwake(keep) {
    binding.lastInstance = this;
    applyBlockerState(this, powerSaveBlocker, keep, readStoredConfigSafe());
  };
  Object.defineProperty(proto, PATCHED_FLAG, {
    value: true,
    enumerable: false,
    configurable: true,
  });

  // If a singleton already started before patching (e.g. non-standard boot order), reconcile immediately.
  if (SleepBlockerClass.instance && SleepBlockerClass.instance.currentBlockerId !== null && SleepBlockerClass.instance.currentBlockerId !== undefined) {
    binding.lastInstance = SleepBlockerClass.instance;
    applyBlockerState(SleepBlockerClass.instance, powerSaveBlocker, true, readStoredConfigSafe());
  }

  return true;
}

function syncActiveSleepBlocker(config = readStoredConfigSafe()) {
  if (!activeBinding) return false;
  const instance = getTrackedInstance(activeBinding);
  if (!instance) return false;
  if (process.platform === 'win32') {
    if (typeof instance._hakimiWantAwake !== 'boolean') return false;
    applyBlockerState(instance, activeBinding.powerSaveBlocker, instance._hakimiWantAwake, config);
    return windowsActiveType(instance, activeBinding.powerSaveBlocker) !== null;
  }
  if (!isBlockerActive(instance, activeBinding.powerSaveBlocker)) return false;
  applyBlockerState(instance, activeBinding.powerSaveBlocker, true, config);
  return true;
}

function getSleepBlockerSettings() {
  const stored = readStoredConfigSafe();
  const mode = resolveBlockerType(stored);
  const patched = Boolean(activeBinding);
  const instance = getTrackedInstance(activeBinding);
  const activeBlockerType = process.platform === 'win32'
    ? windowsActiveType(instance, activeBinding?.powerSaveBlocker)
    : (patched && isBlockerActive(instance, activeBinding?.powerSaveBlocker)
      ? (instance._hakimiBlockerType || mode) : null);
  const nativeKeepAwakeActive = activeBlockerType !== null;
  return {
    keepDisplayAwake: stored.keepDisplayAwake,
    mode,
    nativeKeepAwakeActive,
    activeBlockerType,
    patched,
    ...(process.platform === 'win32' && !nativeKeepAwakeActive &&
      (instance?._hakimiWantAwake === true || windowsRetiring.has(instance)) ? {powerStateUnconfirmed:true} : {}),
  };
}

function saveSleepBlockerSettings(input) {
  const next = normalizeSleepBlockerConfig(input);
  const cfg = loadModulesConfig();
  cfg.sleepBlocker = next;
  saveModulesConfig(cfg);
  syncActiveSleepBlocker(next);
  return getSleepBlockerSettings();
}

function resetSleepBlockerBindingForTest() {
  activeBinding = null;
}

module.exports = {
  BLOCKER_APP_SUSPENSION,
  BLOCKER_DISPLAY_SLEEP,
  normalizeSleepBlockerConfig,
  resolveBlockerType,
  patchSleepBlocker,
  syncActiveSleepBlocker,
  getSleepBlockerSettings,
  saveSleepBlockerSettings,
  resetSleepBlockerBindingForTest,
};
