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
function transcriptModel(event) {
  const cm = event.chatModel || {};
  const field = (...args) => args.find(value => typeof value === 'string' && value.trim())?.trim() || '';
  const fields = require('./meter-core').windowsModelFields(event);
  const exact = field(fields.modelSourceId,fields.modelAliasId);
  const model = field(cm.modelDisplayName,event.modelLabel,cm.model,cm.responseModel,event.model,exact);
  const effort = field(cm.effort,cm.thinkingEffort,cm.reasoningEffort,event.effort,event.thinkingEffort,event.reasoningEffort);
  const info = require('./meter-core').groupModelProduct({modelId:exact || model,label:model,effort});
  return {
    model,
    metadata:{...fields,...(info.effort ? {effort:info.effort} : {}),...(exact ? {modelExactId:exact} : {})},
    signature:[info.productKey,info.effort || effort.toLowerCase(),exact.toLowerCase()]
  };
}
function compatibleModels(a,b) {
  const {groupModelProduct,normalizeModelId} = require('./meter-core');
  const value = x => String(x || '').trim().toLowerCase();
  const rawA = value(a.modelSourceId), rawB = value(b.modelSourceId);
  if (rawA && rawB && rawA !== rawB) return false;
  const exact = row => row.modelIdFromLabel && !row.modelSourceId && !row.modelAliasId
    ? '' : value(row.modelExactId);
  const exactA = exact(a), exactB = exact(b);
  const ids = (item,raw,canonical) => [raw,canonical,value(item.modelAliasId)].filter(Boolean);
  const idsA = ids(a,rawA,exactA), idsB = ids(b,rawB,exactB);
  if (idsA.length && idsB.length && !idsA.some(id => idsB.includes(id))) return false;
  const product = entry => groupModelProduct({
    modelId:entry.modelExactId || entry.modelKey || entry.model,
    label:entry.modelLabel || entry.model,
    effort:entry.effort
  });
  const left = product(a), right = product(b);
  if (left.effort && right.effort && left.effort !== right.effort) return false;
  if (idsA.length && idsB.length) return true;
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
  if (remote.modelSourceId || remote.modelAliasId || (!local.modelSourceId && !local.modelAliasId)) {
    for (const id of ['modelSourceId','modelAliasId','modelExactId']) {
      if (remote[id]) combined[id] = remote[id];
    }
    if (combined.modelSourceId || combined.modelAliasId) delete combined.modelIdFromLabel;
  }
  for (const key of ['modelLabel','effort','durationSec','streamingSec','ttftSec','tps','origin']) {
    if (remote[key] != null) combined[key] = remote[key];
  }
  copyMeasurement(combined, compare(remote,local)>0 ? remote : local);
  return combined;
}
// Host aliases share a snapshot. Fold their live receipts with the same
// identity rules before quota accounting and before the post-sync overlay.
function uniqueRemoteCalls(calls, hosts) {
  const installations = new Map();
  for (const host of hosts) {
    const id = typeof host?.installationId === 'string' ? host.installationId.trim() : '';
    if (id && host.hostId) installations.set(host.hostId,id);
  }
  if (installations.size < 2) return calls;
  const groups = new Map();
  const result = calls.slice();
  const consumed = new Set();
  for (const [index,call] of calls.entries()) {
    const installation = installations.get(call?.remoteHostId);
    const email = String(call?.accountEmail || '').trim().toLowerCase();
    if (!installation || !email || !call.callId || !call.cascadeId ||
        call.status !== 'final' || call.isHydratedBackfill) continue;
    const key = JSON.stringify([installation,email,call.cascadeId,call.callId]);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(index);
  }
  const time = call => Date.parse(call.created_at) || Number(call.timestamp) || 0;
  const precision = call => call.modelSourceId ? 3 :
    call.modelAliasId || (call.modelExactId && !call.modelIdFromLabel) ? 2 : 1;
  // Compare stronger evidence first. A label-only correction must not erase
  // either a raw ID or an explicit alias and connect two conflicting IDs.
  const order = (a,b) => precision(b)-precision(a) || compare(b,a) ||
    String(a.remoteHostId).localeCompare(String(b.remoteHostId));
  for (const indices of groups.values()) {
    if (indices.length===1) continue;
    const clusters=[];
    for (const index of indices.sort((a,b)=>order(calls[a],calls[b]))) {
      const call = calls[index];
      const cluster = clusters
        .filter(c=>!c.hosts.has(call.remoteHostId) && compatibleModels(result[c.index],call))
        .sort((a,b)=>b.hosts.size-a.hosts.size || order(result[a.index],result[b.index]))[0];
      if (!cluster) {
        clusters.push({index,hosts:new Set([call.remoteHostId])});
        continue;
      }
      const previous = result[cluster.index];
      const merged = {...previous};
      if (compare(call,previous)>0) {
        copyMeasurement(merged,call);
        for (const field of ['durationSec','streamingSec','ttftSec','tps','origin','isEstimated']) {
          if (call[field]!=null) merged[field]=call[field];
        }
      }
      if (time(call)>0 && (!time(previous) || time(call)<time(previous))) {
        for (const field of ['created_at','timestamp','date']) merged[field]=call[field];
      }
      if (!merged.effort && call.effort) merged.effort=call.effort;
      if (!merged.modelAliasId && call.modelAliasId) merged.modelAliasId=call.modelAliasId;
      result[cluster.index]=merged;
      cluster.hosts.add(call.remoteHostId);
      consumed.add(index);
    }
  }
  return result.filter((_,index)=>!consumed.has(index));
}

function digest(value) {
  return require('node:crypto').createHash('sha256').update(value).digest('hex');
}
function hasContribution(day, row) {
  return !!day && day.total >= row.tot && day.input >= row.inp &&
    day.output >= row.outp && day.cache >= row.cap && day.steps >= 1;
}
function deduct(map, row) {
  const day = map[row.dateKey];
  if (!hasContribution(day,row)) return false;
  if (day.total === row.tot && day.steps === 1) delete map[row.dateKey];
  else map[row.dateKey] = {
    ...day,total:day.total-row.tot,input:day.input-row.inp,
    output:day.output-row.outp,cache:day.cache-row.cap,steps:day.steps-1
  };
  return true;
}
function credit(map,row) {
  const day = map[row.dateKey] || {total:0,input:0,output:0,cache:0,steps:0};
  map[row.dateKey] = {
    ...day,total:day.total+row.tot,input:day.input+row.inp,
    output:day.output+row.outp,cache:day.cache+row.cap,steps:day.steps+1
  };
}

// Only explicit response IDs can prove that a correction moved between days.
// The V2 index contains no messages, paths, account names or raw identifiers.
function desktopArchive(v2, legacyDaily) {
  const stored = v2.windowsDesktopUsage?.version === 1 ? v2.windowsDesktopUsage : null;
  const beforeV1 = digest(JSON.stringify(legacyDaily));
  const desktop = {...v2.dailyMapBySource?.desktop};
  const all = v2.dailyMapBySource?.all;
  // If the process stopped after the atomic V2 write, use its committed local
  // totals only when the older V1 still matches the exact pre-write image.
  const interrupted = all && stored?.beforeV1 === beforeV1 && digest(JSON.stringify(all)) !== beforeV1;
  const legacy = {...(interrupted ? all : legacyDaily)};
  const receipts = Object.create(null);
  const unvisited = new Map();
  const available = {...desktop};
  const index = {version:1,beforeV1,receipts};
  let changed = !stored || !!interrupted;
  for (const [key,values] of Object.entries(stored?.receipts || {})) {
    if (!/^[a-f0-9]{64}$/.test(key) || !Array.isArray(values) || values.length !== 4) continue;
    const [dateKey,inp,outp,cap] = values;
    if (!/^\d{4}-\d\d-\d\d$/.test(dateKey) ||
        ![inp,outp,cap].every(n => Number.isSafeInteger(n) && n >= 0)) continue;
    const row = {dateKey,inp,outp,cap,tot:inp+outp+cap};
    if (row.tot && deduct(available,row)) {
      receipts[key] = values;
      unvisited.set(key,row);
    }
  }
  function select(rec) {
    if (/transcript\.jsonl#/i.test(rec.eventId)) return rec;
    const key = digest(rec.eventId);
    const old = receipts[key];
    unvisited.delete(key);
    if (old) {
      const [dateKey,inp,outp,cap] = old;
      const prior = {dateKey,inp,outp,cap,tot:inp+outp+cap};
      if (prior.outp > rec.outp || (prior.outp === rec.outp && prior.tot > rec.tot)) return prior;
      if (dateKey === rec.dateKey && inp === rec.inp && outp === rec.outp && cap === rec.cap) return rec;
      // Replace the known contribution in the baseline before computing the
      // residual. A same-day correction must not consume unrelated history.
      if (deduct(legacy,prior)) credit(legacy,rec);
      if (dateKey !== rec.dateKey) deduct(desktop,prior);
    }
    receipts[key] = [rec.dateKey,rec.inp,rec.outp,rec.cap];
    changed = true;
    return rec;
  }
  function retainMissing(scanned) {
    // Entirely missing days already fall back to their archived total. A
    // partial directory scan must not demote absent receipts to anonymous V1.
    for (const row of unvisited.values()) {
      if (Object.hasOwn(scanned,row.dateKey)) credit(scanned,row);
    }
  }
  return {desktop,legacy,index,select,retainMissing,get changed() {return changed;}};
}
module.exports = {total,compare,copyMeasurement,transcriptModel,compatibleModels,keyPrefix,remoteKey,mergeSharedReceipt,uniqueRemoteCalls,desktopArchive};
