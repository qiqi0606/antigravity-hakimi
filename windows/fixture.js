'use strict';
// Loaded only by the hosted Edge fixture. All numbers are synthetic.
// No account, local RPC, project, session or official application is involved.
(async()=>{
  const checks={};
  const settle=()=>new Promise(resolve=>setTimeout(resolve,200));
  const metrics={scale:window.devicePixelRatio};
  function visible(node) {
    if (!node || node.hidden) return false;
    const rect=node.getBoundingClientRect(), style=getComputedStyle(node);
    return rect.width>0 && rect.height>0 && rect.bottom>0 && rect.top<innerHeight &&
      rect.left<innerWidth && rect.right>0 && style.display!=='none' && style.visibility==='visible' &&
      parseFloat(style.opacity)>0;
  }
  try {
    const api=globalThis.__AGContextMeter;
    checks.renderer=!!api;
    const snapshot=()=>api.getModelQuotaStateForTest();
    function inject(remainingFraction) {
      const date=new Date().toISOString().slice(0,10);
      api.applyTokenHistoryPayload({
        summary:{grandTotalTokens:1000,totalInputTokens:600,totalOutputTokens:200,totalCacheTokens:200},
        dailyMap:{[date]:{total:1000,input:600,output:200,cache:200,steps:1}},
        rawPlanStatus:{status:'identified',modelQuotaGroups:[{displayName:'Gemini Models',
          buckets:[{window:'weekly',remainingFraction,resetTime:new Date(Date.now()+86400000).toISOString()},
            {window:'5h',remainingFraction:.12,resetTime:new Date(Date.now()+3600000).toISOString()}]}]},
      });
      api.renderModelQuotaForTest(true);
      return snapshot();
    }
    await settle();
    const before=inject(.62);
    const meter=document.getElementById('ag-context-meter');
    const card=document.getElementById('ag-model-quota-host');
    const quota=id=>card.shadowRoot.getElementById('model-quota-'+id);
    const top=id=>meter.shadowRoot.getElementById(id);
    const checkDock=()=>card.parentElement===document.querySelector('nav') &&
      card.nextElementSibling?.tagName==='FOOTER' && !meter.contains(card);
    checks.placement=checkDock() && before.dock==='sidebar';
    checks.week=before.progressValue===38 && before.cardVisible && !before.minimized;
    checks.hour=before.progress5hValue===88 && before.show5hRow && before.state5h==='warn';
    checks.defaultShare=!before.localShareVisible;
    metrics.before=before.progressValue;
    quota('display-mode').click();
    checks.remaining=snapshot().progressValue===62 && snapshot().progress5hValue===12;
    quota('display-mode').click();
    quota('toggle-5h').click();
    checks.collapse=!snapshot().show5hRow && snapshot().alertDot5hVisible;
    quota('minimize').click();
    checks.singleRing=snapshot().minimized && snapshot().dotVisible && !snapshot().dotInnerVisible;
    quota('dot').click();
    quota('toggle-5h').click();
    quota('minimize').click();
    checks.doubleRing=snapshot().dotVisible && snapshot().dotInnerVisible;
    quota('dot').click();
    await api.setPanelLanguage('en',{persist:false});
    checks.english=/week/i.test(snapshot().primaryTitle);
    await api.setPanelLanguage('zh-CN',{persist:false});
    checks.chinese=snapshot().primaryTitle==='本周';
    const after=inject(.47);
    metrics.after=after.progressValue;
    checks.refresh=after.progressValue===53 && after.cardVisible && after.show5hRow;
    api.setTheme('light');
    checks.light=api.theme()==='light';
    api.setTheme('dark');
    checks.dark=api.theme()==='dark';
    top('badge').click();
    await settle();
    checks.panel=visible(top('panel'));
    top('badge-tokens').click();
    await settle();
    checks.history=visible(top('panel-tokens')) && top('panel').hidden;
    for (const view of ['daily','weekly','monthly','yearly','cum']) {
      const btn=top('h-tab-'+view);
      btn.click();
      checks[view]=api.getActiveHeatView()===view && btn.getAttribute('aria-selected')==='true' &&
        getComputedStyle(top('h-'+view+'-box')).display!=='none';
    }
    top('badge-tokens').click();
    await settle();
    api.ensureAlive();
    checks.topbar=visible(top('badge')) && visible(meter);
    checks.card=visible(card) && visible(quota('progress')) && checkDock();
    checks.unique=document.querySelectorAll('#ag-context-meter').length===1 &&
      document.querySelectorAll('#ag-model-quota-host').length===1;
    checks.completed=true;
  } catch (error) {
    checks.completed=false;
    metrics.failure=error instanceof TypeError ? 'type' : error instanceof ReferenceError ? 'reference' : 'other';
  }
  const result=JSON.stringify({checks,metrics});
  const beacon=document.createElement('img');
  beacon.hidden=true;
  beacon.src='/fixture-result/'+location.pathname.slice(1)+'?data='+encodeURIComponent(result);
  document.body.appendChild(beacon);
})();
