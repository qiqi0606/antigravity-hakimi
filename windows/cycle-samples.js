'use strict';
// Offline inputs for the hosted Edge page. Reuse the actual accounting model
// without opening a profile, reading an account or persisting any settings.
const cycle=require('../payload/dist/meter-quota-cycle');

function samples(now=Date.now()) {
  const accountEmail='cycle-fixture@example.invalid';
  const store={version:cycle.QUOTA_CYCLE_SCHEMA_VERSION,updatedAt:'',accounts:{}};
  const hour=3600000;
  const pools=remainingFraction=>[{displayName:'Gemini Models',buckets:[
    {window:'weekly',remainingFraction,resetTime:new Date(now+24*hour).toISOString()},
    {window:'5h',remainingFraction:.12,resetTime:new Date(now+hour).toISOString()}
  ]}];
  const calls=[{callId:'synthetic-cycle',source:'desktop',accountEmail,status:'final',
    model:'Gemini 4 Neon (High)',inputTokens:600,outputTokens:200,cacheReadTokens:200,
    created_at:new Date(now-hour).toISOString(),timestamp:now-hour}];
  cycle.reconcileAccountQuotaCycles(store,accountEmail,pools(.88),{now:now-2*hour,calls:[]});
  const quotaGroups=pools(.47);
  cycle.reconcileAccountQuotaCycles(store,accountEmail,quotaGroups,{now,calls});
  const snapshot=()=>cycle.buildQuotaCycleSummary({store,accountEmail,quotaGroups,calls,now});
  const start=snapshot();
  const configure=patch=>{
    const result=cycle.updateAccountQuotaShareConfig(store,accountEmail,{groups:{'gemini-models':patch}});
    if (!result.ok) throw Error('Synthetic cycle configuration rejected');
    return snapshot();
  };
  const saved=configure({warnThresholdPct:45});
  const manual=configure({referenceWeightedTokens:Math.round(saved.groups[0].weightedTokens/.48)});
  const auto=configure({referenceWeightedTokens:null});
  const single=configure({referenceWeightedTokens:auto.groups[0].suggestedReferenceWeightedTokens});
  if (!cycle.manualResetAccountQuotaCycle(store,accountEmail,{quotaGroups,now}).ok) {
    throw Error('Synthetic cycle reset rejected');
  }
  return {quotaGroups,start,saved,manual,auto,single,reset:snapshot()};
}
module.exports={samples};
