'use strict';
// Runs on a blank, synthetic loopback document in a fresh hosted browser profile.
// This script is never packaged, injected into the app or connected to a user.
(()=>{
  const {scene,theme}=document.documentElement.dataset;
  const key=location.pathname.slice(3);
  if (location.hostname!=='127.0.0.1' || location.protocol!=='http:' ||
      !/^\/c\/[0-9a-f-]{36}$/.test(location.pathname) || !/^Win/i.test(navigator.platform) ||
      window.contextMeterAPI || window.__AGContextMeterLive || window.__AGContextMeter) throw Error('Expected clean fixture');
  const Clock=Date;
  const reference=Clock.UTC(2026,10,19,10,30);
  window.Date=class extends Clock {
    constructor(...args) { super(...(args.length ? args : [reference])); }
    static now() { return reference; }
  };
  const day=n=>new Clock(reference-n*86400000).toISOString().slice(0,10);
  const dailyMap={};
  for (const [n,total] of [[0,60000],[1,36000],[4,18000],[15,6000]]) {
    dailyMap[day(n)]={total,input:total*.6,cache:total*.3,output:total*.1,steps:1};
  }
  const planStatus={status:'identified',email:'layout@example.invalid',tierName:'Offline',updatedAt:reference};
  const rawPlanStatus={...planStatus,modelQuotaGroups:[{displayName:'Gemini Models',buckets:[
    {window:'weekly',remainingFraction:.47,resetTime:new Clock(reference+86400000).toISOString()},
    {window:'5h',remainingFraction:.1,resetTime:new Clock(reference+3600000).toISOString()}]}]};
  const historyData={planStatus,rawPlanStatus,dailyMap,firstUseDate:day(15),
    summary:{grandTotalTokens:120000,totalInputTokens:72000,totalCacheTokens:36000,
      totalOutputTokens:12000,todayTokens:60000,monthTokens:120000,yearTokens:120000,totalSteps:4}};
  const row={chatModel:{model:'Gemini 4 Neon',timeToFirstToken:'1s',streamingDuration:'3s',
    chatStartMetadata:{contextWindowMetadata:{maxContextTokens:100000}},
    usage:{responseId:'offline-style-turn',inputTokens:14850,cacheReadTokens:44550,outputTokens:600}}};
  const platform=scene==='platform' ? platformScenario(planStatus) : null;
  window.contextMeterAPI=Object.freeze({
    ...platform?.bridge,
    getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[structuredClone(row)]}}),
    getTokenHistory:async()=>({ok:true,data:structuredClone(historyData)}),
    recordCalls:async()=>({ok:true,changed:false}),
  });
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const compare={scene,theme,scale:devicePixelRatio,viewport:[innerWidth,innerHeight],parts:{},ready:false};
  window.addEventListener('DOMContentLoaded',async()=>{
    try {
      const api=window.__AGContextMeter;
      const host=id=>document.getElementById(id).shadowRoot;
      const top=id=>host('ag-context-meter').getElementById(id);
      const quota=id=>host('ag-model-quota-host').getElementById('model-quota-'+id);
      const shortcut=id=>host('ag-model-shortcuts-host').getElementById(id);
      const visible=node=>{
        if (!node || node.hidden) return false;
        const style=getComputedStyle(node),box=node.getBoundingClientRect();
        return style.visibility==='visible' && Number(style.opacity)>0 && box.width>0 && box.height>0 &&
          box.x>=-.01 && box.y>=-.01 && box.right<=innerWidth+.01 && box.bottom<=innerHeight+.01;
      };
      const measured=new Map();
      function inspect(node,alias) {
        const id=alias || node?.id;
        measured.set(id,node);
        if (!id || !visible(node)) throw Error('visibility:'+(id||'unknown'));
        const box=node.getBoundingClientRect(),style=getComputedStyle(node);
        const properties=['display','fontFamily','fontSize','fontWeight','lineHeight','letterSpacing','color',
          'backgroundColor','backgroundImage','border','borderRadius','boxShadow','padding','gap','opacity','textAlign'];
        compare.parts[id]={rect:[box.x,box.y,box.width,box.height],css:properties.map(name=>style[name])};
      }
      function press(node) {
        if (!visible(node) || node.disabled) throw Error('control:'+(node?.id||'unknown'));
        const box=node.getBoundingClientRect();
        if (!node.contains(node.getRootNode().elementFromPoint(box.x+box.width/2,box.y+box.height/2))) {
          throw Error('obstructed:'+node.id);
        }
        node.click();
      }
      await delay(750);
      if (scene==='auto') {
        // Exercise the normal observer instead of explicitly setting the theme.
        const switchTo=async name=>{
          document.body.className='theme-'+name;
          await delay(300);
          const meter=document.getElementById('ag-context-meter');
          const card=document.getElementById('ag-model-quota-host');
          if (api.theme()!==name || meter.getAttribute('data-theme')!==name ||
              card.getAttribute('data-theme')!==name) throw Error('theme:host');
          return getComputedStyle(meter).color;
        };
        const reverse=theme==='light'?'dark':'light';
        const before=await switchTo(reverse);
        const after=await switchTo(theme);
        if (!before || !after || before===after) throw Error('theme:paint');
        compare.themeColors=[before,after];
      } else api.setTheme(theme);
      await delay(350);
      if (api.theme()!==theme) throw Error('theme:requested');
      if (platform) await platform.observe({api,top,quota,host,press,inspect,visible,delay,compare,theme});
      else if (scene==='history') press(top('badge-tokens'));
      else if (scene==='shortcuts') press(quota('shortcuts-btn'));
      else if (scene==='remaining') press(quota('display-mode'));
      else if (scene==='minimized') press(quota('minimize'));
      else {
        press(top('badge'));
        await delay(300);
        if (scene==='speed' || scene==='settings') press(top('tab-ctx-'+scene));
        if (scene==='palette') {
          press(top('btn-panel-palette'));
          await delay(300);
          top('swatch-ringUsed').scrollIntoView({block:'center',behavior:'instant'});
        }
      }
      await document.fonts.ready;
      await delay(800);
      // Force layout in each shadow tree. A virtual clock can otherwise take
      // its screenshot on the first frame of the 280ms quota transition.
      if (platform) for (const root of [document,...Array.from(document.querySelectorAll('*'),el=>el.shadowRoot).filter(Boolean)]) {
        (root.host || document.body).getBoundingClientRect();
        for (const animation of root.getAnimations?.() || []) {
          if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) animation.finish();
        }
      }
      await delay(120);
      if (scene==='settings' || scene==='palette') {
        const title=top('btn-collapse-cli-unlock').querySelector('[data-i18n="settings.cliUnlock.title"]');
        if (document.documentElement.dataset.control==='label') {
          // Only the extra offline control uses identical text. Raw PNGs and
          // their full deltas remain untouched and are always recorded first.
          if (title.textContent.trim()!=='⌨️ agy CLI 地区解锁') throw Error('data:reference');
          title.textContent='⌨️ agy CLI / VS Code';
          await document.fonts.ready;
        }
        const range=document.createRange();
        range.selectNodeContents(title);
        const {left,top:y,right,bottom}=range.getBoundingClientRect();
        const style=getComputedStyle(title);
        compare.cli={text:title.textContent.trim(),rect:[left,y,right,bottom],
          css:[style.color,style.fontFamily,style.fontSize,style.fontWeight,style.lineHeight,style.letterSpacing]};
      }
      function inspectScene() {
        for (const id of ['badge','badge-pct-val','badge-speed','badge-cache','badge-tokens','token-amount']) inspect(top(id));
        if (top('badge-pct-val').textContent.trim()!=='60%' || top('token-amount').textContent.trim()!=='120.0K') {
          throw Error('data:counters');
        }
        if (scene==='minimized') {
          inspect(quota('dot'));
          if (!api.getModelQuotaStateForTest().dotInnerVisible) throw Error('data:double-ring');
        } else {
          for (const id of ['progress','5h-progress','display-mode','minimize','shortcuts-btn']) inspect(quota(id));
          const remaining=scene==='remaining';
          for (const [id,percent] of [['progress',remaining?47:53],['5h-progress',remaining?10:90]]) {
            const fill=quota(id+'-fill');
            if (platform) for (const animation of fill.getAnimations()) animation.finish();
            inspect(fill);
            const expected=quota(id).getBoundingClientRect().width*percent/100;
            if (Math.abs(fill.getBoundingClientRect().width-expected)>.05) throw Error('data:fill');
          }
          if (+quota('progress').getAttribute('aria-valuenow')!==(remaining?47:53) ||
              +quota('5h-progress').getAttribute('aria-valuenow')!==(remaining?10:90)) throw Error('data:quota');
        }
        if (scene==='shortcuts') {
          inspect(shortcut('model-shortcuts-popover'));
          inspect(shortcut('ms-close'));
        } else if (scene==='history') {
          for (const id of ['panel-tokens','close-tokens','t-total-val','t-total-sub','h-tab-daily']) inspect(top(id));
        } else if (scene==='context' || scene==='auto' || scene==='speed' || scene==='settings' || scene==='palette') {
          for (const id of ['panel','close','tab-ctx-session','tab-ctx-speed','tab-ctx-settings']) inspect(top(id));
          if (scene==='context' || scene==='auto') {
            for (const id of ['speed-val','cache-val','key-used','key-limit','key-remaining']) inspect(top(id));
          } else if (scene==='palette') inspect(top('swatch-ringUsed'));
          else if (scene==='settings') inspect(top('btn-collapse-hakimi-upgrade'));
          else if (top('tab-ctx-speed').getAttribute('aria-selected')!=='true') throw Error('control:speed');
        }
      }
      inspectScene();
      compare.ready=true;
      window.hakimiFixtureSample=()=>{
        try {
          if (api.theme()!==theme) throw Error('theme:changed');
          for (const [id,node] of measured) {
            if (!node.isConnected) throw Error('control:detached');
            inspect(node,id);
          }
          inspectScene();
          if (compare.cli) {
            const title=top('btn-collapse-cli-unlock').querySelector('[data-i18n="settings.cliUnlock.title"]');
            const range=document.createRange();
            range.selectNodeContents(title);
            const {left,top:y,right,bottom}=range.getBoundingClientRect();
            const style=getComputedStyle(title);
            compare.cli={text:title.textContent.trim(),rect:[left,y,right,bottom],
              css:[style.color,style.fontFamily,style.fontSize,style.fontWeight,style.lineHeight,style.letterSpacing]};
          }
          return {...compare,scale:devicePixelRatio,viewport:[innerWidth,innerHeight]};
        } catch (error) {
          const failure=/^(control|obstructed|theme|visibility|data):[a-z0-9-]+$/i.test(error.message) ? error.message : 'control:sample';
          return {...compare,ready:false,failure};
        }
      };
    } catch (e) {
      compare.failure=/^(control|obstructed|theme|visibility|data):[a-z0-9-]+$/i.test(e.message) ? e.message : e.name;
    }
    if (!compare.ready) window.hakimiFixtureSample=()=>compare;
    if (platform) await fetch('/measure/'+key,{method:'POST',body:JSON.stringify(compare)});
  },{once:true});
})();
