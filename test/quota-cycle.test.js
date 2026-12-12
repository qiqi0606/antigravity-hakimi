'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const {
  DEFAULT_QUOTA_SHARE_WEIGHTS,
  pickPrimaryCycleBucket,
  computeWeightedTokens,
  deduplicateCycleCalls,
  loadQuotaCycleStore,
  saveQuotaCycleStore,
  reconcileAccountQuotaCycles,
  buildQuotaCycleSummary,
  formatQuotaCycleReport,
  updateAccountQuotaShareConfig,
  manualResetAccountQuotaCycle,
} = require('../payload/dist/meter-quota-cycle');

const {
  recordModelCalls,
  loadPricingLedger,
  collectTokenHistoryAsync,
  fetchUserStatusFromHost,
  scheduleQuotaBaselineRefresh,
  QUOTA_FORCE_REFRESH_MIN_INTERVAL_MS,
  saveQuotaCycleConfig,
  resetQuotaCycleManual,
  calibrateQuotaCycleGroup,
} = require('../payload/dist/meter-collector');

const {
  handleRecordCalls,
  handleQuotaCycleSaveConfig,
  handleQuotaCycleReset,
  handleQuotaCycleCalibrate,
} = require('../payload/dist/meter-main');

const ROOT = path.resolve(__dirname, '..');

test('pickPrimaryCycleBucket selects weekly/non-5h primary bucket and ignores 5h and disabled buckets', () => {
  const mixed = pickPrimaryCycleBucket({
    displayName: 'Gemini Models',
    buckets: [
      { window: '5h', remainingFraction: 0.2, resetTime: '2026-12-03T12:00:00Z' },
      { window: 'weekly', remainingFraction: 0.62, resetTime: '2026-12-08T00:00:00Z' },
      { window: 'daily', remainingFraction: 0.1, disabled: true },
    ],
  });
  assert.equal(mixed.windowKind, 'weekly');
  assert.equal(mixed.bucket.remainingFraction, 0.62);

  const only5h = pickPrimaryCycleBucket({
    displayName: 'Short Pool',
    buckets: [{ window: '5h', remainingFraction: 0.5, resetTime: '2026-12-03T12:00:00Z' }],
  });
  assert.equal(only5h, null);

  const dailyOnly = pickPrimaryCycleBucket({
    displayName: 'Daily Pool',
    buckets: [{ window: 'daily', remainingFraction: 0.75, resetTime: '2026-12-04T00:00:00Z' }],
  });
  assert.equal(dailyOnly.windowKind, 'daily');
  assert.equal(dailyOnly.bucket.remainingFraction, 0.75);
});

test('reconcileAccountQuotaCycles handles natural reset, resetTime shift, sudden Google rebound, and jitter suppression', () => {
  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  const email = 'carpool@example.com';
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  const r1 = '2026-12-08T00:00:00Z';

  // 1. Initial observation with full quota and no resetTime yet
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: null }] },
  ], { now: t0 });
  const initEntry = store.accounts[email].groups['gemini-models'];
  assert.equal(initEntry.resetReason, 'initial');
  assert.equal(initEntry.startedAt, t0);
  const firstCycleId = initEntry.cycleId;

  // 2. First usage anchors resetTime (null -> concrete ISO): must NOT false-trigger reset
  const t1 = Date.parse('2026-12-01T10:05:00Z');
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.92, resetTime: r1 }] },
  ], { now: t1 });
  assert.equal(store.accounts[email].groups['gemini-models'].cycleId, firstCycleId);
  assert.equal(store.accounts[email].groups['gemini-models'].lastResetTime, r1);

  // 3. Small clock jitter (<= 10m) and minor cache fluctuation (+0.02): must NOT reset
  const t2 = Date.parse('2026-12-02T12:00:00Z');
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.94, resetTime: '2026-12-08T00:04:00Z' }] },
  ], { now: t2 });
  assert.equal(store.accounts[email].groups['gemini-models'].cycleId, firstCycleId);

  // 4. Normal consumption down to 0.35
  const t3 = Date.parse('2026-12-03T12:00:00Z');
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.35, resetTime: r1 }] },
  ], { now: t3 });
  assert.equal(store.accounts[email].groups['gemini-models'].cycleId, firstCycleId);

  // 5. Sudden Google mid-cycle rebound (same resetTime, remaining jumps 0.35 -> 1.0): MUST reset!
  const t4 = Date.parse('2026-12-04T09:00:00Z');
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: r1 }] },
  ], { now: t4 });
  const afterRebound = store.accounts[email].groups['gemini-models'];
  assert.notEqual(afterRebound.cycleId, firstCycleId);
  assert.equal(afterRebound.resetReason, 'fraction_rebounded');
  assert.equal(afterRebound.startedAt, t4);
  assert.equal(afterRebound.cycleStartRemainingFraction, 1.0);
  assert.equal(afterRebound.previousCycles.length, 1);

  // 6. Modest usage (1.0 -> 0.94) then sudden full top-up (0.94 -> 1.0) also resets
  const t5 = Date.parse('2026-12-04T15:00:00Z');
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.94, resetTime: r1 }] },
  ], { now: t5 });
  const c2 = store.accounts[email].groups['gemini-models'].cycleId;
  const t6 = Date.parse('2026-12-04T18:00:00Z');
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: r1 }] },
  ], { now: t6 });
  assert.notEqual(store.accounts[email].groups['gemini-models'].cycleId, c2);
  assert.equal(store.accounts[email].groups['gemini-models'].resetReason, 'fraction_rebounded');

  // 7. resetTime shifts by > 10 minutes before deadline
  const t7 = Date.parse('2026-12-05T10:00:00Z');
  const r2 = '2026-12-10T00:00:00Z';
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.98, resetTime: r2 }] },
  ], { now: t7 });
  assert.equal(store.accounts[email].groups['gemini-models'].resetReason, 'reset_time_shifted');
  assert.equal(store.accounts[email].groups['gemini-models'].startedAt, t7);

  // 8. Natural expiry: now passes r2 by 3 hours -> startedAt aligns to r2 so morning CLI calls after reset count
  const t8 = Date.parse('2026-12-10T03:00:00Z');
  const r3 = '2026-12-17T00:00:00Z';
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.97, resetTime: r3 }] },
  ], { now: t8 });
  const afterNatural = store.accounts[email].groups['gemini-models'];
  assert.equal(afterNatural.resetReason, 'natural_reset');
  assert.equal(afterNatural.startedAt, Date.parse(r2));
  assert.equal(afterNatural.lastResetTime, r3);
});

test('weighted tokens, multi-account isolation, estimation alerts, calibration, and report formatting', () => {
  // Default formula: input*1 + output*4 + cacheRead*0.1 (thinking is part of output, never double-counted)
  assert.equal(computeWeightedTokens(1_000_000, 500_000, 10_000_000, DEFAULT_QUOTA_SHARE_WEIGHTS), 4_000_000);

  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  const emailA = 'alice@example.com';
  const emailB = 'bob@example.com';
  const startMs = Date.parse('2026-12-01T00:00:00Z');
  const resetIso = '2026-12-08T00:00:00Z';
  const quotaGroups = [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.60, resetTime: resetIso }] },
    { displayName: 'Claude & GPT Models', buckets: [{ window: 'weekly', remainingFraction: 0.90, resetTime: resetIso }] },
  ];

  // Init at 1.0 then drop to 0.60
  reconcileAccountQuotaCycles(store, emailA, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
    { displayName: 'Claude & GPT Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: startMs });
  reconcileAccountQuotaCycles(store, emailA, quotaGroups, { now: startMs + 3600_000 });

  // Configure 100M reference and 45% warn threshold for Gemini Models
  updateAccountQuotaShareConfig(store, emailA, {
    groups: {
      'gemini-models': { referenceWeightedTokens: 100_000_000, warnThresholdPct: 45 },
    },
  });

  const calls = [
    // Before cycle start -> excluded
    {
      callId: 'call_before',
      accountEmail: emailA,
      model: 'Gemini 4 Neon (High)',
      inputTokens: 10_000_000,
      outputTokens: 2_000_000,
      cacheReadTokens: 0,
      timestamp: startMs - 60_000,
    },
    // Different account -> excluded
    {
      callId: 'call_other_acc',
      accountEmail: emailB,
      model: 'Gemini 4 Neon (High)',
      inputTokens: 20_000_000,
      outputTokens: 5_000_000,
      cacheReadTokens: 0,
      timestamp: startMs + 10_000,
    },
    // Unassigned SSH remote call (no accountEmail) -> strictly excluded even if legacy fallback were on
    {
      callId: 'call_ssh_unassigned',
      remoteHostId: 'devbox-unassigned',
      model: 'Gemini 4 Neon (High)',
      inputTokens: 30_000_000,
      outputTokens: 5_000_000,
      cacheReadTokens: 0,
      timestamp: startMs + 12_000,
    },
    // Different-account SSH remote call -> strictly excluded
    {
      callId: 'call_ssh_other_acc',
      accountEmail: emailB,
      remoteHostId: 'devbox-other',
      model: 'Gemini 4 Neon (High)',
      inputTokens: 25_000_000,
      outputTokens: 5_000_000,
      cacheReadTokens: 0,
      timestamp: startMs + 13_000,
    },
    // Same-account SSH remote call from this machine: 4M + 2M*4 = 12M weighted -> included under bySource.ssh
    {
      callId: 'call_ssh',
      accountEmail: emailA,
      remoteHostId: 'devbox-1',
      model: 'Gemini 4 Neon (High)',
      inputTokens: 4_000_000,
      outputTokens: 2_000_000,
      cacheReadTokens: 0,
      timestamp: startMs + 15_000,
    },
    // Valid Gemini Neon call: 20M + 5M*4 + 20M*0.1 = 42M weighted
    {
      callId: 'call_valid_neon',
      accountEmail: emailA,
      model: 'Gemini 4 Neon (High)',
      inputTokens: 20_000_000,
      outputTokens: 5_000_000,
      thinkingTokens: 3_000_000,
      cacheReadTokens: 20_000_000,
      timestamp: startMs + 60_000,
    },
    // Valid Gemini Carbon call: 2M + 1M*4 + 0 = 6M weighted -> total 60M (desktop 42M + cli 6M + ssh 12M) = 60% >= 45% danger!
    {
      callId: 'call_valid_carbon',
      accountEmail: emailA,
      source: 'cli',
      model: 'Gemini 4 Carbon (Medium)',
      inputTokens: 2_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 0,
      timestamp: startMs + 120_000,
    },
    // Valid Claude call: 1M + 0.5M*4 = 3M weighted
    {
      callId: 'call_valid_claude',
      accountEmail: emailA,
      model: 'Claude Opus 5.5',
      inputTokens: 1_000_000,
      outputTokens: 500_000,
      cacheReadTokens: 0,
      timestamp: startMs + 180_000,
    },
  ];

  const summary = buildQuotaCycleSummary({
    accountEmail: emailA,
    tierName: 'Google AI Ultra 20x',
    quotaGroups,
    calls,
    store,
    now: startMs + 3600_000,
  });

  assert.equal(summary.ready, true);
  assert.equal(summary.groups.length, 2);

  const gemini = summary.groups.find((g) => g.groupKey === 'gemini-models');
  assert.equal(gemini.weightedTokens, 60_000_000);
  assert.equal(gemini.inputTokens, 26_000_000);
  assert.equal(gemini.outputTokens, 8_000_000);
  assert.equal(gemini.cacheReadTokens, 20_000_000);
  assert.equal(gemini.callsCount, 3);
  assert.equal(gemini.bySource.desktop.callsCount, 1);
  assert.equal(gemini.bySource.cli.callsCount, 1);
  assert.equal(gemini.bySource.ssh.callsCount, 1);
  assert.equal(gemini.bySource.ssh.weightedTokens, 12_000_000);
  assert.equal(gemini.estimatedPct, 60);
  assert.equal(gemini.alertLevel, 'danger');
  assert.equal(gemini.canCalibrate, true);
  // 60M / 0.40 = 150M
  assert.equal(gemini.suggestedReferenceWeightedTokens, 150_000_000);
  assert.equal(gemini.byModel.length, 2);
  assert.equal(gemini.byModel[0].weightedTokens, 54_000_000);

  const claude = summary.groups.find((g) => g.groupKey === 'claude-gpt-models');
  assert.equal(claude.weightedTokens, 3_000_000);
  assert.equal(claude.estimatedPct, null);
  assert.equal(claude.localPct, 0);
  assert.equal(claude.pctSource, 'observed');
  assert.equal(claude.alertLevel, 'normal');

  const reportZh = formatQuotaCycleReport(summary, { lang: 'zh-CN' });
  assert.ok(reportZh.startsWith('本轮本机用量：'));
  assert.ok(reportZh.includes('Gemini Models：本机约 60% / 账号总 40%'));
  assert.ok(reportZh.includes('Claude & GPT Models：本机约 0% / 账号总 10%'));
  assert.equal(reportZh.includes('60M'), false, 'report should stay concise percentage-only without token clutter');

  const reportEn = formatQuotaCycleReport(summary, { lang: 'en' });
  assert.ok(reportEn.startsWith('Local cycle share:'));
  assert.ok(reportEn.includes('Gemini Models: Local ~60% / Account 40%'));
});

test('automatic local percentage tracking credits local active drops, ignores teammate-only drops, and resets on rebound', () => {
  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  const email = 'carpool-auto@example.com';
  const resetIso = '2026-12-08T00:00:00Z';
  const t0 = Date.parse('2026-12-01T00:00:00Z');
  const calls = [];

  // 1. Cycle starts at 100%
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls });

  // 2. Teammate uses 20% while this machine makes zero calls -> observedLocalPct stays 0%
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.80, resetTime: resetIso }] },
  ], { now: t0 + 3600_000, calls });
  let sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.80, resetTime: resetIso }] }],
    calls,
    store,
    now: t0 + 3600_000,
  });
  assert.equal(sum.groups[0].localPct, 0);
  assert.equal(sum.groups[0].pctSource, 'observed');

  // 3. This machine runs calls while quota is still cached at 0.80 (no drop yet)
  calls.push({
    callId: 'local_1',
    accountEmail: email,
    model: 'Gemini 4 Neon (High)',
    inputTokens: 5_000_000,
    outputTokens: 2_000_000,
    cacheReadTokens: 0,
    timestamp: t0 + 4000_000,
  });
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.80, resetTime: resetIso }] },
  ], { now: t0 + 4100_000, calls });

  // 4. Next refresh drops 0.80 -> 0.65 (-15%): unsettled local calls exist -> attributed to local!
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.65, resetTime: resetIso }] },
  ], { now: t0 + 4800_000, calls });
  sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.65, resetTime: resetIso }] }],
    calls,
    store,
    now: t0 + 4800_000,
  });
  assert.equal(sum.groups[0].localPct, 15);
  assert.equal(sum.groups[0].accountUsedPct, 35);

  // 5. Teammate later uses another 25% (0.65 -> 0.40) while this machine is idle -> local stays 15%!
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.40, resetTime: resetIso }] },
  ], { now: t0 + 9000_000, calls });
  sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.40, resetTime: resetIso }] }],
    calls,
    store,
    now: t0 + 9000_000,
  });
  assert.equal(sum.groups[0].localPct, 15);
  assert.equal(sum.groups[0].accountUsedPct, 60);

  // 6. Sudden Google rebound (0.40 -> 1.0) resets localPct back to 0%
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0 + 12000_000, calls });
  sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] }],
    calls,
    store,
    now: t0 + 12000_000,
  });
  assert.equal(sum.groups[0].localPct, 0);
  assert.equal(sum.groups[0].resetReason, 'fraction_rebounded');
});

test('collector end-to-end persistence, calibration, manual reset, and SSH remote isolation', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hakimi-quota-cycle-'));
  try {
    const email = 'carpool-e2e@example.com';
    const t0 = Date.parse('2026-12-01T08:00:00Z');
    const resetIso = '2026-12-08T00:00:00Z';

    const quotaGroupsInitial = [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
    ];
    const quotaGroupsLater = [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.75, resetTime: resetIso }] },
    ];

    // Step 1: initial sync at 100%
    const tmpCliDir = path.join(tmpDir, 'cli');
    const res1 = await collectTokenHistoryAsync({
      agDir: tmpDir,
      agCliDir: tmpCliDir,
      force: true,
      now: t0,
      userStatus: { userStatus: { email, userTier: { id: 'g1-ultra-tier', name: 'Google AI Ultra' } } },
      quotaSummary: { response: { groups: quotaGroupsInitial } },
    });
    assert.equal(res1.quotaCycleSummary.ready, true);
    assert.equal(res1.quotaCycleSummary.groups[0].weightedTokens, 0);

    // Step 2: record real local calls under this account
    recordModelCalls([
      {
        callId: 'prod_call_1',
        source: 'desktop',
        model: 'Gemini 4 Neon (XHigh)',
        inputTokens: 10_000_000,
        outputTokens: 5_000_000,
        cacheReadTokens: 0,
        totalTokens: 15_000_000,
        status: 'final',
        timestamp: t0 + 1800_000,
      },
    ], { agDir: tmpDir, accountEmail: email });

    // Step 3: sync after dropping to 75% (drop = 0.25, weighted = 30M -> suggested 100% ref = 120M)
    const res2 = await collectTokenHistoryAsync({
      agDir: tmpDir,
      agCliDir: tmpCliDir,
      force: true,
      now: t0 + 3600_000,
      userStatus: { userStatus: { email, userTier: { id: 'g1-ultra-tier', name: 'Google AI Ultra' } } },
      quotaSummary: { response: { groups: quotaGroupsLater } },
    });
    const g2 = res2.quotaCycleSummary.groups[0];
    assert.equal(g2.weightedTokens, 30_000_000);
    assert.equal(g2.canCalibrate, true);
    assert.equal(g2.suggestedReferenceWeightedTokens, 120_000_000);

    // Step 4: calibrate via collector API -> ref becomes 120M, est = 25%
    const calRes = calibrateQuotaCycleGroup(
      { groupKey: 'gemini-models' },
      { agDir: tmpDir, accountEmail: email, quotaGroups: quotaGroupsLater, now: t0 + 3600_000 }
    );
    assert.equal(calRes.ok, true);
    assert.equal(calRes.referenceWeightedTokens, 120_000_000);
    assert.equal(calRes.summary.groups[0].estimatedPct, 25);

    // Step 4.5: direct percent correction (user says actual share is 20%) -> ref becomes 150M, localPct = 20%
    const pctCalRes = calibrateQuotaCycleGroup(
      { groupKey: 'gemini-models', actualPct: 20 },
      { agDir: tmpDir, accountEmail: email, quotaGroups: quotaGroupsLater, now: t0 + 3600_000 }
    );
    assert.equal(pctCalRes.ok, true);
    assert.equal(pctCalRes.referenceWeightedTokens, 150_000_000);
    assert.equal(pctCalRes.summary.groups[0].localPct, 20);
    assert.equal(pctCalRes.summary.groups[0].pctSource, 'calibrated');

    // Step 4.6: clear reference switches back to automatic observed mode (25%)
    const clearCalRes = calibrateQuotaCycleGroup(
      { groupKey: 'gemini-models', clearReference: true },
      { agDir: tmpDir, accountEmail: email, quotaGroups: quotaGroupsLater, now: t0 + 3600_000 }
    );
    assert.equal(clearCalRes.ok, true);
    assert.equal(clearCalRes.summary.groups[0].pctSource, 'observed');
    assert.equal(clearCalRes.summary.groups[0].localPct, 25);

    // Restore solo calibration for Step 5
    calibrateQuotaCycleGroup(
      { groupKey: 'gemini-models' },
      { agDir: tmpDir, accountEmail: email, quotaGroups: quotaGroupsLater, now: t0 + 3600_000 }
    );

    // Step 5: save custom weights (1 : 5 : 0.2) and warn threshold 20% -> danger!
    const cfgRes = saveQuotaCycleConfig(
      {
        weights: { input: 1, output: 5, cacheRead: 0.2 },
        groups: { 'gemini-models': { warnThresholdPct: 20 } },
      },
      { agDir: tmpDir, accountEmail: email, quotaGroups: quotaGroupsLater, now: t0 + 3600_000 }
    );
    assert.equal(cfgRes.ok, true);
    assert.equal(cfgRes.summary.groups[0].weightedTokens, 35_000_000);
    assert.equal(cfgRes.summary.groups[0].alertLevel, 'danger');

    // Step 6: manual reset zeroes out current cycle usage and archives previous cycle
    const resetRes = resetQuotaCycleManual(
      { groupKey: 'gemini-models' },
      { agDir: tmpDir, accountEmail: email, quotaGroups: quotaGroupsLater, now: t0 + 7200_000 }
    );
    assert.equal(resetRes.ok, true);
    assert.equal(resetRes.summary.groups[0].weightedTokens, 0);
    assert.equal(resetRes.summary.groups[0].resetReason, 'manual_reset');
    assert.equal(resetRes.summary.groups[0].previousCyclesCount, 1);

    // Step 7: persisted store file exists and loads cleanly
    const persisted = loadQuotaCycleStore(tmpDir);
    assert.equal(persisted.accounts[email].config.weights.output, 5);

    // Step 8: SSH remote history reconciles and returns quota cycle summary strictly scoped to the remote account
    const sshRes = await collectTokenHistoryAsync({
      agDir: tmpDir,
      agCliDir: tmpCliDir,
      force: true,
      now: t0 + 7500_000,
      remoteUserStatusOptions: {
        remoteHostId: 'remote-box-1',
        requestFn: async (method) => {
          if (method === 'GetUserStatus') return { userStatus: { email } };
          if (method === 'GetAvailableModels') return {};
          if (method === 'RetrieveUserQuotaSummary') return { response: { groups: quotaGroupsLater } };
          throw new Error(`Unexpected ${method}`);
        },
      },
    });
    assert.equal(sshRes.quotaCycleSummary.supported, true);
    assert.equal(sshRes.quotaCycleSummary.ready, true);
    assert.equal(sshRes.quotaCycleSummary.accountEmail, email);
    assert.equal(sshRes.quotaCycleSummary.groups.length, 1);

    // Different remote account is isolated and never inherits local account's cycle config/weights
    const otherEmail = 'other-ssh@example.com';
    const sshOtherRes = await collectTokenHistoryAsync({
      agDir: tmpDir,
      agCliDir: tmpCliDir,
      force: true,
      now: t0 + 7600_000,
      remoteUserStatusOptions: {
        remoteHostId: 'remote-box-2',
        requestFn: async (method) => {
          if (method === 'GetUserStatus') return { userStatus: { email: otherEmail } };
          if (method === 'GetAvailableModels') return {};
          if (method === 'RetrieveUserQuotaSummary') return { response: { groups: quotaGroupsLater } };
          throw new Error(`Unexpected ${method}`);
        },
      },
    });
    assert.equal(sshOtherRes.quotaCycleSummary.supported, true);
    assert.equal(sshOtherRes.quotaCycleSummary.accountEmail, otherEmail);
    assert.equal(sshOtherRes.quotaCycleSummary.weights.output, 4, 'different SSH account must not inherit local account custom weights');
    assert.equal(sshOtherRes.quotaCycleSummary.groups[0].weightedTokens, 0);

    // Unidentified remote host must return ready=false and never leak local account cycle
    const sshAnonRes = await collectTokenHistoryAsync({
      agDir: tmpDir,
      agCliDir: tmpCliDir,
      force: true,
      now: t0 + 7700_000,
      remoteUserStatusOptions: {
        remoteHostId: 'remote-box-anon',
        requestFn: async () => { throw new Error('offline'); },
      },
    });
    assert.equal(sshAnonRes.quotaCycleSummary.ready, false);
    assert.equal(sshAnonRes.quotaCycleSummary.accountEmail, null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('meter-main IPC handlers enforce local main frame and scope Remote SSH senders strictly to verified remote account', async () => {
  const localEvt = { sender: { id: 1 } };
  const allowLocal = () => new URL('https://127.0.0.1:44444/');
  const denyFrame = () => null;
  const isSsh = () => ({ hostId: 'ssh-1', label: 'devbox-1' });
  const notSsh = () => null;
  const noRemoteCache = () => null;
  const noRemoteSession = () => null;

  await assert.rejects(
    () => handleQuotaCycleSaveConfig(localEvt, {}, { isLocalMainFrameSender: denyFrame }),
    /仅允许本机主聊天窗口/
  );
  await assert.rejects(
    () => handleQuotaCycleReset(localEvt, {}, { isLocalMainFrameSender: denyFrame }),
    /仅允许本机主聊天窗口/
  );
  await assert.rejects(
    () => handleQuotaCycleCalibrate(localEvt, {}, { isLocalMainFrameSender: denyFrame }),
    /仅允许本机主聊天窗口/
  );

  // SSH sender with unidentified remote account must be rejected without falling back to local account
  const sshUnidentifiedDeps = {
    isLocalMainFrameSender: allowLocal,
    getRemoteBackendForSender: isSsh,
    getCachedRemoteHostUserStatus: noRemoteCache,
    getRemoteSession: noRemoteSession,
  };
  const sshSaveAnon = await handleQuotaCycleSaveConfig(localEvt, { accountEmail: 'spoof@example.com' }, sshUnidentifiedDeps);
  assert.equal(sshSaveAnon.ok, false);
  assert.match(sshSaveAnon.error, /未识别/);

  const sshResetAnon = await handleQuotaCycleReset(localEvt, {}, sshUnidentifiedDeps);
  assert.equal(sshResetAnon.ok, false);

  const sshCalAnon = await handleQuotaCycleCalibrate(localEvt, {}, sshUnidentifiedDeps);
  assert.equal(sshCalAnon.ok, false);

  // SSH sender with verified remote account must pin accountEmail, strip agDir, and pass isRemoteScope=true
  let sshCapturedPayload = null;
  let sshCapturedOpts = null;
  const remoteStatus = {
    email: 'ssh-alice@example.com',
    tierName: 'Google AI Ultra 20x',
    modelQuotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.8 }] }],
  };
  const sshVerifiedDeps = {
    // Preserve the upstream platform's account pinning contract. Windows
    // additionally rejects stale account selections in windows-preferences.
    platform: 'darwin',
    isLocalMainFrameSender: allowLocal,
    getRemoteBackendForSender: isSsh,
    getCachedRemoteHostUserStatus: () => remoteStatus,
    getRemoteSession: () => ({csrfToken:'fixture'}),
    createRemoteSessionRequester: () => ({call:async () => ({})}),
    fetchUserStatusFromHost: async () => remoteStatus,
    saveQuotaCycleConfig: (p, opts) => { sshCapturedPayload = p; sshCapturedOpts = opts; return { ok: true }; },
    resetQuotaCycleManual: (p, opts) => { sshCapturedPayload = p; sshCapturedOpts = opts; return { ok: true }; },
    calibrateQuotaCycleGroup: (p, opts) => { sshCapturedPayload = p; sshCapturedOpts = opts; return { ok: true }; },
  };
  const sshSaveOk = await handleQuotaCycleSaveConfig(
    localEvt,
    { accountEmail: 'victim@example.com', agDir: '/tmp/evil', weights: { input: 1, output: 5, cacheRead: 0.1 } },
    sshVerifiedDeps
  );
  assert.equal(sshSaveOk.ok, true);
  assert.equal(sshCapturedPayload.accountEmail, 'ssh-alice@example.com');
  assert.equal(sshCapturedPayload.agDir, undefined);
  assert.equal(sshCapturedPayload.isRemoteScope, true);
  assert.equal(sshCapturedOpts.isRemoteScope, true);
  assert.equal(sshCapturedOpts.accountEmail, 'ssh-alice@example.com');

  const sshResetOk = await handleQuotaCycleReset(localEvt, { accountEmail: 'victim@example.com', groupKey: 'gemini-models' }, sshVerifiedDeps);
  assert.equal(sshResetOk.ok, true);
  assert.equal(sshCapturedPayload.accountEmail, 'ssh-alice@example.com');
  assert.equal(sshCapturedOpts.isRemoteScope, true);

  const sshCalOk = await handleQuotaCycleCalibrate(localEvt, { accountEmail: 'victim@example.com', actualPct: 25 }, sshVerifiedDeps);
  assert.equal(sshCalOk.ok, true);
  assert.equal(sshCapturedPayload.accountEmail, 'ssh-alice@example.com');
  assert.equal(sshCapturedOpts.isRemoteScope, true);

  let calledWith = null;
  const okSave = await handleQuotaCycleSaveConfig(
    localEvt,
    { accountEmail:'agent@example.invalid', weights: { input: 1, output: 3, cacheRead: 0.1 } },
    {
      isLocalMainFrameSender: allowLocal,
      getRemoteBackendForSender: notSsh,
      fetchUserStatusFromHost: async () => ({email:'agent@example.invalid'}),
      saveQuotaCycleConfig: (p) => { calledWith = p; return { ok: true }; },
    }
  );
  assert.equal(okSave.ok, true);
  assert.equal(calledWith.weights.output, 3);
});

test('renderer displays quota cycle card, bottom-left local share alert, report copy, and hides on SSH', async () => {
  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag || 'div').toUpperCase();
      this.id = '';
      this.className = '';
      this.children = [];
      this.parentElement = null;
      this.attributes = new Map();
      this.hidden = false;
      this.title = '';
      this._text = '';
      this.value = '';
      this.shadowRoot = null;
      this.rect = { left: 0, top: 0, width: 220, height: 32, right: 220, bottom: 32 };
      this._listeners = new Map();
      this.style = {
        _p: new Map(),
        setProperty(k, v) { this._p.set(k, String(v)); },
        getPropertyValue(k) { return this._p.get(k) || ''; },
        removeProperty(k) { this._p.delete(k); },
      };
      this.classList = {
        contains: (c) => String(this.className || '').split(/\s+/).includes(c),
        add: (c) => {
          const p = String(this.className || '').split(/\s+/).filter(Boolean);
          if (!p.includes(c)) p.push(c);
          this.className = p.join(' ');
        },
        remove: (c) => {
          this.className = String(this.className || '').split(/\s+/).filter((x) => x && x !== c).join(' ');
        },
        toggle: (c, f) => {
          const next = f !== undefined ? Boolean(f) : !this.classList.contains(c);
          if (next) this.classList.add(c);
          else this.classList.remove(c);
        },
      };
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc.body || cur === doc.documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; }
    set textContent(v) { this._text = String(v ?? ''); this.children = []; }
    set innerHTML(html) {
      this.children = [];
      const stripped = String(html || '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
      const tagRe = /<([a-z][a-z0-9-]*)\b([^>]*)>/gi;
      let m;
      while ((m = tagRe.exec(stripped)) !== null) {
        const ch = new FakeEl(m[1]);
        const attrRe = /([a-zA-Z0-9_:-]+)(?:="([^"]*)")?/g;
        let am;
        while ((am = attrRe.exec(m[2] || '')) !== null) {
          const k = am[1], val = am[2] ?? '';
          if (k === 'id') ch.id = val;
          else if (k === 'class') ch.className = val;
          else if (k === 'hidden') ch.hidden = true;
          else if (k === 'value') ch.value = val;
          ch.attributes.set(k, val);
        }
        ch.parentElement = this;
        this.children.push(ch);
      }
    }
    attachShadow() { this.shadowRoot = new FakeEl('shadow-root'); return this.shadowRoot; }
    appendChild(ch) { if (ch.parentElement) ch.remove(); ch.parentElement = this; this.children.push(ch); return ch; }
    insertBefore(ch, ref) {
      if (!ref) return this.appendChild(ch);
      if (ch.parentElement) ch.remove();
      const idx = this.children.indexOf(ref);
      ch.parentElement = this;
      if (idx === -1) this.children.push(ch);
      else this.children.splice(idx, 0, ch);
      return ch;
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
    replaceChildren(...nodes) {
      for (const c of this.children) c.parentElement = null;
      this.children = [];
      for (const n of nodes) if (n) this.appendChild(n);
    }
    contains(n) { let cur = n; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; }
    closest() { return null; }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
      if (k === 'hidden') this.hidden = true;
    }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    hasAttribute(k) { return this.attributes.has(k); }
    removeAttribute(k) { this.attributes.delete(k); if (k === 'hidden') this.hidden = false; }
    getBoundingClientRect() { return this.rect; }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    click() { for (const fn of this._listeners.get('click') || []) fn({ stopPropagation() {} }); }
    cloneNode() { const c = new FakeEl(this.tagName); c._text = this.textContent; return c; }
    getElementById(id) {
      for (const n of walk(this)) if (n.id === id) return n;
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      for (const n of walk(this)) {
        if (n === this) continue;
        if (sel === '[data-testid="model-selector-trigger"]' && n.getAttribute('data-testid') === 'model-selector-trigger') out.push(n);
        else if (sel === 'div[role="navigation"], nav, aside' && n.getAttribute('role') === 'navigation') out.push(n);
        else if (sel.startsWith('[data-qc-field="') && n.getAttribute('data-qc-field') === sel.slice(16, -2)) out.push(n);
      }
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  function* walk(r) { yield r; for (const c of r.children) yield* walk(c); }

  const doc = {
    hidden: false,
    documentElement: new FakeEl('html'),
    head: new FakeEl('head'),
    body: new FakeEl('body'),
    createElement: (tag) => new FakeEl(tag),
    createElementNS: (_ns, tag) => new FakeEl(tag),
    createTextNode: (t) => { const e = new FakeEl('#text'); e._text = String(t ?? ''); return e; },
    getElementById: (id) => doc.body.getElementById(id),
    querySelector: (sel) => doc.body.querySelector(sel),
    querySelectorAll: (sel) => doc.body.querySelectorAll(sel),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const nav = doc.createElement('div');
  nav.setAttribute('role', 'navigation');
  nav.rect = { left: 0, top: 0, width: 240, height: 800, right: 240, bottom: 800 };
  doc.body.appendChild(nav);
  const trigger = doc.createElement('button');
  trigger.setAttribute('data-testid', 'model-selector-trigger');
  trigger.textContent = 'Gemini 4 Neon (High)';
  doc.body.appendChild(trigger);

  let clipboardWritten = '';
  let savedConfigPayload = null;
  let savedUiPrefsPayload = null;
  let calibratedPayload = null;
  const sandbox = {
    console, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, RegExp, Promise, Error, URL, AbortController,
    document: doc,
    location: { protocol: 'https:', hostname: '127.0.0.1', pathname: '/c/11111111-2222-3333-4444-555555555555' },
    navigator: {
      platform: 'MacIntel',
      language: 'zh-CN',
      clipboard: { writeText: async (txt) => { clipboardWritten = txt; } },
    },
    localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); } },
    matchMedia: () => ({ matches: true, addEventListener: () => {} }),
    getComputedStyle: () => ({ backgroundColor: 'rgb(24,24,24)', display: 'block', visibility: 'visible', opacity: '1' }),
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    contextMeterAPI: {
      saveSettings: async (payload) => {
        savedUiPrefsPayload = payload;
        return { ok: true };
      },
      saveQuotaCycleConfig: async (payload) => {
        savedConfigPayload = payload;
        return { ok: true };
      },
      calibrateQuotaCycle: async (payload) => {
        calibratedPayload = payload;
        return { ok: true };
      },
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const coreSrc = fs.readFileSync(path.join(ROOT, 'payload', 'dist', 'meter-core.js'), 'utf8');
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'payload', 'dist', 'meter-renderer.js'), 'utf8');
  vm.runInNewContext(`${coreSrc}\n${rendererSrc}`, sandbox, { filename: 'quota-cycle-renderer-test.js' });

  const api = sandbox.__AGContextMeter;
  const resetIso = new Date(Date.now() + 3 * 86400_000).toISOString();
  api.setTokenHistoryForTest({
    rawPlanStatus: {
      email: 'carpool@example.com',
      tierName: 'Google AI Ultra 20x',
      modelQuotaGroups: [
        { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.45, resetTime: resetIso }] },
      ],
    },
    planStatus: { status: 'identified', email: 'carpool@example.com', tierName: 'Google AI Ultra 20x' },
    quotaCycleSummary: {
      supported: true,
      ready: true,
      accountEmail: 'carpool@example.com',
      tierName: 'Google AI Ultra 20x',
      generatedAt: Date.now(),
      weights: { input: 1, output: 4, cacheRead: 0.1 },
      groups: [
        {
          groupKey: 'gemini-models',
          displayName: 'Gemini Models',
          window: 'weekly',
          startedAt: Date.now() - 86400_000,
          resetReason: 'fraction_rebounded',
          resetTime: resetIso,
          remainingFraction: 0.45,
          accountUsedPct: 55,
          inputTokens: 20_000_000,
          outputTokens: 8_000_000,
          cacheReadTokens: 30_000_000,
          totalTokens: 58_000_000,
          weightedTokens: 55_000_000,
          callsCount: 88,
          referenceWeightedTokens: 100_000_000,
          warnThresholdPct: 50,
          estimatedPct: 55,
          localPct: 55,
          pctSource: 'calibrated',
          alertLevel: 'danger',
          canCalibrate: true,
          observedAccountDrop: 0.55,
          suggestedReferenceWeightedTokens: 100_000_000,
          byModel: [{ modelKey: 'gemini-4-neon', label: 'Gemini 4 Neon', weightedTokens: 55_000_000 }],
        },
      ],
    },
    dailyMap: {},
    summary: { grandTotalTokens: 58_000_000 },
  });

  // Off by default so solo users are unaffected
  assert.equal(api.getQuotaCycleSnapshotForTest().enabled, false);
  assert.equal(api.getQuotaCycleSnapshotForTest().visible, false);
  assert.equal(api.getModelQuotaStateForTest().localShareVisible, false);

  // Settings card starts collapsed and toggling switch enables both Token panel card and bottom-left row
  const meterHost = doc.getElementById('ag-context-meter');
  assert.equal(meterHost.shadowRoot.getElementById('quota-share-settings-card').getAttribute('data-collapsed'), 'true');
  const toggleBtn = meterHost.shadowRoot.getElementById('btn-toggle-quota-local-share');
  toggleBtn.click();
  assert.equal(savedUiPrefsPayload?.uiPreferences?.quotaLocalShareEnabled, true);

  const qcSnap = api.getQuotaCycleSnapshotForTest();
  assert.equal(qcSnap.enabled, true);
  assert.equal(qcSnap.visible, true);
  assert.equal(qcSnap.groupsCount, 1);

  const mqSnap = api.getModelQuotaStateForTest();
  assert.equal(mqSnap.localShareVisible, true);
  assert.equal(mqSnap.localShareAlert, 'danger');
  assert.equal(mqSnap.localShareText, '约 55%');

  // Test concise percentage-only copy report
  const copied = await api.copyQuotaCycleReportForTest();
  assert.equal(copied, true);
  assert.ok(clipboardWritten.includes('本轮本机用量'));
  assert.ok(clipboardWritten.includes('Gemini Models：本机约 55% / 账号总 55%'));
  assert.equal(clipboardWritten.includes('55M'), false);

  // Test saving alert threshold and percent correction from UI inputs
  const btnCfg = meterHost.shadowRoot.getElementById('btn-qc-config');
  btnCfg.click();
  assert.equal(api.getQuotaCycleSnapshotForTest().configOpen, true);
  const actualInput = meterHost.shadowRoot.getElementById('qc-cfg-groups').querySelector('[data-qc-field="actualPct"]');
  actualInput.value = '30';
  const saveRes = await api.saveQuotaCycleConfigForTest();
  assert.equal(saveRes.ok, true);
  assert.equal(savedConfigPayload.weights.output, 4);
  assert.equal(savedConfigPayload.groups['gemini-models'].warnThresholdPct, 50);
  assert.equal(calibratedPayload.actualPct, 30);

  // Toggling off hides both again
  toggleBtn.click();
  assert.equal(api.getQuotaCycleSnapshotForTest().visible, false);
  assert.equal(api.getModelQuotaStateForTest().localShareVisible, false);

  // Re-enable then test SSH remote: hides when summary is unsupported/unready, and displays when ready for the remote account
  toggleBtn.click();
  assert.equal(api.getQuotaCycleSnapshotForTest().visible, true);
  sandbox.__AGContextMeterRemote = { kind: 'ssh', hostId: 'box-1', label: 'box-1' };
  api.setTokenHistoryForTest({
    rawPlanStatus: {
      email: 'carpool@example.com',
      modelQuotaGroups: [
        { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.45, resetTime: resetIso }] },
      ],
    },
    quotaCycleSummary: { supported: false, ready: false, scope: 'ssh', groups: [] },
    dailyMap: {},
    summary: { grandTotalTokens: 58_000_000 },
  });
  assert.equal(api.getQuotaCycleSnapshotForTest().visible, false);
  assert.equal(api.getModelQuotaStateForTest().localShareVisible, false);

  // When SSH remote resolves a ready quotaCycleSummary for its account, settings card, panel card, and bottom-left share all render
  api.setTokenHistoryForTest({
    rawPlanStatus: {
      email: 'carpool@example.com',
      modelQuotaGroups: [
        { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.45, resetTime: resetIso }] },
      ],
    },
    quotaCycleSummary: {
      supported: true,
      ready: true,
      accountEmail: 'carpool@example.com',
      weights: { input: 1, output: 4, cacheRead: 0.1 },
      groups: [
        {
          groupKey: 'gemini-models',
          displayName: 'Gemini Models',
          window: 'weekly',
          startedAt: Date.parse('2026-12-01T00:00:00Z'),
          resetReason: 'natural_reset',
          remainingFraction: 0.45,
          accountUsedPct: 55,
          observedAccountDrop: 0.55,
          weightedTokens: 55_000_000,
          callsCount: 14,
          referenceWeightedTokens: 100_000_000,
          estimatedPct: 55,
          localPct: 55,
          pctSource: 'calibrated',
          warnThresholdPct: 50,
          alertLevel: 'danger',
          canCalibrate: true,
          suggestedReferenceWeightedTokens: 100_000_000,
          byModel: [],
        },
      ],
    },
    dailyMap: {},
    summary: { grandTotalTokens: 58_000_000 },
  });
  assert.equal(meterHost.shadowRoot.getElementById('quota-share-settings-card').hidden, false);
  assert.equal(api.getQuotaCycleSnapshotForTest().visible, true);
  assert.equal(api.getModelQuotaStateForTest().localShareVisible, true);
  assert.equal(api.getModelQuotaStateForTest().localShareText, '约 55%');

  api.dispose();
});

test('mid-cycle initial observation aligns calibration numerator with post-anchor drop', () => {
  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  const email = 'midcycle@example.com';
  const resetIso = '2026-12-08T06:00:00Z';
  const cycleStartInferred = Date.parse('2026-12-01T06:00:00Z');
  const tInit = Date.parse('2026-12-03T09:00:00Z');
  const tLater = Date.parse('2026-12-04T06:00:00Z');

  // Pre-anchor calls (before first observation when quota was already at 0.896)
  const calls = [
    {
      callId: 'pre_anchor_1',
      accountEmail: email,
      model: 'Gemini 4 Neon (XHigh)',
      inputTokens: 200_000_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: '2026-12-02T10:00:00Z',
      timestamp: Date.parse('2026-12-02T10:00:00Z'),
    },
  ];

  // Initial observation mid-cycle: startedAt backdated to 12-01, anchorAt pinned to tInit (12-03)
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.896, resetTime: resetIso }] },
  ], { now: tInit, calls });

  const persisted = store.accounts[email].groups['gemini-models'];
  assert.equal(persisted.startedAt, cycleStartInferred);
  assert.equal(persisted.anchorAt, tInit);

  // Teammate drops quota 0.896 -> 0.866 with zero post-anchor local calls -> must NOT offer calibration
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.866, resetTime: resetIso }] },
  ], { now: tInit + 3600_000, calls });

  let sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.866, resetTime: resetIso }] }],
    calls,
    store,
    now: tInit + 3600_000,
  });
  assert.equal(sum.groups[0].weightedTokens, 200_000_000);
  assert.equal(sum.groups[0].canCalibrate, false);
  assert.equal(sum.groups[0].suggestedReferenceWeightedTokens, null);

  // Now local user runs 20M weighted tokens after anchorAt and quota drops 0.866 -> 0.846 (localDrop = 0.02, accountDrop = 0.05)
  calls.push({
    callId: 'post_anchor_1',
    accountEmail: email,
    model: 'Gemini 4 Neon (XHigh)',
    inputTokens: 20_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    created_at: '2026-12-04T05:00:00Z',
    timestamp: Date.parse('2026-12-04T05:00:00Z'),
  });
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.846, resetTime: resetIso }] },
  ], { now: tLater, calls });

  sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.846, resetTime: resetIso }] }],
    calls,
    store,
    now: tLater,
  });
  assert.equal(sum.groups[0].weightedTokens, 220_000_000);
  assert.equal(sum.groups[0].observedLocalDrop, 0.02);
  assert.equal(sum.groups[0].calibrationDrop, 0.02);
  assert.equal(sum.groups[0].canCalibrate, true);
  // Post-anchor tokens 20M / observedLocalDrop 0.02 = 1B (excludes teammate's 0.03 drop)
  assert.equal(sum.groups[0].suggestedReferenceWeightedTokens, 1_000_000_000);

  // Additional unsettled calls after last drop must not distort suggestedReferenceWeightedTokens
  calls.push({
    callId: 'post_anchor_unsettled',
    accountEmail: email,
    model: 'Gemini 4 Neon (XHigh)',
    inputTokens: 5_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    created_at: '2026-12-04T05:05:00Z',
    timestamp: Date.parse('2026-12-04T05:05:00Z'),
  });
  const unsettledSum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.846, resetTime: resetIso }] }],
    calls,
    store,
    now: tLater + 300_000,
  });
  assert.equal(unsettledSum.groups[0].suggestedReferenceWeightedTokens, 1_000_000_000);

  // Legacy store without explicit anchorAt recovers anchor time from cycleId
  delete store.accounts[email].groups['gemini-models'].anchorAt;
  const legacySum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.846, resetTime: resetIso }] }],
    calls,
    store,
    now: tLater,
  });
  assert.equal(legacySum.groups[0].suggestedReferenceWeightedTokens, 1_000_000_000);
});

test('recordModelCalls preserves original timestamp on merge and quota cycle prefers created_at', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hakimi-ts-preserve-'));
  try {
    const email = 'ts-user@example.com';
    const oldIso = '2026-11-30T04:20:52.934Z';
    const oldMs = Date.parse(oldIso);
    const nowIso = '2026-12-07T03:42:47.959Z';
    const nowMs = Date.parse(nowIso);

    // 1. Original historical call written without accountEmail
    recordModelCalls([
      {
        callId: 'resp_hist_1',
        source: 'desktop',
        cascadeId: 'conv-old',
        model: 'Gemini 4 Neon (XHigh)',
        inputTokens: 100_000,
        outputTokens: 5_000,
        cacheReadTokens: 0,
        status: 'final',
        date: '2026-11-30',
        created_at: oldIso,
        timestamp: oldMs,
      },
    ], { agDir: tmpDir });

    // 2. Reopening the old conversation reports the same callId with Date.now() and newly known accountEmail
    recordModelCalls([
      {
        callId: 'resp_hist_1',
        source: 'desktop',
        cascadeId: 'conv-old',
        model: 'Gemini 4 Neon (XHigh)',
        modelExactId: 'model_placeholder_m535',
        inputTokens: 100_000,
        outputTokens: 5_000,
        cacheReadTokens: 0,
        status: 'final',
        date: '2026-12-07',
        created_at: nowIso,
        timestamp: nowMs,
      },
    ], { agDir: tmpDir, accountEmail: email });

    const ledger = loadPricingLedger(tmpDir);
    const saved = ledger.calls.resp_hist_1;
    assert.equal(saved.created_at, oldIso);
    assert.equal(saved.date, '2026-11-30');
    assert.equal(saved.timestamp, oldMs);
    assert.equal(saved.accountEmail, email);

    // 3. Even if an older ledger record already had a corrupted future timestamp, created_at excludes it from current cycle
    const store = { version: '1.0.0', updatedAt: '', accounts: {} };
    const curStart = Date.parse('2026-12-05T22:00:00Z');
    const resetIso = '2026-12-13T03:00:00Z';
    reconcileAccountQuotaCycles(store, email, [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
    ], { now: curStart });

    const sum = buildQuotaCycleSummary({
      accountEmail: email,
      quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.95, resetTime: resetIso }] }],
      calls: [
        {
          callId: 'corrupted_legacy_1',
          accountEmail: email,
          model: 'Gemini 4 Neon (XHigh)',
          inputTokens: 5_000_000,
          outputTokens: 1_000_000,
          cacheReadTokens: 0,
          created_at: oldIso,
          timestamp: nowMs,
        },
      ],
      store,
      now: nowMs,
    });
    assert.equal(sum.groups[0].callsCount, 0);
    assert.equal(sum.groups[0].weightedTokens, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('deduplicateCycleCalls pairs desktop live and transcript records 1-to-1 and preserves true timestamps', async () => {
  const email = 'dedup@example.com';
  const convA = 'e543c4e4-babc-45c1-8d3e-89bf7f6d3aed';
  const convOld = 'old-conv-1111-2222-3333-444444444444';
  const curStart = Date.parse('2026-12-05T22:00:00Z');
  const resetIso = '2026-12-13T03:00:00Z';

  const calls = [
    // Paired current-cycle call: live has responseId + display label + email, transcript has server time and legacy cascadeId='transcript'
    {
      callId: 'live_resp_1',
      source: 'desktop',
      cascadeId: convA,
      accountEmail: email,
      model: 'Gemini 4 Neon (XHigh)',
      modelLabel: 'Gemini 4 Neon (XHigh)',
      modelExactId: 'model_placeholder_m535',
      inputTokens: 400_000,
      outputTokens: 100_000,
      cacheReadTokens: 1_000_000,
      created_at: '2026-12-07T03:22:02.008Z',
      timestamp: Date.parse('2026-12-07T03:22:02.008Z'),
    },
    {
      callId: `/Users/demo/.gemini/antigravity/brain/${convA}/.system_generated/logs/transcript.jsonl#317`,
      source: 'desktop',
      cascadeId: 'transcript',
      model: 'gemini-4-neon-xhigh',
      inputTokens: 400_000,
      outputTokens: 100_000,
      cacheReadTokens: 1_000_000,
      created_at: '2026-12-07T03:11:09Z',
      timestamp: Date.parse('2026-12-07T03:11:09Z'),
    },
    // Unmatched subagent transcript call (no live counterpart) -> MUST be kept
    {
      callId: '/Users/demo/.gemini/antigravity/brain/subagent-uuid/.system_generated/logs/transcript.jsonl#1',
      source: 'desktop',
      cascadeId: 'transcript',
      accountEmail: email,
      model: 'gemini-4-neon-xhigh',
      inputTokens: 200_000,
      outputTokens: 50_000,
      cacheReadTokens: 0,
      created_at: '2026-12-07T04:00:00Z',
      timestamp: Date.parse('2026-12-07T04:00:00Z'),
    },
    // Unmatched brand-new live call (not yet flushed to transcript) -> MUST be kept
    {
      callId: 'live_resp_unflushed',
      source: 'desktop',
      cascadeId: convA,
      accountEmail: email,
      model: 'Gemini 4 Neon (XHigh)',
      inputTokens: 100_000,
      outputTokens: 25_000,
      cacheReadTokens: 0,
      created_at: '2026-12-07T05:00:00Z',
      timestamp: Date.parse('2026-12-07T05:00:00Z'),
    },
    // Old conversation opened for the first time today: live got today's timestamp, transcript has true old timestamp -> neither leaks into current cycle
    {
      callId: 'live_resp_reopened_old',
      source: 'desktop',
      cascadeId: convOld,
      accountEmail: email,
      model: 'Gemini 4 Neon (XHigh)',
      inputTokens: 5_000_000,
      outputTokens: 500_000,
      cacheReadTokens: 0,
      created_at: '2026-12-07T06:00:00Z',
      timestamp: Date.parse('2026-12-07T06:00:00Z'),
    },
    {
      callId: `/Users/demo/.gemini/antigravity/brain/${convOld}/.system_generated/logs/transcript.jsonl#2`,
      source: 'desktop',
      cascadeId: 'transcript',
      accountEmail: email,
      model: 'gemini-4-neon-xhigh',
      inputTokens: 5_000_000,
      outputTokens: 500_000,
      cacheReadTokens: 0,
      created_at: '2026-12-02T10:00:00Z',
      timestamp: Date.parse('2026-12-02T10:00:00Z'),
    },
  ];

  const deduped = deduplicateCycleCalls(calls);
  assert.equal(deduped.length, 4);
  const mergedCur = deduped.find((c) => c.callId.includes(`${convA}/.system_generated`));
  assert.ok(mergedCur);
  assert.equal(mergedCur.accountEmail, email);
  assert.equal(mergedCur.modelLabel, 'Gemini 4 Neon (XHigh)');
  assert.equal(mergedCur.created_at, '2026-12-07T03:11:09Z');

  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: curStart });

  const sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.95, resetTime: resetIso }] }],
    calls,
    store,
    now: Date.parse('2026-12-07T06:30:00Z'),
  });
  // Expected: paired (400k + 400k + 100k = 900k) + subagent (200k + 200k = 400k) + unflushed (100k + 100k = 200k) = 1.5M across 3 calls
  assert.equal(sum.groups[0].callsCount, 3);
  assert.equal(sum.groups[0].weightedTokens, 1_500_000);

  // Verify collector transcript scan extracts real conversation UUID into cascadeId
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hakimi-transcript-cid-'));
  try {
    const trLogDir = path.join(tmpDir, 'brain', convA, '.system_generated', 'logs');
    fs.mkdirSync(trLogDir, { recursive: true });
    fs.writeFileSync(
      path.join(trLogDir, 'transcript.jsonl'),
      `${JSON.stringify({
        step_index: 5,
        created_at: '2026-12-07T03:11:09Z',
        model: 'gemini-4-neon-xhigh',
        input_tokens: 1200,
        output_tokens: 300,
        cache_read_tokens: 0,
      })}\n`,
      'utf8'
    );
    await collectTokenHistoryAsync({
      agDir: tmpDir,
      agCliDir: path.join(tmpDir, 'cli'),
      force: true,
      now: Date.parse('2026-12-07T06:00:00Z'),
      userStatus: { userStatus: { email, userTier: { id: 'g1-ultra-tier', name: 'Google AI Ultra' } } },
      quotaSummary: { response: { groups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.95, resetTime: resetIso }] }] } },
    });
    const ledger = loadPricingLedger(tmpDir);
    const rec = Object.values(ledger.calls || {})[0];
    assert.ok(rec);
    assert.equal(rec.cascadeId, convA);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('observedLocalDrop clamps on minor quota rebound and re-baselines inflated legacy settled watermark', () => {
  const email = 'rebound@example.com';
  const resetIso = '2026-12-13T03:00:00Z';
  const t0 = Date.parse('2026-12-06T00:00:00Z');
  const calls = [
    {
      callId: 'c1',
      accountEmail: email,
      model: 'Gemini 4 Neon (XHigh)',
      inputTokens: 10_000_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: '2026-12-07T01:00:00Z',
      timestamp: Date.parse('2026-12-07T01:00:00Z'),
    },
  ];

  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls: [] });

  // Local drop down to 0.949 (5.1%)
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.949, resetTime: resetIso }] },
  ], { now: t0 + 3600_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.051);

  // Minor backend rebound 0.949 -> 0.9513 (< 10% threshold, no reset): observedLocalDrop must clamp to 0.0487
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9513, resetTime: resetIso }] },
  ], { now: t0 + 7200_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.0487);

  // Summary also clamps even if persisted observedLocalDrop was un-clamped from an older version
  store.accounts[email].groups['gemini-models'].observedLocalDrop = 0.051;
  const clampedSum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9513, resetTime: resetIso }] }],
    calls,
    store,
    now: t0 + 7200_000,
  });
  assert.equal(clampedSum.groups[0].observedLocalDrop, 0.0487);
  assert.equal(clampedSum.groups[0].localPct, 4.9);

  // Legacy v1 store with inflated lastSettledWeightedTokens (pre-dedupe) must re-baseline so future local drops still count
  delete store.accounts[email].groups['gemini-models'].accountingVersion;
  store.accounts[email].groups['gemini-models'].lastSettledWeightedTokens = 85_000_000;
  store.accounts[email].groups['gemini-models'].observedLocalDrop = 0.0487;

  // Idle tick upgrades accountingVersion and lowers stale watermark to actual deduped 10M
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9513, resetTime: resetIso }] },
  ], { now: t0 + 9000_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].lastSettledWeightedTokens, 10_000_000);

  // Next real local call (+2M -> 12M) + drop 0.9513 -> 0.9413 (-1%) is properly attributed!
  calls.push({
    callId: 'c2',
    accountEmail: email,
    model: 'Gemini 4 Neon (XHigh)',
    inputTokens: 2_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    created_at: '2026-12-07T03:00:00Z',
    timestamp: Date.parse('2026-12-07T03:00:00Z'),
  });
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9413, resetTime: resetIso }] },
  ], { now: t0 + 10800_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.0587);
});

test('rate-bounded attribution expels offline piggyback and concurrent carpool drops without clipping solo variance or mixed models', () => {
  const email = 'shared-rate@example.com';
  const resetIso = '2026-12-13T03:00:00Z';
  const t0 = Date.parse('2026-12-06T06:00:00Z');
  const calls = [];
  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  const pushCall = (id, model, w, ts) => {
    calls.push({
      callId: id,
      accountEmail: email,
      model,
      inputTokens: w,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: new Date(ts).toISOString(),
      timestamp: ts,
    });
  };

  // Cycle starts at 100%
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls });

  // Interval 0: Another PC used 3.3% offline; local sends 2M before baseline refresh -> total drop 0.0348
  const t1 = t0 + 28 * 3600_000;
  pushCall('p0', 'gemini-4-neon-xhigh', 2_000_000, t1 - 60_000);
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9652, resetTime: resetIso }] },
  ], { now: t1, calls });

  // Intervals 1 & 2: Pure local turns at ~1.12B pool rate (6M -> 0.0054, 8M -> 0.0071)
  const t2 = t1 + 15 * 60_000;
  pushCall('p1', 'Gemini 4 Neon (XHigh)', 6_000_000, t2 - 60_000);
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9598, resetTime: resetIso }] },
  ], { now: t2, calls });

  const t3 = t2 + 15 * 60_000;
  pushCall('p2', 'gemini-4-neon-xhigh', 8_000_000, t3 - 60_000);
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9527, resetTime: resetIso }] },
  ], { now: t3, calls });

  // Piggyback 3.3% is retroactively expelled once 3 samples establish the ~1.12B rate (~1.43% local vs 4.73% total)
  let sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9527, resetTime: resetIso }] }],
    calls,
    store,
    now: t3,
  });
  assert.ok(sum.groups[0].observedLocalDrop >= 0.0135 && sum.groups[0].observedLocalDrop <= 0.0155, `got ${sum.groups[0].observedLocalDrop}`);
  assert.equal(sum.groups[0].canCalibrate, false, 'local drop < 2% must not offer calibration despite 4.73% total drop');

  // Interval 3: Concurrent carpool overlap in same window (local 10M ~0.89% + other PC 1.5% -> total drop 0.0239)
  const t4 = t3 + 20 * 60_000;
  pushCall('p3', 'Gemini 4 Neon (XHigh)', 10_000_000, t4 - 60_000);
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9288, resetTime: resetIso }] },
  ], { now: t4, calls });

  sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9288, resetTime: resetIso }] }],
    calls,
    store,
    now: t4,
  });
  // Total local across 26M @ ~1.12B is ~2.32% (account total is 7.12%, other PC ~4.8%)
  assert.ok(sum.groups[0].observedLocalDrop >= 0.022 && sum.groups[0].observedLocalDrop <= 0.0245, `got ${sum.groups[0].observedLocalDrop}`);
  assert.equal(sum.groups[0].canCalibrate, true);
  assert.ok(
    sum.groups[0].suggestedReferenceWeightedTokens >= 1_050_000_000 &&
    sum.groups[0].suggestedReferenceWeightedTokens <= 1_200_000_000,
    `got ${sum.groups[0].suggestedReferenceWeightedTokens}`
  );

  // Solo user with normal +/-15% variance keeps 100% of drops (no false clipping)
  const soloStore = { version: '1.0.0', updatedAt: '', accounts: {} };
  const soloCalls = [];
  const soloEmail = 'solo-var@example.com';
  reconcileAccountQuotaCycles(soloStore, soloEmail, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls: soloCalls });
  let frac = 1.0;
  const soloSteps = [
    { w: 10_000_000, d: 0.010 }, // 1.00B
    { w: 11_500_000, d: 0.010 }, // 1.15B
    { w: 10_000_000, d: 0.010 }, // 1.00B
    { w: 11_200_000, d: 0.010 }, // 1.12B
  ];
  soloSteps.forEach((st, idx) => {
    const ts = t0 + (idx + 1) * 20 * 60_000;
    soloCalls.push({
      callId: `solo_${idx}`,
      accountEmail: soloEmail,
      model: 'Gemini 4 Neon (High)',
      inputTokens: st.w,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: new Date(ts - 30_000).toISOString(),
      timestamp: ts - 30_000,
    });
    frac = Number((frac - st.d).toFixed(6));
    reconcileAccountQuotaCycles(soloStore, soloEmail, [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: frac, resetTime: resetIso }] },
    ], { now: ts, calls: soloCalls });
  });
  assert.equal(soloStore.accounts[soloEmail].groups['gemini-models'].observedLocalDrop, 0.04);

  // Mixed-model solo user (cheaper Flash at 3B + heavier Neon at 1B) suffers zero cross-model false clipping
  const mixedStore = { version: '1.0.0', updatedAt: '', accounts: {} };
  const mixedCalls = [];
  const mixedEmail = 'mixed-model@example.com';
  reconcileAccountQuotaCycles(mixedStore, mixedEmail, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls: mixedCalls });
  let mFrac = 1.0;
  const mixedSteps = [
    { model: 'Gemini 4 Flash', w: 30_000_000, d: 0.01 },
    { model: 'Gemini 4 Flash', w: 30_000_000, d: 0.01 },
    { model: 'Gemini 4 Flash', w: 30_000_000, d: 0.01 },
    { model: 'Gemini 4 Neon (XHigh)', w: 10_000_000, d: 0.01 },
    { model: 'Gemini 4 Neon (XHigh)', w: 10_000_000, d: 0.01 },
    { model: 'Gemini 4 Neon (XHigh)', w: 10_000_000, d: 0.01 },
  ];
  mixedSteps.forEach((st, idx) => {
    const ts = t0 + (idx + 1) * 20 * 60_000;
    mixedCalls.push({
      callId: `mix_${idx}`,
      accountEmail: mixedEmail,
      model: st.model,
      inputTokens: st.w,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: new Date(ts - 30_000).toISOString(),
      timestamp: ts - 30_000,
    });
    mFrac = Number((mFrac - st.d).toFixed(6));
    reconcileAccountQuotaCycles(mixedStore, mixedEmail, [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: mFrac, resetTime: resetIso }] },
    ], { now: ts, calls: mixedCalls });
  });
  assert.equal(mixedStore.accounts[mixedEmail].groups['gemini-models'].observedLocalDrop, 0.06);
});

test('server quota lag carry-over, v2 legacy self-healing migration, and baseline refresh cooldown', async () => {
  const resetIso = '2026-12-13T03:00:00Z';
  const t0 = Date.parse('2026-12-06T06:00:00Z');

  // 1. Server lag: partial drop followed by catch-up drop within 15 min preserves full local credit without spike poisoning
  const lagEmail = 'lag@example.com';
  const lagStore = { version: '1.0.0', updatedAt: '', accounts: {} };
  const lagCalls = [];
  reconcileAccountQuotaCycles(lagStore, lagEmail, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls: lagCalls });

  const lagSteps = [
    { dtMin: 10, w: 10_000_000, rem: 0.998 }, // lagged partial drop 0.002 (5B spike)
    { dtMin: 12, w: 2_000_000, rem: 0.989 },  // catch-up 2 min later: drop 0.009
    { dtMin: 30, w: 10_000_000, rem: 0.980 }, // normal drop 0.009 (~1.11B)
  ];
  lagSteps.forEach((st, idx) => {
    const ts = t0 + st.dtMin * 60_000;
    lagCalls.push({
      callId: `lag_${idx}`,
      accountEmail: lagEmail,
      model: 'Gemini 4 Neon (XHigh)',
      inputTokens: st.w,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: new Date(ts - 30_000).toISOString(),
      timestamp: ts - 30_000,
    });
    reconcileAccountQuotaCycles(lagStore, lagEmail, [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: st.rem, resetTime: resetIso }] },
    ], { now: ts, calls: lagCalls });
  });
  assert.equal(lagStore.accounts[lagEmail].groups['gemini-models'].observedLocalDrop, 0.02);

  // 2. Legacy v2 store with already-swallowed piggyback drop self-heals once 3 clean v3 samples arrive
  const v2Email = 'legacy-v2@example.com';
  const v2Store = {
    version: '1.0.0',
    updatedAt: '',
    accounts: {
      [v2Email]: {
        config: { weights: { input: 1, output: 4, cacheRead: 0.1 }, groups: {} },
        groups: {
          'gemini-models': {
            groupKey: 'gemini-models',
            displayName: 'Gemini Models',
            window: 'weekly',
            cycleId: 'cyc_legacy',
            startedAt: t0,
            startedAtIso: new Date(t0).toISOString(),
            resetReason: 'reset_time_shifted',
            allowUnassignedLegacy: false,
            cycleStartRemainingFraction: 1,
            observedLocalDrop: 0.1346,
            lastSettledWeightedTokens: 125_670_000,
            accountingVersion: 2,
            lastResetTime: resetIso,
            lastResetMs: Date.parse(resetIso),
            lastRemainingFraction: 0.855,
            lastSeenAt: t0 + 3600_000,
            previousCycles: [],
          },
        },
      },
    },
  };
  const v2Calls = [
    {
      callId: 'v2_base',
      accountEmail: v2Email,
      model: 'gemini-4-neon-xhigh',
      inputTokens: 125_670_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: new Date(t0 + 1800_000).toISOString(),
      timestamp: t0 + 1800_000,
    },
  ];
  let rem = 0.855;
  for (let i = 0; i < 3; i++) {
    const ts = t0 + (i + 2) * 3600_000;
    v2Calls.push({
      callId: `v3_clean_${i}`,
      accountEmail: v2Email,
      model: 'gemini-4-neon-xhigh',
      inputTokens: 1_120_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      created_at: new Date(ts - 60_000).toISOString(),
      timestamp: ts - 60_000,
    });
    rem = Number((rem - 0.001).toFixed(6));
    reconcileAccountQuotaCycles(v2Store, v2Email, [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: rem, resetTime: resetIso }] },
    ], { now: ts, calls: v2Calls });
  }
  const healedDrop = v2Store.accounts[v2Email].groups['gemini-models'].observedLocalDrop;
  // 125.67M / 1.12B = 11.22% + 0.30% new = 11.52% (self-healed down from 13.76%)
  assert.ok(healedDrop >= 0.114 && healedDrop <= 0.117, `expected self-healed ~0.1152, got ${healedDrop}`);

  // 3. Baseline refresh helper triggers forceRefresh once when due and respects 10-minute cooldown
  const hostId = 'quota-baseline-refresh-test';
  const quotaCalls = [];
  const requestFn = async (method, body) => {
    if (method === 'GetUserStatus') return { userStatus: { email: 'baseline@example.com' } };
    if (method === 'GetAvailableModels') return {};
    if (method === 'RetrieveUserQuotaSummary') {
      quotaCalls.push({ forceRefresh: body.forceRefresh });
      return { response: { groups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.9 }] }] } };
    }
    throw new Error(`Unexpected ${method}`);
  };
  const b0 = 1_710_000_000_000;
  assert.equal(scheduleQuotaBaselineRefresh(hostId, b0), true);
  await fetchUserStatusFromHost({ requestFn, remoteHostId: hostId, now: b0 });
  assert.equal(quotaCalls[0].forceRefresh, true);
  assert.equal(scheduleQuotaBaselineRefresh(hostId, b0 + 5 * 60_000), false);
  assert.equal(scheduleQuotaBaselineRefresh(hostId, b0 + QUOTA_FORCE_REFRESH_MIN_INTERVAL_MS), true);
  await fetchUserStatusFromHost({ requestFn, remoteHostId: hostId, now: b0 + QUOTA_FORCE_REFRESH_MIN_INTERVAL_MS });
  assert.equal(quotaCalls[1].forceRefresh, true);
});

test('same-account SSH calls credit carpool drop attribution, deduplicate shared-HOME localhost calls, and strictly bind remote email', async () => {
  const email = 'carpool-ssh@example.com';
  const resetIso = '2026-12-08T00:00:00Z';
  const t0 = Date.parse('2026-12-01T00:00:00Z');
  const store = { version: '1.0.0', updatedAt: '', accounts: {} };

  // 1. Initialize cycle with allowUnassignedLegacy=true (single-account scenario)
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, multiAccountDetected: false, calls: [] });
  assert.equal(store.accounts[email].groups['gemini-models'].allowUnassignedLegacy, true);

  // 2. Unassigned SSH call (missing accountEmail) must NEVER be credited even when allowUnassignedLegacy=true
  const unassignedSshCalls = [
    {
      callId: 'ssh_unassigned_1',
      remoteHostId: 'gpu-unassigned',
      source: 'ssh',
      model: 'Gemini 4 Neon (High)',
      inputTokens: 10_000_000,
      outputTokens: 2_000_000,
      cacheReadTokens: 0,
      timestamp: t0 + 60_000,
    },
  ];
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.95, resetTime: resetIso }] },
  ], { now: t0 + 120_000, calls: unassignedSshCalls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0);

  // 3. Verified same-account SSH call DOES credit the observed drop
  const sameAccountSshCalls = [
    ...unassignedSshCalls,
    {
      callId: 'ssh_verified_1',
      remoteHostId: 'gpu-dev-1',
      source: 'ssh',
      accountEmail: email,
      model: 'Gemini 4 Neon (High)',
      inputTokens: 10_000_000,
      outputTokens: 2_000_000,
      cacheReadTokens: 0,
      timestamp: t0 + 180_000,
    },
  ];
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.90, resetTime: resetIso }] },
  ], { now: t0 + 240_000, calls: sameAccountSshCalls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.05);

  // 4. Shared-$HOME / ssh localhost deduplication: matching live SSH call + local desktop transcript merges 1-to-1
  const convUuid = '11111111-2222-3333-4444-555555555555';
  const sharedCalls = [
    {
      callId: `/Users/dev/.gemini/antigravity/brain/${convUuid}/.system_generated/logs/transcript.jsonl#1`,
      source: 'desktop',
      cascadeId: convUuid,
      model: 'Gemini 4 Neon (High)',
      inputTokens: 5_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 0,
      timestamp: t0 + 300_000,
    },
    {
      callId: `live_ssh_${convUuid}_1`,
      remoteHostId: 'localhost-ssh',
      source: 'ssh',
      accountEmail: email,
      cascadeId: convUuid,
      model: 'Gemini 4 Neon (High)',
      inputTokens: 5_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 0,
      timestamp: t0 + 305_000,
    },
  ];
  const deduped = deduplicateCycleCalls(sharedCalls);
  assert.equal(deduped.length, 1, 'live SSH call matching local desktop transcript on shared HOME must merge 1-to-1');
  assert.equal(deduped[0].accountEmail, email);

  // 5. handleRecordCalls on SSH sender binds remote email, never falls back to local, and marks dirty + turn completed
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-ssh-record-calls-'));
  try {
    const markedTurns = [];
    const markedDirty = [];
    const sshEvt = { sender: { id: 77 } };
    const allowLocal = () => new URL('https://127.0.0.1:45678/');
    const sshMeta = () => ({ kind: 'ssh', hostId: 'gpu-dev-1', label: 'GPU Dev 1' });

    // Unidentified remote host: must record remoteHostId + source='ssh' with NO accountEmail (never local fallback)
    const rAnon = await handleRecordCalls(
      sshEvt,
      [{ callId: 'ssh_rec_anon_1', model: 'Gemini 4 Neon (High)', inputTokens: 1000, outputTokens: 200, status: 'final', timestamp: t0 + 400_000 }],
      {
        isLocalMainFrameSender: allowLocal,
        getRemoteBackendForSender: sshMeta,
        getCachedRemoteHostEmail: () => '',
        getCachedRemoteHostUserStatus: () => null,
        getRemoteSession: () => null,
        recordOptions: { agDir: tmpDir },
        markConversationTurnCompleted: (h) => markedTurns.push(h),
        markRemoteHostTokenDirty: (h) => markedDirty.push(h),
      }
    );
    assert.equal(rAnon.ok, true);
    assert.equal(rAnon.changed, true);
    assert.deepEqual(markedTurns, ['gpu-dev-1']);
    assert.deepEqual(markedDirty, ['gpu-dev-1']);

    let ledger = loadPricingLedger(tmpDir);
    assert.equal(ledger.calls.ssh_rec_anon_1.remoteHostId, 'gpu-dev-1');
    assert.equal(ledger.calls.ssh_rec_anon_1.remoteLabel, 'GPU Dev 1');
    assert.equal(ledger.calls.ssh_rec_anon_1.source, 'ssh');
    assert.equal(ledger.calls.ssh_rec_anon_1.accountEmail, undefined);

    // Verified remote host: binds remote email cleanly
    const rVerified = await handleRecordCalls(
      sshEvt,
      [{ callId: 'ssh_rec_ok_1', model: 'Gemini 4 Neon (High)', inputTokens: 2000, outputTokens: 500, status: 'final', timestamp: t0 + 500_000 }],
      {
        isLocalMainFrameSender: allowLocal,
        getRemoteBackendForSender: sshMeta,
        getCachedRemoteHostEmail: () => email,
        recordOptions: { agDir: tmpDir },
        markConversationTurnCompleted: (h) => markedTurns.push(h),
        markRemoteHostTokenDirty: (h) => markedDirty.push(h),
      }
    );
    assert.equal(rVerified.ok, true);
    assert.equal(rVerified.changed, true);
    ledger = loadPricingLedger(tmpDir);
    assert.equal(ledger.calls.ssh_rec_ok_1.accountEmail, email);
    assert.equal(ledger.calls.ssh_rec_ok_1.remoteHostId, 'gpu-dev-1');
    assert.equal(ledger.calls.ssh_rec_ok_1.source, 'ssh');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('multi-outlier spike pruning and capped weights prevent dual replay spikes from collapsing observedLocalDrop', () => {
  const email = 'dual-spike@example.com';
  const resetIso = '2026-12-13T03:09:27Z';
  const t0 = Date.parse('2026-12-05T22:05:12Z');

  // Reproduces real-world 2-outlier masking: two huge-w / tiny-d spikes (top/second = 1.77 < 2.0)
  // alongside clean ~1.1B samples and a legacy v2 block.
  const store = {
    version: '1.0.0',
    updatedAt: '',
    accounts: {
      [email]: {
        config: { weights: { input: 1, output: 4, cacheRead: 0.1 }, groups: {} },
        groups: {
          'gemini-models': {
            groupKey: 'gemini-models',
            displayName: 'Gemini Models',
            window: 'weekly',
            cycleId: 'cyc_dual_spike',
            startedAt: t0,
            startedAtIso: new Date(t0).toISOString(),
            resetReason: 'reset_time_shifted',
            allowUnassignedLegacy: false,
            cycleStartRemainingFraction: 1,
            observedLocalDrop: 0.0068,
            archivedObservedLocalDrop: 0.0001,
            legacyObservedLocalDrop: 0.0666,
            legacySettledWeightedTokens: 15_110_620,
            lastSettledWeightedTokens: 35_000_000,
            accountingVersion: 3,
            localDropTracked: true,
            lastResetTime: resetIso,
            lastResetMs: Date.parse(resetIso),
            lastRemainingFraction: 0.742,
            lastSeenAt: t0 + 4 * 86400_000,
            previousCycles: [],
            dropSamples: [
              { w: 280_232, d: 0.000210, ts: t0 + 100_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 300_239, d: 0.000364, ts: t0 + 200_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 389_899, d: 0.000312, ts: t0 + 300_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 431_634, d: 0.000332, ts: t0 + 400_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 409_537, d: 0.000343, ts: t0 + 500_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 1_049_732, d: 0.000788, ts: t0 + 600_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 511_047, d: 0.000553, ts: t0 + 700_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 851_611, d: 0.000768, ts: t0 + 800_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 1_032_418, d: 0.000859, ts: t0 + 900_000, modelKey: 'product:google:gemini-4-neon' },
              // Two masking backfill spikes (2.29e10 and 4.04e10, ratio = 1.77 < 2.0, holding >70% of raw w!)
              { w: 5_608_414, d: 0.000245, ts: t0 + 3_000_000, modelKey: 'product:google:gemini-4-neon' },
              { w: 8_446_799, d: 0.000209, ts: t0 + 6_000_000, modelKey: 'product:google:gemini-4-neon' },
            ],
          },
        },
      },
    },
  };

  const sum = buildQuotaCycleSummary({
    accountEmail: email,
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.742, resetTime: resetIso }] }],
    calls: [
      {
        callId: 'cycle_agg',
        accountEmail: email,
        model: 'Gemini 4 Neon (XHigh)',
        inputTokens: 35_000_000,
        outputTokens: 0,
        cacheReadTokens: 0,
        timestamp: t0 + 500_000,
      },
    ],
    store,
    now: t0 + 7_000_000,
  });

  // Self-heals legacy (15.11M / ~1.25B ≈ 1.21%) + clean samples (~0.45%) + spike d (~0.05%) ≈ 1.7%-2.0%,
  // NEVER crushed down to 0.08% by 4.04e10!
  assert.ok(
    sum.groups[0].observedLocalDrop >= 0.015 && sum.groups[0].observedLocalDrop <= 0.024,
    `expected self-healed drop ~1.7%-2.0%, got ${sum.groups[0].observedLocalDrop}`
  );

  // Heavy carpool (6 contaminated + 2 clean) must NOT trim the 2 clean samples and still strips teammate drops
  const carpoolStore = { version: '1.0.0', updatedAt: '', accounts: {} };
  const carpoolCalls = [];
  const carpoolEmail = 'heavy-carpool@example.com';
  reconcileAccountQuotaCycles(carpoolStore, carpoolEmail, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls: carpoolCalls });
  let cFrac = 1.0;
  const carpoolSteps = [
    { w: 150_000, d: 0.0030 }, // teammate contaminated (5e7)
    { w: 180_000, d: 0.0025 }, // contaminated (7.2e7)
    { w: 160_000, d: 0.0020 }, // contaminated (8e7)
    { w: 200_000, d: 0.0020 }, // contaminated (1e8)
    { w: 190_000, d: 0.0015 }, // contaminated (1.27e8)
    { w: 220_000, d: 0.0015 }, // contaminated (1.47e8)
    { w: 400_000, d: 0.00036 }, // clean (~1.11e9)
    { w: 450_000, d: 0.00040 }, // clean (~1.125e9)
  ];
  carpoolSteps.forEach((st, idx) => {
    const ts = t0 + (idx + 1) * 20 * 60_000;
    carpoolCalls.push({
      callId: `hc_${idx}`,
      accountEmail: carpoolEmail,
      model: 'Gemini 4 Neon (High)',
      inputTokens: st.w,
      outputTokens: 0,
      cacheReadTokens: 0,
      timestamp: ts - 30_000,
    });
    cFrac = Number((cFrac - st.d).toFixed(6));
    reconcileAccountQuotaCycles(carpoolStore, carpoolEmail, [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: cFrac, resetTime: resetIso }] },
    ], { now: ts, calls: carpoolCalls });
  });
  const totalW = carpoolSteps.reduce((a, b) => a + b.w, 0);
  const expectedLocal = totalW / 1.11e9;
  const gotDrop = carpoolStore.accounts[carpoolEmail].groups['gemini-models'].observedLocalDrop;
  assert.ok(
    gotDrop >= expectedLocal * 0.7 && gotDrop <= expectedLocal * 1.4,
    `expected carpool local drop near ${expectedLocal.toFixed(4)}, got ${gotDrop}`
  );
});

test('monotonic low-water mark eliminates stale-cache ping-pong duplicate drops while preserving rebound reset', () => {
  const email = 'pingpong@example.com';
  const resetIso = '2026-12-13T03:00:00Z';
  const t0 = Date.parse('2026-12-06T00:00:00Z');
  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  const calls = [];

  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls });

  // First real drop: 1.000 -> 0.990 (-0.010)
  calls.push({
    callId: 'pp_1',
    accountEmail: email,
    model: 'Gemini 4 Neon (XHigh)',
    inputTokens: 10_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    timestamp: t0 + 60_000,
  });
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.990, resetTime: resetIso }] },
  ], { now: t0 + 120_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].dropSamples.length, 1);
  assert.equal(store.accounts[email].groups['gemini-models'].minRemainingFraction, 0.990);

  // Stale cache from another window reports higher 0.995 -> must NOT rewind low-water mark
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.995, resetTime: resetIso }] },
  ], { now: t0 + 140_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].minRemainingFraction, 0.990);

  // Fresh window reports 0.990 again after another local call -> MUST NOT record a phantom duplicate 0.005 drop!
  calls.push({
    callId: 'pp_2',
    accountEmail: email,
    model: 'Gemini 4 Neon (XHigh)',
    inputTokens: 5_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    timestamp: t0 + 150_000,
  });
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.990, resetTime: resetIso }] },
  ], { now: t0 + 160_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].dropSamples.length, 1);
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.010);

  // Real new drop below low-water mark: 0.990 -> 0.985 (-0.005) records once and advances low-water mark
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.985, resetTime: resetIso }] },
  ], { now: t0 + 200_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].dropSamples.length, 2);
  assert.equal(store.accounts[email].groups['gemini-models'].dropSamples[1].d, 0.005);
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.015);
  assert.equal(store.accounts[email].groups['gemini-models'].minRemainingFraction, 0.985);

  // Full rebound reset still triggers even if a stale bounce nudged lastRemainingFraction above 0.95
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.940, resetTime: resetIso }] },
  ], { now: t0 + 300_000, calls });
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.955, resetTime: resetIso }] },
  ], { now: t0 + 320_000, calls });
  const beforeReboundId = store.accounts[email].groups['gemini-models'].cycleId;
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0 + 360_000, calls });
  assert.notEqual(store.accounts[email].groups['gemini-models'].cycleId, beforeReboundId);
  assert.equal(store.accounts[email].groups['gemini-models'].resetReason, 'fraction_rebounded');
});

test('delayed quota drop after user stops typing absorbs unpaid local carryDrop within 15m without crediting teammate excess', () => {
  const email = 'idle-lag@example.com';
  const resetIso = '2026-12-13T03:00:00Z';
  const t0 = Date.parse('2026-12-06T00:00:00Z');
  const store = { version: '1.0.0', updatedAt: '', accounts: {} };
  const calls = [];

  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 1.0, resetTime: resetIso }] },
  ], { now: t0, calls });

  // Establish clean ~1.0B rate across 3 normal intervals
  let rem = 1.0;
  for (let i = 0; i < 3; i++) {
    const ts = t0 + (i + 1) * 20 * 60_000;
    calls.push({
      callId: `base_${i}`,
      accountEmail: email,
      model: 'Gemini 4 Neon (XHigh)',
      inputTokens: 10_000_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      timestamp: ts - 30_000,
    });
    rem = Number((rem - 0.010).toFixed(6));
    reconcileAccountQuotaCycles(store, email, [
      { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: rem, resetTime: resetIso }] },
    ], { now: ts, calls });
  }
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.03);

  // Heavy burst (10M -> expected ~0.010) but Google initially settles only 0.001 (carry = 0.009)
  const tBurst = t0 + 80 * 60_000;
  calls.push({
    callId: 'burst_1',
    accountEmail: email,
    model: 'Gemini 4 Neon (XHigh)',
    inputTokens: 10_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    timestamp: tBurst - 30_000,
  });
  rem = Number((rem - 0.001).toFixed(6));
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: rem, resetTime: resetIso }] },
  ], { now: tBurst, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.031);

  // User stops typing (deltaW = 0); 5 minutes later, delayed drop 0.009 + teammate 0.040 = 0.049 arrives
  const tCatchUp = tBurst + 5 * 60_000;
  rem = Number((rem - 0.049).toFixed(6));
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: rem, resetTime: resetIso }] },
  ], { now: tCatchUp, calls });
  // Only our unpaid 0.009 carry is absorbed (total = 0.040), teammate's 0.040 is strictly excluded!
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.04);

  // Another idle drop 3 minutes later (carry already exhausted) must credit 0
  rem = Number((rem - 0.020).toFixed(6));
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: rem, resetTime: resetIso }] },
  ], { now: tCatchUp + 3 * 60_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.04);

  // Another partial burst whose catch-up arrives > 15m later must NOT absorb expired carry
  const tBurst2 = t0 + 140 * 60_000;
  calls.push({
    callId: 'burst_2',
    accountEmail: email,
    model: 'Gemini 4 Neon (XHigh)',
    inputTokens: 10_000_000,
    outputTokens: 0,
    cacheReadTokens: 0,
    timestamp: tBurst2 - 30_000,
  });
  rem = Number((rem - 0.001).toFixed(6));
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: rem, resetTime: resetIso }] },
  ], { now: tBurst2, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.041);

  rem = Number((rem - 0.020).toFixed(6));
  reconcileAccountQuotaCycles(store, email, [
    { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: rem, resetTime: resetIso }] },
  ], { now: tBurst2 + 20 * 60_000, calls });
  assert.equal(store.accounts[email].groups['gemini-models'].observedLocalDrop, 0.041);
});

test('isHydratedBackfill excludes bulk historical conversation replay from quota cycle, SSH heatmap, and turn triggers while preserving real calls', async () => {
  const email = 'backfill-guard@example.com';
  const resetIso = '2026-12-13T03:00:00Z';
  const t0 = Date.parse('2026-12-06T00:00:00Z');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hakimi-backfill-guard-'));
  try {
    // 1. handleRecordCalls must NOT trigger markConversationTurnCompleted or markRemoteHostTokenDirty for backfill-only batches
    const markedTurns = [];
    const markedDirty = [];
    const sshEvt = { sender: { id: 88 } };
    const allowLocal = () => new URL('https://127.0.0.1:45678/');
    const sshMeta = () => ({ kind: 'ssh', hostId: 'gpu-replay', label: 'GPU Replay' });

    const backfillCalls = Array.from({ length: 5 }, (_, i) => ({
      callId: `hist_backfill_${i}`,
      source: 'ssh',
      cascadeId: 'old-conv-uuid',
      model: 'Gemini 4 Neon (XHigh)',
      inputTokens: 1_000_000,
      outputTokens: 50_000,
      cacheReadTokens: 0,
      status: 'final',
      isHydratedBackfill: true,
      timestamp: t0 + 3600_000,
    }));

    const bfRes = await handleRecordCalls(sshEvt, backfillCalls, {
      isLocalMainFrameSender: allowLocal,
      getRemoteBackendForSender: sshMeta,
      getCachedRemoteHostEmail: () => email,
      recordOptions: { agDir: tmpDir },
      markConversationTurnCompleted: (h) => markedTurns.push(h),
      markRemoteHostTokenDirty: (h) => markedDirty.push(h),
    });
    assert.equal(bfRes.ok, true);
    assert.deepEqual(markedTurns, [], 'backfill-only batch must not burn quota forceRefresh cooldown');
    assert.deepEqual(markedDirty, [], 'backfill-only batch must not trigger SSH dirty resync');

    // 2. Backfill calls must NOT pollute quota cycle weightedTokens / dropSamples or SSH daily heatmap
    const res = await collectTokenHistoryAsync({
      agDir: tmpDir,
      agCliDir: path.join(tmpDir, 'cli'),
      force: true,
      now: t0 + 3700_000,
      userStatus: { userStatus: { email, userTier: { id: 'g1-ultra-tier', name: 'Google AI Ultra' } } },
      quotaSummary: { response: { groups: [{ displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.99, resetTime: resetIso }] }] } },
    });
    assert.equal(res.quotaCycleSummary.groups[0].weightedTokens, 0);
    assert.equal(res.quotaCycleSummary.groups[0].observedLocalDrop, 0);
    assert.equal(res.sources.ssh.hostsCount, 0, 'backfill-only SSH calls must not fabricate today heatmap totals');

    // 3. Real live call recorded earlier must NEVER be downgraded to isHydratedBackfill when reopened later
    recordModelCalls([
      {
        callId: 'real_live_1',
        source: 'ssh',
        remoteHostId: 'gpu-replay',
        model: 'Gemini 4 Neon (XHigh)',
        inputTokens: 200_000,
        outputTokens: 10_000,
        status: 'final',
        timestamp: t0 + 3800_000,
      },
    ], { agDir: tmpDir, accountEmail: email });
    recordModelCalls([
      {
        callId: 'real_live_1',
        source: 'ssh',
        remoteHostId: 'gpu-replay',
        model: 'Gemini 4 Neon (XHigh)',
        modelExactId: 'model_placeholder_m535',
        inputTokens: 200_000,
        outputTokens: 10_000,
        status: 'final',
        isHydratedBackfill: true,
        timestamp: t0 + 7200_000,
      },
    ], { agDir: tmpDir, accountEmail: email });
    const ledger = loadPricingLedger(tmpDir);
    assert.equal(ledger.calls.real_live_1.isHydratedBackfill, undefined);
    assert.equal(ledger.calls.real_live_1.timestamp, t0 + 3800_000);

    // 4. Renderer requestPoll tags >=4 timeless initial rows as isHydratedBackfill, then keeps subsequent new turns live,
    //    and leaves fresh conversations with <4 initial turns untagged
    const recordedBatches = [];
    let tickFn = null;
    let pollStep = 0;
    let acknowledge;
    const makeRow = (id, outTok) => ({
      chatModel: {
        modelDisplayName: 'Gemini 4 Neon (XHigh)',
        finishReason: 'STOP',
        usage: { responseId: id, inputTokens: 10000, outputTokens: outTok, cacheReadTokens: 0 },
      },
    });
    function* walkNodes(r) { yield r; for (const c of r.children) yield* walkNodes(c); }
    const fakeEl = (tag = 'div') => {
      const node = {
        tagName: String(tag).toUpperCase(), id: '', className: '', children: [], parentElement: null, hidden: false,
        shadowRoot: null, attributes: new Map(),
        style: { setProperty() {}, getPropertyValue() { return ''; }, removeProperty() {} },
        classList: { contains() { return false; }, add() {}, remove() {}, toggle() {} },
        get isConnected() { return true; },
        get textContent() { return ''; }, set textContent(_) {},
        set innerHTML(html) {
          this.children = [];
          const stripped = String(html || '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
          const tagRe = /<([a-z][a-z0-9-]*)\b([^>]*)>/gi;
          let m;
          while ((m = tagRe.exec(stripped)) !== null) {
            const ch = fakeEl(m[1]);
            const attrRe = /([a-zA-Z0-9_:-]+)(?:="([^"]*)")?/g;
            let am;
            while ((am = attrRe.exec(m[2] || '')) !== null) {
              if (am[1] === 'id') ch.id = am[2] ?? '';
              else if (am[1] === 'hidden') ch.hidden = true;
              ch.attributes.set(am[1], am[2] ?? '');
            }
            ch.parentElement = this;
            this.children.push(ch);
          }
        },
        attachShadow() { this.shadowRoot = fakeEl('shadow-root'); return this.shadowRoot; },
        appendChild(c) { c.parentElement = this; this.children.push(c); return c; },
        insertBefore(c) { c.parentElement = this; this.children.push(c); return c; },
        remove() {}, replaceChildren() { this.children = []; }, contains() { return false; }, closest() { return null; },
        setAttribute(k, v) { this.attributes.set(k, String(v)); if (k === 'id') this.id = String(v); if (k === 'hidden') this.hidden = true; },
        getAttribute(k) { return this.attributes.get(k) ?? null; },
        hasAttribute(k) { return this.attributes.has(k); },
        removeAttribute(k) { this.attributes.delete(k); if (k === 'hidden') this.hidden = false; },
        getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 32, right: 200, bottom: 32 }; },
        addEventListener() {}, removeEventListener() {},
        getElementById(id) { for (const n of walkNodes(this)) if (n.id === id) return n; return null; },
        querySelector() { return null; }, querySelectorAll() { return []; },
      };
      return node;
    };
    const doc = {
      hidden: false, documentElement: fakeEl('html'), head: fakeEl('head'), body: fakeEl('body'),
      createElement: fakeEl, createElementNS: (_ns, t) => fakeEl(t), createTextNode: () => fakeEl('#text'),
      getElementById: (id) => doc.body.getElementById(id), querySelector: () => null, querySelectorAll: () => [],
      addEventListener() {}, removeEventListener() {},
    };
    const sandbox = {
      console, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, RegExp, Promise, Error, URL, AbortController,
      document: doc,
      location: { protocol: 'https:', hostname: '127.0.0.1', pathname: '/c/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
      navigator: { platform: 'MacIntel', language: 'zh-CN' },
      localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); } },
      matchMedia: () => ({ matches: true, addEventListener: () => {} }),
      getComputedStyle: () => ({ backgroundColor: 'rgb(24,24,24)', display: 'block', visibility: 'visible', opacity: '1' }),
      setInterval: (fn, ms) => { if (ms === 500 && !tickFn) tickFn = fn; return 1; },
      clearInterval: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      contextMeterAPI: {
        getTokenHistory: async () => null,
        getSessionMetadata: async () => {
          pollStep += 1;
          if (pollStep === 1) {
            return {
              ok: true,
              data: {
                generatorMetadata: [
                  makeRow('r1', 100), makeRow('r2', 200), makeRow('r3', 300),
                  makeRow('r4', 400), makeRow('r5', 500),
                ],
              },
            };
          }
          if (pollStep === 2) {
            return {
              ok: true,
              data: {
                generatorMetadata: [
                  makeRow('r3', 300), makeRow('r4', 400), makeRow('r5', 500), makeRow('r6_new', 600),
                ],
              },
            };
          }
          if (pollStep === 4) return { ok:true, data:{generatorMetadata:[
            { ...makeRow('timestamped', 5), created_at:'2026-01-01T10:00:00Z' }, makeRow('old', 3)
          ]} };
          if (pollStep === 5) return { ok:true, data:{generatorMetadata:[
            makeRow('timestamped', 8), makeRow('old', 5), makeRow('new-turn', 9)
          ]} };
          if (pollStep === 6) return { ok:true, data:{generatorMetadata:[]} };
          if (pollStep === 7) return { ok:true, data:{generatorMetadata:[makeRow('first-turn', 6)]} };
          if ([8,9,11,14,15].includes(pollStep)) {
            const row=makeRow(pollStep>=14?'in-flight':'cache-only',4);
            row.chatModel.usage.inputTokens=15;
            row.chatModel.usage.cacheReadTokens=[8,14].includes(pollStep)?0:5;
            return {ok:true,data:{generatorMetadata:[row]}};
          }
          if (pollStep === 10) return {ok:true,data:{generatorMetadata:[]}};
          if (pollStep === 12) return {ok:true,data:{generatorMetadata:[makeRow('failed-on-old-page',7)]}};
          if (pollStep === 13) return {ok:true,data:{generatorMetadata:[makeRow('new-page',8)]}};
          if ([17,20].includes(pollStep)) return {ok:true,data:{generatorMetadata:[makeRow('previous-'+pollStep,6)]}};
          if (pollStep===22) return {ok:true,data:{generatorMetadata:[makeRow('   ',2)]}};
          if (pollStep===23) return {ok:true,data:{generatorMetadata:[
            makeRow('__proto__',3),makeRow('healthy-1',8),makeRow('@windows-ssh:reserved',2)
          ]}};
          if (pollStep===24) return {ok:true,data:{generatorMetadata:[makeRow('healthy-2',9)]}};
          if (pollStep>=16) return {ok:true,data:{generatorMetadata:[]}};
          return {
            ok: true,
            data: {
              generatorMetadata: [makeRow('fresh_1', 150), makeRow('fresh_2', 250)],
            },
          };
        },
        recordCalls: async (batch) => {
          recordedBatches.push(batch);
          if ([9,12,17,20].includes(pollStep)) return {ok:false,error:'offline fixture'};
          if (pollStep===14) return new Promise(resolve=>{acknowledge=resolve;});
          return { ok: true, changed: true };
        },
      },
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    const coreSrc = fs.readFileSync(path.join(ROOT, 'payload', 'dist', 'meter-core.js'), 'utf8');
    const rendererSrc = fs.readFileSync(path.join(ROOT, 'payload', 'dist', 'meter-renderer.js'), 'utf8');
    vm.runInNewContext(`${coreSrc}\n${rendererSrc}`, sandbox, { filename: 'backfill-renderer-test.js' });

    assert.equal(typeof tickFn, 'function');
    // Startup tick() already triggered initial poll #1
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.equal(recordedBatches.length, 1);
    assert.equal(recordedBatches[0].length, 5);
    assert.equal(recordedBatches[0].every((c) => c.isHydratedBackfill === true), true);

    // Advance clock past REQUEST_POLL_VISIBLE_MS (3000ms) for poll #2 -> new turn r6_new must NOT be marked backfill
    const origNow = Date.now;
    try {
      Date.now = () => origNow() + 10_000;
      tickFn();
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      assert.equal(recordedBatches.length, 2);
      assert.equal(recordedBatches[1].length, 1);
      assert.equal(recordedBatches[1][0].callId, 'r6_new');
      assert.equal(recordedBatches[1][0].isHydratedBackfill, undefined);

      // Switch to a brand-new conversation with only 2 turns (<4) -> must stay live (not backfill)
      sandbox.location.pathname = '/c/11111111-2222-3333-4444-555555555555';
      tickFn();
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      assert.equal(recordedBatches.length, 3);
      assert.equal(recordedBatches[2].length, 2);
      assert.equal(recordedBatches[2].every((c) => c.isHydratedBackfill === undefined), true);

      // Windows opens an isolated profile alongside a second, read-only history.
      sandbox.navigator = {platform:'Win32'};
      const poll = async (index, routeId) => {
        Date.now = () => origNow() + 10000 * index;
        if (routeId) sandbox.location.pathname = '/c/' + routeId;
        tickFn();
        await new Promise(r => setImmediate(r));
        await new Promise(r => setImmediate(r));
      };
      await poll(4,'aaaaaaaa-2222-3333-4444-555555555555');
      assert.deepEqual(Array.from(recordedBatches[3], c=>c.isHydratedBackfill),[true,true]);
      await poll(5);
      assert.deepEqual(Array.from(recordedBatches[4], c=>c.isHydratedBackfill),[true,true,undefined]);
      await poll(6,'bbbbbbbb-2222-3333-4444-555555555555');
      assert.equal(recordedBatches.length,5);
      await poll(7);
      assert.equal(recordedBatches[5][0].callId,'first-turn');
      assert.equal(recordedBatches[5][0].isHydratedBackfill,undefined);
      await poll(8);
      await poll(9);
      await poll(10); // Retry the failed correction even outside the host lookback.
      await poll(11); // Acknowledged sample must not be sent again.
      assert.equal(recordedBatches.length,9);
      assert.deepEqual(recordedBatches.slice(6).map(batch=>batch[0].cacheReadTokens),[0,5,5]);
      assert.ok(recordedBatches.slice(6).every(batch=>batch[0].callId==='cache-only' &&
        !batch[0].isHydratedBackfill && batch[0].outputTokens===4));
      await poll(12);
      await poll(13,'cccccccc-2222-3333-4444-555555555555');
      assert.deepEqual(Array.from(recordedBatches[10], c=>c.callId),['new-page']);
      await poll(14);
      await poll(15);
      assert.equal(recordedBatches.length,12);
      acknowledge({ok:true,changed:true});
      await new Promise(r=>setImmediate(r));
      assert.deepEqual(recordedBatches.slice(11).map(batch=>batch[0].cacheReadTokens),[0,5]);
      const transition = planStatus=>sandbox.__AGContextMeter.setTokenHistoryForTest({planStatus});
      transition({email:'first@example.invalid'});
      await poll(16);
      await poll(17);
      transition({email:'first@example.invalid',isArchiveFallback:true});
      transition({email:'second@example.invalid'});
      await poll(18);
      transition(null);
      await poll(19);
      await poll(20);
      transition({email:'third@example.invalid'});
      await poll(21);
      assert.deepEqual(recordedBatches.slice(13).map(batch=>batch[0].callId),['previous-17','previous-20']);
      await poll(22);
      await poll(23);
      await poll(24);
      assert.deepEqual(recordedBatches.slice(15).map(batch=>Array.from(batch,c=>c.callId)),[['healthy-1'],['healthy-2']]);
    } finally {
      Date.now = origNow;
    }
    sandbox.__AGContextMeter.dispose();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
