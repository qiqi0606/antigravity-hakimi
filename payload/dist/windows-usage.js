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
module.exports = {total,compare,copyMeasurement};
