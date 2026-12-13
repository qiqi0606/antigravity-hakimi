'use strict';

// Only project the fields owned by the UI. Never forward the original IPC
// object to a collector. Its non-UI callers also accept paths and accounts.
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.length <= 1024;
const scalar = value => typeof value === 'number' && Number.isFinite(value);
function strings(source, names) {
  const result = {};
  for (const field of names) if (text(source?.[field])) result[field] = source[field];
  return result;
}

function uiProjection(raw, remote = false) {
  const ui = {};
  if (!record(raw)) return ui;
  const bools = ['quotaShow5h','quotaMinimized','showArchiveButton','showPinButton'];
  // The SSH display choice is an independent boolean. A remote view cannot
  // read or change a local window's visibility flag, account or calibration.
  if (remote) bools.push('sshQuotaShareEnabled');
  else bools.push('quotaLocalShareEnabled','officialOnlyUpgradeNotice');
  for (const key of bools) if (typeof raw[key] === 'boolean') ui[key] = raw[key];
  for (const [key, values] of Object.entries({
    panelLanguage:['zh-CN','zh-TW','en'],
    savedHeatView:['daily','weekly','monthly','yearly','cum'],
    quotaDisplayMode:['used','remaining'],
    themeMode:['auto','light','dark'],
    contextTab:['session','speed','settings'],
    heatPreset:['purple','yellow','green','blue','red']
  })) if (values.includes(raw[key])) ui[key] = raw[key];
  // A flat setting per swatch lets the collector merge edits across windows.
  // An empty string explicitly restores the default for that one swatch.
  for (const key of ['panelBg','ringUsed','ringTrack','contextText','speedText','cacheText',
    'tokenTotal','tokenAccent','heatLow','heatHigh','heatLvl0','heatLvl1','heatLvl2','heatLvl3','heatLvl4']) {
    const name = 'color_' + key;
    const value = raw[name];
    if (value === '' || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))) ui[name] = value;
  }
  if (Array.isArray(raw.hiddenModels) && raw.hiddenModels.every(text)) {
    ui.hiddenModels = [...new Set(raw.hiddenModels)];
  }
  const shortcuts = raw.modelShortcuts;
  if (record(shortcuts) && record(shortcuts.actions) && Array.isArray(shortcuts.presets)) {
    ui.modelShortcuts = {
      actions:strings(shortcuts.actions,['effortUp','effortDown','effortCycle','modelNext','modelPrev']),
      presets:shortcuts.presets.filter(record).slice(0,20).map(p =>
        strings(p,['id','modelKey','modelLabel','effortKey','effortLabel','shortcut']))
    };
  }
  return ui;
}

function settingsSnapshot(read, remote) {
  const result = read();
  if (!result?.ok) return {ok:false,error:'无法读取界面设置'};
  const uiPreferences = uiProjection(result.uiPreferences,remote);
  return {
    ok:true, uiPreferences,
    savedHeatView:uiPreferences.savedHeatView,
    panelLanguage:uiPreferences.panelLanguage || 'zh-CN',
    updatedAt:typeof result.updatedAt === 'string' ? result.updatedAt : '',
    recoveredFromCorruption:Boolean(result.recoveredFromCorruption)
  };
}

function saveSettings(write, input, remote) {
  const uiPreferences = uiProjection(input?.uiPreferences,remote);
  const top = uiProjection(strings(input,['panelLanguage','savedHeatView']),remote);
  Object.assign(uiPreferences,top);
  if (!Object.keys(uiPreferences).length) return {ok:false,error:'无有效界面设置'};
  const result = write({uiPreferences},{uiOnly:true});
  if (!result?.ok) return {ok:false,error:'界面设置保存失败'};
  return {ok:true,uiPreferences:uiProjection(result.uiPreferences || uiPreferences,remote)};
}

function groupName(key) {
  if (!text(key) || !key.trim() || Object.hasOwn(Object.prototype,key.trim().toLowerCase()) ||
      ['constructor','prototype','__proto__'].includes(key.trim().toLowerCase())) {
    throw Error('无效配额池标识');
  }
  return key.trim();
}

function quotaInput(raw) {
  const out = {};
  if (!record(raw)) throw Error('无效周期配置');
  if (raw.groupKey != null) out.groupKey = groupName(raw.groupKey);
  if (raw.clearReference === true) out.clearReference = true;
  if (raw.actualPct != null) {
    if (!scalar(raw.actualPct)) throw Error('无效校准百分比');
    out.actualPct = raw.actualPct;
  }
  if (raw.weights != null) {
    if (!record(raw.weights)) throw Error('无效权重');
    out.weights = {};
    for (const key of ['input','output','cacheRead']) {
      if (!Object.hasOwn(raw.weights,key)) continue;
      if (!scalar(raw.weights[key])) throw Error('无效权重');
      out.weights[key] = raw.weights[key];
    }
  }
  if (raw.groups != null) {
    if (!record(raw.groups)) throw Error('无效配额池');
    out.groups = {};
    for (const [key,config] of Object.entries(raw.groups)) {
      const name = groupName(key);
      const value = config?.warnThresholdPct;
      if (value !== null && !scalar(value)) throw Error('无效预警百分比');
      out.groups[name] = {warnThresholdPct:value};
    }
  }
  return out;
}

// Keep the generator metadata contract separate from main-process attribution.
// A renderer cannot set an account, host, storage path or shared-home marker.
function callInput(batch, remote) {
  if (!Array.isArray(batch)) throw Error('无效调用记录');
  const {validWindowsReceiptId} = require('./meter-core');
  return batch.map(raw => {
    if (!record(raw) || !validWindowsReceiptId(raw.callId) ||
        !['final','streaming'].includes(raw.status)) throw Error('无效调用记录');
    const call = strings(raw,['callId','cascadeId','model','modelKey','modelExactId','modelLabel','modelSourceId','modelAliasId',
      'effort','status','date','created_at','origin']);
    if (raw.modelIdFromLabel === true && !call.modelSourceId && !call.modelAliasId) call.modelIdFromLabel = true;
    call.source = remote ? 'ssh' : 'desktop';
    for (const key of ['inputTokens','cacheTokens','cacheReadTokens','outputTokens','thinkingTokens',
      'responseTokens','totalTokens','timestamp','ttftSec','streamingSec','durationSec','tps']) {
      if (scalar(raw[key]) && raw[key] >= 0) call[key] = raw[key];
    }
    if (raw.isHydratedBackfill === true) call.isHydratedBackfill = true;
    if (typeof raw.isEstimated === 'boolean') call.isEstimated = raw.isEstimated;
    return call;
  });
}

module.exports = {uiProjection,settingsSnapshot,saveSettings,quotaInput,callInput};
