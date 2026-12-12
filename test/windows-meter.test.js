'use strict';
// Shared application code, fixed data only. These tests cannot establish that
// a signed-in host sends the same events or that a real window is attached.
const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('../payload/dist/meter-core');

test('context actual includes cached input and output, estimates do not produce an actual percentage',()=>{
  const chatModel={model:'fixture',usage:{inputTokens:'200',cacheReadTokens:500,outputTokens:100},
    chatStartMetadata:{contextWindowMetadata:{maxContextTokens:1600,estimatedTokensUsed:900}}};
  const sample=core.summarize({chatModel});
  assert.deepEqual([sample.used,sample.input,sample.cached,sample.output,sample.percent,sample.estimate],[800,700,500,100,50,900]);
  const retry=core.summarize({chatModel:{...chatModel,retryInfos:[{error:'context deadline exceeded'}]}},
    {previousValidContext:sample});
  assert.deepEqual([retry.actual,retry.status,retry.percent,retry.cache.hitRate],[800,'network',50,71.4]);
  const overflow=core.summarize({chatModel:{error:'maximum context length is 1,600'}},{previousValidContext:sample});
  assert.deepEqual([overflow.exceeded,overflow.serviceLimit,overflow.actual,overflow.percent],[true,1600,null,null]);
  const estimated=core.summarize({chatModel:{chatStartMetadata:chatModel.chatStartMetadata}});
  assert.deepEqual([estimated.status,estimated.used,estimated.percent],['estimated',900,null]);
  assert.equal(core.summarize({}),null);
});
test('failure priority, retry delay, diagnostic length and empty status match baseline',()=>{
  const cases=[
    ['input token count exceeds limit of 128,000','context_overflow','exceeded'],
    ['quota exhausted 429','quota_exhausted','quota_exhausted'],
    ['429 retry in 1.5s','rate_limited','rate_limited'],
    ['request was aborted','canceled','canceled'],
    ['401','auth_error','auth_error'],
    ['503 Bad Gateway','service_unavailable','service_unavailable'],
    ['context deadline exceeded','network_error','network'],
    ['unclassified synthetic failure','unknown','failed'],
  ];
  for (const [error,kind,status] of cases) {
    const item=core.summarize({chatModel:{error}});
    assert.equal(item.errorClassification.kind,kind);
    assert.equal(item.status,status);
  }
  assert.equal(core.classifyRequestError('').kind,'none');
  assert.equal(core.classifyRequestError(cases[2][0]).retryAfterSec,1.5);
  const sanitized=core.classifyRequestError('https://example.invalid/trace?test=1 '+'x'.repeat(200)).diagnostic;
  assert.equal(sanitized.length,120);
  assert.equal(sanitized.startsWith('<API> '),true);
  assert.ok(!sanitized.includes('example.invalid'));
});
test('cache boundary includes 12k input, distinguishes first turn, threshold equality and zero values',()=>{
  const level=(plain,cached,turnCount=2)=>core.computeCacheMetrics(plain,cached,{turnCount})?.level;
  assert.equal(level(0,0),undefined);
  assert.equal(level(11999,0),'cold');
  assert.equal(level(12000,0),'good');
  assert.equal(level(20000,0,1),'cold');
  assert.equal(level(15000,0),'warn');
  assert.equal(level(20000,0),'low');
  assert.equal(level(21000,7000),'warn');
  assert.equal(level(15000,15000),'good');
  assert.equal(level(5000,15000),'high');
});
test('output throughput separates first token latency from streaming duration',()=>{
  const chatModel={usage:{outputTokens:120,inputTokens:2000,cacheReadTokens:3000,
    thinkingOutputTokens:20,responseOutputTokens:100},timeToFirstToken:'0.50s',streamingDuration:'1.5s'};
  const {speed}=core.summarize({chatModel});
  assert.deepEqual(speed,{tps:60,streamingTps:80,duration:2,ttft:.5,streamingSec:1.5,
    outputTokens:120,thinkingTokens:20,responseTokens:100});
  assert.equal(core.summarize({chatModel:{...chatModel,streamingDuration:0.05}}).speed.streamingTps,null);
  assert.equal(core.parseDurationSec('bad'),null);
});
test('exact model groups keep at most 200 valid samples sorted by time and respect period and origin',()=>{
  const nowMs=Date.UTC(2026,11,1),day=86400000;
  const sample={modelExactId:'example-high',status:'final',timestamp:nowMs,ttftSec:1,durationSec:2,
    outputTokens:60,inputTokens:100,cacheReadTokens:200};
  const base=[sample,{...sample,outputTokens:20,ttftSec:0},{...sample,status:'pending'},
    {...sample,isSynthetic:true},{...sample,isEstimated:true},{...sample,durationSec:0},
    {...sample,timestamp:nowMs-8*day},{...sample,origin:'speed-test'},
    {...sample,modelExactId:'example-low',outputTokens:12},{...sample,timestamp:nowMs-31*day}];
  const groups=core.summarizeSpeedByModel(base,{days:'7',origin:'chat',nowMs});
  assert.equal(groups.length,2);
  const [high,low]=groups;
  assert.deepEqual([high.count,high.lowSample,high.medianTps,high.medianTtft,high.medianInputTokens],[2,true,20,.5,300]);
  assert.equal(low.modelExactId,'example-low');
  assert.equal(core.summarizeSpeedByModel(base,{days:'30',nowMs})[0].count,4);
  assert.equal(core.summarizeSpeedByModel(base,{days:'all',nowMs})[0].count,5);
  const calls=Array.from({length:201},(_,i)=>({...sample,timestamp:nowMs-i}));
  const [group]=core.summarizeSpeedByModel(calls);
  assert.equal(group.count,200);
  assert.equal(group.samples[0].ts,nowMs-199);
  assert.equal(group.samples.at(-1).ts,nowMs);
});
test('heat levels and pure token summary distinguish active days and elapsed days',()=>{
  assert.deepEqual([0,1,2999999,3000000,15000000,60000000].map(n=>core.getLvlForRange(n)),[0,1,1,2,3,4]);
  assert.deepEqual([0,1,2,3,4].map(n=>core.getLvlForRange(n,'week',4)),[0,1,2,3,4]);
  const dates=['2026-01-31','2026-02-01','2026-02-02','2026-02-03'];
  const daily={[dates[0]]:{input:10,cache:60,output:10,total:80},[dates[2]]:{input:30,cache:0,output:10,total:40}};
  const result=core.calculateIntervalTokens(daily,dates,{todayStr:dates[2]});
  assert.deepEqual(result,{totalTokens:120,inputTokens:40,cacheTokens:60,outputTokens:20,
    cacheHitRate:60,pastDays:3,activeDays:2,dailyAverageTokens:40,activeDailyAverageTokens:60});
  assert.equal(core.calculateIntervalTokens({},dates,{todayStr:dates[2]}).cacheHitRate,null);
});

