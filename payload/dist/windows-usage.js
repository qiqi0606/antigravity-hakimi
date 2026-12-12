'use strict';

// Treat token counts as one measurement, independent of account, model and
// timestamp metadata. The live parser reports components without totalTokens.
const fields = ['inputTokens','outputTokens','cacheReadTokens','cacheTokens','thinkingTokens','responseTokens'];
function tokens(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
function total(entry) {
  if (entry.inputTokens == null && entry.outputTokens == null &&
      entry.cacheReadTokens == null && entry.cacheTokens == null) return tokens(entry.totalTokens);
  return tokens(entry.inputTokens) + tokens(entry.outputTokens) + tokens(entry.cacheReadTokens ?? entry.cacheTokens);
}
function compare(next, previous) {
  return tokens(next.outputTokens) - tokens(previous.outputTokens) || total(next) - total(previous);
}
function copyMeasurement(target, source) {
  for (const key of fields) {
    if (source[key] == null) delete target[key];
    else target[key] = source[key];
  }
  target.totalTokens = total(source);
}
function compatibleModels(a,b) {
  const {groupModelProduct,normalizeModelId} = require('./meter-core');
  const value = x => String(x || '').trim().toLowerCase();
  const exactA = value(a.modelExactId), exactB = value(b.modelExactId);
  if (exactA && exactB && exactA !== exactB) return false;
  const product = entry => groupModelProduct({
    modelId:entry.modelExactId || entry.modelKey || entry.model,
    label:entry.modelLabel || entry.model,
    effort:entry.effort
  });
  const left = product(a), right = product(b);
  if (left.effort && right.effort && left.effort !== right.effort) return false;
  if (exactA && exactB) return true;
  const modelA = value(a.model || a.modelLabel || a.modelKey || exactA);
  const modelB = value(b.model || b.modelLabel || b.modelKey || exactB);
  if (!modelA || !modelB) return false;
  if (left.productKey === right.productKey) return true;
  const family = normalizeModelId(modelA);
  if (family && family === normalizeModelId(modelB)) return true;
  const compact = name => name.replace(/[^\p{L}\p{N}]+/gu,'');
  return !!compact(modelA) && compact(modelA) === compact(modelB);
}
// A remote and a local response may use the same host-supplied identifier.
// Keep the original callId for matching while isolating their ledger keys.
const keyPrefix = '@windows-ssh:';
function remoteKey(hostId, callId) {
  return keyPrefix + require('node:crypto').createHash('sha256')
    .update(JSON.stringify([hostId,callId])).digest('hex');
}
function mergeSharedReceipt(local, remote) {
  if (!local?.desktopTranscript || local.remoteHostId || local.source !== 'desktop' ||
      remote?.source !== 'ssh' || !remote.remoteHostId || !remote.accountEmail ||
      local.callId !== remote.callId || !local.cascadeId || local.cascadeId !== remote.cascadeId ||
      local.status !== 'final' || remote.status !== 'final' || local.isHydratedBackfill || remote.isHydratedBackfill ||
      (local.accountEmail && local.accountEmail !== remote.accountEmail) || !compatibleModels(local,remote)) return null;
  // The exact response ID and shared installation anchor the server timestamp.
  // Never copy the host identity to the local transcript.
  const combined = {...local, accountEmail:remote.accountEmail};
  for (const key of ['modelExactId','modelLabel','effort','durationSec','streamingSec','ttftSec','tps','origin']) {
    if (remote[key] != null) combined[key] = remote[key];
  }
  copyMeasurement(combined, compare(remote,local)>0 ? remote : local);
  return combined;
}
module.exports = {total,compare,copyMeasurement,compatibleModels,keyPrefix,remoteKey,mergeSharedReceipt};
