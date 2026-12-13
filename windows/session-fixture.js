'use strict';
// Standalone synthetic page. Supply data at the same boundary as the Windows
// preload before loading the renderer. Never inject state into a running app.
(()=>{
  const scene='session';
  const key=location.pathname.slice(1);
  if (document.documentElement.dataset.scene!==scene || location.hostname!=='127.0.0.1' ||
      location.protocol!=='http:' || !/^[a-f0-9-]{36}$/.test(key) || !/^Win/i.test(navigator.platform) ||
      window.contextMeterAPI || window.__AGContextMeter || window.__AGContextMeterLive) throw Error('Wrong fixture');
  const checks={};
  const metrics={scene,scale:window.devicePixelRatio,timeline:[]};
  const calls=[],historySteps=[],polls=[];
  const start=Date.now();
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function row(index,inputTokens,cacheReadTokens,outputTokens) {
    return {chatModel:{model:'Gemini 4 Neon',timeToFirstToken:'1s',streamingDuration:'3s',
      chatStartMetadata:{contextWindowMetadata:{maxContextTokens:100000}},
      usage:{responseId:'offline-turn-'+index,inputTokens,cacheReadTokens,outputTokens}}};
  }
  const rows=[row(1,19800,0,200),row(2,35000,4600,400),
    {chatModel:{model:'Gemini 4 Neon',error:'ECONNRESET',usage:{responseId:'offline-failed'}}},
    row(3,14850,44550,600)];
  let stage=0;
  window.contextMeterAPI=Object.freeze({
    async getTokenHistory(force) {
      historySteps.push({stage,force});
      const [week,hour,total]=[[.62,.72,20000],[.54,.12,60000],[.47,.1,120000]][stage];
      const planStatus={email:'offline@example.invalid',status:'identified',tierName:'Offline'};
      const rawPlanStatus={...planStatus,modelQuotaGroups:[{displayName:'Gemini Models',buckets:[
        {window:'weekly',remainingFraction:week,resetTime:new Date(start+86400000).toISOString()},
        {window:'5h',remainingFraction:hour,resetTime:new Date(start+3600000).toISOString()}]}]};
      return {ok:true,data:{planStatus,rawPlanStatus,summary:{grandTotalTokens:total},
        dailyMap:{'2026-11-13':{total,input:total,cache:0,output:0,steps:stage+1}}}};
    },
    async getSessionMetadata({cascadeId,generatorMetadataOffset:offset}) {
      polls.push({at:Date.now(),cascadeId,offset});
      return {ok:true,data:{generatorMetadata:rows.slice(offset,polls.length)}};
    },
    async recordCalls(batch) {
      for (const record of batch) calls.push({id:record.callId,backfill:record.isHydratedBackfill===true});
      const changed=batch.some(record=>record.callId==='offline-turn-'+(stage+2));
      if (changed) stage++;
      return {ok:true,changed};
    },
  });
  window.addEventListener('DOMContentLoaded',async()=>{
    const meter=document.getElementById('ag-context-meter');
    const card=document.getElementById('ag-model-quota-host');
    const top=id=>meter.shadowRoot.getElementById(id);
    const quota=id=>card.shadowRoot.getElementById('model-quota-'+id);
    const text=id=>top(id).textContent.trim();
    const pct=id=>Number.parseInt(quota(id).getAttribute('aria-valuenow'),10);
    const seen=node=>{
      const r=node.getBoundingClientRect(),style=getComputedStyle(node);
      return !node.hidden && style.visibility==='visible' && Number(style.opacity)>0 &&
        r.width>0 && r.height>0 && r.top>=0 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
    };
    const countersVisible=()=>['badge-pct-val','speed-amount','cache-amount','token-amount'].every(id=>seen(top(id))) &&
      seen(quota('progress')) && seen(quota('5h-progress'));
    const compact=()=>meter.dataset.layout==='compact';
    const badgeSpeed=n=>String(n)+(compact()?'':' tok/s');
    const badgeCache=n=>(compact()?'':'缓存 ')+n+'%';
    const idleSpeed=()=>text('speed-amount')===badgeSpeed('--');
    const idleCache=()=>text('cache-amount')===badgeCache('--');
    function sample() {
      const network=text('badge-pct-val')==='网络';
      const speed=idleSpeed()?null:parseInt(text('speed-amount'),10);
      const cache=idleCache()?null:Math.round(parseFloat(text('cache-val'))*10);
      metrics.timeline.push([
        network?null:parseInt(text('badge-pct-val'),10),speed,cache,
        pct('progress'),pct('5h-progress'),parseFloat(text('token-amount')),
      ]);
      if (!countersVisible()) return false;
      if (network) return idleSpeed() && idleCache();
      return Number.isFinite(speed) && Number.isFinite(cache) &&
        text('speed-amount')===badgeSpeed(speed) && text('cache-amount')===badgeCache(Math.round(cache/10));
    }
    async function until(fn) {
      while (!fn()) {
        if (Date.now()-start>14000) throw Error('Timed out');
        await delay(50);
      }
      await delay(150);
    }
    try {
      checks.renderer=Boolean(window.__AGContextMeter && meter && card);
      await until(()=>pct('progress')===38 && meter.dataset.hasSession==='false');
      metrics.before=pct('progress');
      checks.home=countersVisible() && text('badge-pct-val')==='--%' && idleSpeed() && idleCache();
      // Let the normal 500 ms tick discover the chat and the normal 3 s
      // scheduler pick up later rows. No direct tick, render or refresh calls.
      history.replaceState(null,'','/c/'+key);
      await until(()=>polls.length>=1);
      checks.cold=sample() && meter.dataset.hasSession==='true' && top('badge-cache').dataset.cacheState==='cold' &&
        text('cache-amount').endsWith('0%') && text('speed-val')==='50 tok/s' && text('speed-duration')==='4s' &&
        text('speed-ttft')==='1s' && text('token-amount')==='20.0K';
      await until(()=>polls.length>=2);
      checks.low=sample() && top('badge-cache').dataset.cacheState==='low' &&
        text('cache-amount').endsWith('12%') && text('speed-val')==='100 tok/s' && text('token-amount')==='60.0K';
      await until(()=>polls.length>=3);
      checks.idleBadges=idleSpeed() && idleCache() && text('overflow-speed-val')==='-- tok/s' &&
        text('overflow-cache-val')==='--%';
      checks.network=sample() && text('amount')==='网络故障' && text('badge-pct-val')==='网络' &&
        text('speed-val')==='—' && text('cache-val')==='—' && top('badge-cache').dataset.cacheState==='idle';
      await until(()=>polls.length>=4);
      checks.recovery=sample() && top('badge-cache').dataset.cacheState==='high' &&
        text('cache-amount').endsWith('75%') && text('speed-val')==='150 tok/s' && text('token-amount')==='120.0K';
      metrics.after=pct('progress');
      checks.polling=polls.length===4 && polls.every(({cascadeId,at,offset},i)=>cascadeId===key &&
        offset===0 && (!i || (at-polls[i-1].at>=3000 && at-polls[i-1].at<=4000)));
      checks.receipts=calls.length===3 && calls.every(({id,backfill},i)=>id==='offline-turn-'+(i+1) && backfill===(i===0));
      checks.history=historySteps.length===3 && historySteps.every(({stage,force},i)=>stage===i && force===false);
      checks.unique=document.querySelectorAll('#ag-context-meter').length===1 &&
        document.querySelectorAll('#ag-model-quota-host').length===1 && meter.isConnected && card.isConnected;
      top('badge').click();
      await delay(300);
      checks.detail=seen(top('panel')) && seen(top('speed-val')) && text('speed-val')==='150 tok/s';
      checks.completed=true;
    } catch (error) {
      checks.completed=false;
      metrics.failure=error instanceof TypeError?'type':error instanceof ReferenceError?'reference':'other';
    }
    const beacon=document.createElement('img');
    beacon.hidden=true;
    beacon.src='/fixture-result/'+key+'?data='+encodeURIComponent(JSON.stringify({checks,metrics}));
    document.body.append(beacon);
  },{once:true});
})();
