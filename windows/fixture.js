'use strict';
// Loaded only by the hosted Edge fixture. All numbers are synthetic.
// No account, local RPC, project, session or official application is involved.
(async()=>{
  const checks={};
  const settle=()=>new Promise(resolve=>setTimeout(resolve,200));
  const scene=document.documentElement.dataset.scene;
  const metrics={scale:window.devicePixelRatio,scene};
  function visible(node) {
    if (!node || node.hidden) return false;
    const rect=node.getBoundingClientRect(), style=getComputedStyle(node);
    return rect.width>0 && rect.height>0 && rect.bottom>0 && rect.top<innerHeight &&
      rect.left<innerWidth && rect.right>0 && style.display!=='none' && style.visibility==='visible' &&
      parseFloat(style.opacity)>0;
  }
  function hit(node) {
    if (!visible(node)) return false;
    const {left,top,right,bottom}=node.getBoundingClientRect();
    if (left<0 || top<0 || right>innerWidth || bottom>innerHeight) return false;
    const x=(left+right)/2,y=(top+bottom)/2;
    for (let target=node;target;) {
      const root=target.getRootNode();
      if (!target.contains(root.elementFromPoint(x,y))) return false;
      target=root.host;
    }
    return true;
  }
  function press(node) {
    if (!node || node.disabled || !hit(node)) return false;
    node.click();
    return true;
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
        rawPlanStatus:{status:'identified',email:'layout@example.invalid',modelQuotaGroups:[{displayName:'Gemini Models',
          buckets:[{window:'weekly',remainingFraction,resetTime:new Date(Date.now()+86400000).toISOString()},
            {window:'5h',remainingFraction:.12,resetTime:new Date(Date.now()+3600000).toISOString()}]}]},
      });
      api.renderModelQuotaForTest(true);
      return snapshot();
    }
    await settle();
    // Observe a late-mounted synthetic menu through the actual translation runtime.
    // Its buttons only record their original DOM identities, never call the host.
    const menu=document.createElement('div');
    menu.setAttribute('role','menu');
    menu.style.cssText='position:fixed;top:56px;right:16px;width:320px;z-index:2147483640;'+
      'display:grid;gap:4px;background:#272831;padding:10px;border:1px solid #505160;border-radius:8px';
    const labels=[
      ['Fork Conversation','派生分支会话'],['Fork in Current Folder','在当前文件夹中派生'],
      ['Fork in Current Workspace','在当前工作区中派生'],['Fork in Shared Workspace','在共享工作区中派生'],
      ['Fork in New Workspace','在新工作区中派生'],['Fork in New Git Worktree','在新的 Git Worktree 中派生'],
      ['Continue as a new conversation','作为新会话继续'],['Forked from Parent 42','派生自 Parent 42'],
    ];
    const clicked=[];
    const controls=labels.map(([name],index)=>{
      const button=document.createElement('button');
      button.textContent=name;
      button.dataset.destination=String(index);
      button.setAttribute('aria-label',name);
      button.setAttribute('role','menuitem');
      button.addEventListener('click',event=>clicked.push(event.currentTarget));
      menu.append(button);
      return button;
    });
    const code=document.createElement('code');
    code.textContent='Fork';
    menu.append(code);
    document.body.append(menu);
    menu.dispatchEvent(new Event('pointerenter'));
    await settle();
    checks.forkLabels=controls.every((el,i)=>visible(el) && el.textContent===labels[i][1] &&
      el.getAttribute('aria-label')===labels[i][1] && el.getAttribute('role')==='menuitem');
    checks.forkHit=controls.every(hit);
    for (const el of controls) if (hit(el)) el.click();
    checks.forkEvents=clicked.length===controls.length && controls.every((el,i)=>
      el.isConnected && clicked[i]===el && el.dataset.destination===String(i));
    checks.forkCode=code.textContent==='Fork';
    menu.remove();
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
    const cardAction=id=>press(quota(id));
    const stored=(name,value)=>localStorage.getItem('ag_quota_'+name)===value;
    checks.remaining=cardAction('display-mode') && snapshot().progressValue===62 &&
      snapshot().progress5hValue===12 && stored('display_mode','remaining');
    checks.used=cardAction('display-mode') && snapshot().progressValue===38 &&
      snapshot().progress5hValue===88 && stored('display_mode','used');
    checks.collapse=cardAction('toggle-5h') && !snapshot().show5hRow && snapshot().alertDot5hVisible &&
      !visible(quota('row-5h')) && visible(quota('5h-alert-dot')) && stored('show_5h','0');
    checks.singleRing=cardAction('minimize') && snapshot().minimized && snapshot().dotVisible &&
      !snapshot().dotInnerVisible && hit(quota('dot')) && stored('minimized','1');
    checks.restoreSingle=cardAction('dot') && !snapshot().minimized && !snapshot().show5hRow &&
      stored('minimized','0') && checkDock();
    checks.expandHours=cardAction('toggle-5h') && visible(quota('row-5h')) &&
      !snapshot().alertDot5hVisible && stored('show_5h','1');
    checks.doubleRing=cardAction('minimize') && snapshot().dotVisible &&
      snapshot().dotInnerVisible && hit(quota('dot'));
    checks.restoreDouble=cardAction('dot') && !snapshot().minimized && snapshot().show5hRow &&
      stored('minimized','0') && checkDock();
    await api.setPanelLanguage('en',{persist:false});
    checks.english=/week/i.test(snapshot().primaryTitle);
    await api.setPanelLanguage('zh-TW',{persist:false});
    checks.traditional=snapshot().primaryTitle==='本週' &&
      quota('display-mode').getAttribute('aria-label')==='顯示剩餘額度';
    await api.setPanelLanguage('zh-CN',{persist:false});
    checks.chinese=snapshot().primaryTitle==='本周';
    // Exercise the real shortcuts dialog inside the synthetic Edge document.
    // These are DOM events only. No operating-system keystrokes are generated.
    checks.keyOpen=cardAction('shortcuts-btn') && snapshot().shortcutsPopoverOpen &&
      quota('shortcuts-btn').getAttribute('aria-expanded')==='true';
    await settle();
    const shortcuts=document.getElementById('ag-model-shortcuts-host')?.shadowRoot;
    if (shortcuts) {
      const pane=shortcuts.getElementById('model-shortcuts-popover');
      const note=shortcuts.getElementById('ms-status-note');
      const record=name=>shortcuts.querySelector('[data-ms-record-action="'+name+'"]');
      const actions=()=>api.getModelShortcutsForTest().actions;
      const key=(key,code=key,options={})=>{
        const event=new KeyboardEvent('keydown',{key,code,cancelable:true,bubbles:true,...options});
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const chord=()=>key('K','KeyK',{ctrlKey:true,shiftKey:true});
      const bounds=pane.getBoundingClientRect();
      checks.keyBounds=visible(pane) && bounds.top>=0 && bounds.bottom<=innerHeight &&
        bounds.left>=0 && bounds.right<=innerWidth && hit(shortcuts.getElementById('ms-close'));
      checks.keyEmpty=snapshot().shortcutsCount===0 && !snapshot().shortcutsDotVisible &&
        Object.values(actions()).every(value=>!value) && api.getModelShortcutsForTest().presets.length===0;
      checks.keyPrompt=press(record('effortUp')) && visible(note) &&
        note.getAttribute('role')==='status' && /Ctrl.*Alt.*Win/.test(note.textContent);
      checks.keyIme=!key('Process','KeyK',{ctrlKey:true,isComposing:true}) && !actions().effortUp;
      checks.keyBind=chord() && actions().effortUp==='Ctrl+Shift+KeyK' &&
        record('effortUp').textContent==='Ctrl+Shift+K' && snapshot().shortcutsDotVisible;
      checks.keyConflict=press(record('effortDown')) && chord() && !actions().effortUp &&
        actions().effortDown==='Ctrl+Shift+KeyK' && snapshot().shortcutsCount===1 &&
        visible(note) && note.getAttribute('data-tone')==='warn' && note.textContent.includes('替换');
      checks.keyCancel=press(record('effortDown')) && key('Escape') && snapshot().shortcutsPopoverOpen &&
        actions().effortDown==='Ctrl+Shift+KeyK';
      checks.keyClear=press(record('effortDown')) && key('Backspace') &&
        !snapshot().shortcutsDotVisible && snapshot().shortcutsCount===0 &&
        JSON.parse(localStorage.getItem('ag_model_shortcuts_v1'))?.actions?.effortDown==='';
      checks.keyClose=key('Escape') && !snapshot().shortcutsPopoverOpen && !visible(pane) &&
        quota('shortcuts-btn').getAttribute('aria-expanded')==='false';
    }
    const after=inject(.47);
    metrics.after=after.progressValue;
    checks.refresh=after.progressValue===53 && after.cardVisible && after.show5hRow;
    api.setTheme('light');
    checks.light=api.theme()==='light';
    api.setTheme('dark');
    checks.dark=api.theme()==='dark';
    const activate=id=>press(top(id));
    const layout=width=>api.setAvailableWidthForTest(width);
    checks.compactEntry=layout(250)==='compact' && hit(top('badge-tokens')) && !visible(top('badge-overflow'));
    checks.menuEntry=layout(180)==='minimal' && !visible(top('badge-tokens')) &&
      activate('badge-overflow') && visible(top('overflow-menu')) &&
      top('badge-overflow').getAttribute('aria-expanded')==='true' &&
      top('overflow-tokens-btn').getAttribute('aria-label')===top('badge-tokens').getAttribute('aria-label') &&
      activate('overflow-tokens-btn') && top('overflow-menu').hidden;
    await settle();
    checks.menuHistory=visible(top('panel-tokens')) && activate('close-tokens') && top('panel-tokens').hidden;
    checks.ringOnly=layout(55)==='ring-only' && !visible(top('badge-tokens')) &&
      !visible(top('badge-overflow')) && hit(top('badge')) && layout(75)==='ring-only';
    checks.widthRestore=layout(82)==='minimal' && layout(226)==='compact' && layout(300)==='wide';
    const opened=activate('badge');
    await settle();
    checks.panel=opened && visible(top('panel'));
    checks.directEntry=activate('badge-tokens');
    await settle();
    checks.history=visible(top('panel-tokens')) && top('panel').hidden;
    checks.periodGroups=['total','today','month','year'].every(period=>{
      const card=top('t-'+period+'-val').parentElement;
      const title=top('t-'+period+'-label');
      return !!title && card.getAttribute('role')==='group' && title.textContent.trim().length>0 &&
        card.getAttribute('aria-labelledby')===title.id && card.contains(title) &&
        card.contains(top('t-'+period+'-sub')) && card.querySelectorAll('.t-card-val').length===1;
    });
    for (const view of ['daily','weekly','monthly','yearly','cum']) {
      const btn=top('h-tab-'+view);
      btn.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      checks[view]=activate(btn.id) && api.getActiveHeatView()===view && btn.getAttribute('aria-selected')==='true' &&
        getComputedStyle(top('h-'+view+'-box')).display!=='none';
    }
    checks.closeHistory=activate('close-tokens') && top('panel-tokens').hidden;
    await settle();
    // Exercise actual panel controls over a page-local, non-persistent bridge.
    // Never allow this probe to attach to the application or a real clipboard.
    if (window.contextMeterAPI || window.__AGContextMeterLive || location.hostname!=='127.0.0.1') {
      throw Error('Expected isolated Edge document');
    }
    const cycle=()=>api.getQuotaCycleSnapshotForTest();
    const email='cycle-fixture@example.invalid', groupKey='gemini-models';
    const changes=[], preferences=[];
    let copied='';
    Object.defineProperty(document,'execCommand',{value:()=>false});
    Object.defineProperty(navigator,'clipboard',{value:Object.freeze({
      writeText:async value=>{copied=value;}
    })});
    const samples=JSON.parse(document.getElementById('cycle-samples').textContent);
    window.contextMeterAPI={
      getTokenHistory:async()=>null,
      saveSettings:async p=>{
        if (typeof p.uiPreferences?.quotaLocalShareEnabled==='boolean') preferences.push(p.uiPreferences.quotaLocalShareEnabled);
        return {ok:true,uiPreferences:structuredClone(p.uiPreferences)};
      },
      saveQuotaCycleConfig:async p=>{
        changes.push(['save',p]);
        return {ok:true,summary:samples.saved};
      },
      calibrateQuotaCycle:async p=>{
        changes.push(['calibrate',p]);
        return {ok:true,summary:p.clearReference?samples.auto:p.actualPct!==undefined?samples.manual:samples.single};
      },
      resetQuotaCycle:async p=>{
        changes.push(['reset',p]);
        return {ok:true,summary:samples.reset};
      }
    };
    const scrollToControl=node=>{
      if (!node) return false;
      node.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
      return hit(node);
    };
    const clickControl=node=>scrollToControl(node) && press(node);
    const clickId=id=>clickControl(top(id));
    const showSettings=async()=>{
      if (!activate('badge')) return false;
      await settle();
      if (!clickId('tab-ctx-settings')) return false;
      await settle();
      if (top('quota-share-settings-body').hidden && !clickId('btn-collapse-quota-share')) return false;
      return scrollToControl(top('btn-toggle-quota-local-share'));
    };
    const switchIs=value=>top('btn-toggle-quota-local-share').getAttribute('aria-checked')===String(value) &&
      cycle().enabled===value;
    const setValue=(input,val)=>{
      if (!scrollToControl(input)) return false;
      input.value=String(val);
      for (const type of ['input','change']) input.dispatchEvent(new Event(type,{bubbles:true}));
      return input.value===String(val);
    };
    api.applyTokenHistoryPayload({quotaCycleSummary:samples.start,
      rawPlanStatus:{email,status:'identified',modelQuotaGroups:samples.quotaGroups}});
    checks.cycleDefaults=await showSettings() && switchIs(false) && !cycle().visible && !snapshot().localShareVisible;
    const enableRequested=clickId('btn-toggle-quota-local-share');
    await settle();
    checks.cycleEnable=enableRequested && switchIs(true) && !top('btn-toggle-quota-local-share').disabled &&
      localStorage.getItem('ag_quota_local_share_enabled_v1')==='true' && clickId('close');
    await settle();
    checks.cycleAlert=snapshot().localShareVisible && snapshot().localShareAlert==='warn' &&
      snapshot().localShareText.includes('41%') && quota('local-share-mark').style.left==='50%' &&
      quota('local-share-fill').style.width==='41%';
    checks.cycleEntry=cardAction('local-share');
    await settle();
    checks.cyclePanel=cycle().groupsCount===1 && visible(top('panel-tokens')) &&
      scrollToControl(top('quota-cycle-card')) && top('qc-groups').firstElementChild.dataset.alert==='warn';
    const copy=clickId('btn-qc-copy');
    await settle();
    checks.cycleCopy=copy && copied===cycle().lastCopiedReport && copied.includes('41%') &&
      copied.includes('53%') && !copied.includes(email) && copied.includes('Gemini Models');
    checks.cycleDrawer=clickId('btn-qc-config') && cycle().configOpen && !top('qc-config-drawer').hidden;
    const cfg=field=>top('qc-cfg-groups').querySelector('[data-qc-field="'+field+'"]');
    const weightValues=()=>['input','output','cache'].map(field=>top('qc-w-'+field).value).join('/');
    checks.cycleFields=cfg('warnPct')?.value==='50' && cfg('actualPct')?.value==='' &&
      setValue(cfg('warnPct'),45) && setValue(cfg('actualPct'),48);
    checks.cycleWeights=clickControl(top('qc-config-drawer').querySelector('.qc-advanced-summary')) &&
      weightValues()==='1/4/0.1' && setValue(top('qc-w-output'),8) && clickId('btn-qc-reset-weights') &&
      weightValues()==='1/4/0.1';
    const save=clickId('btn-qc-save-config');
    await settle();
    const saved=changes[0]?.[1], manual=changes[1]?.[1];
    checks.cycleSave=save && changes[0]?.[0]==='save' && saved.groups[groupKey].warnThresholdPct===45 &&
      saved.weights.input===1 && saved.weights.output===4 && saved.weights.cacheRead===.1;
    checks.cycleManual=changes[1]?.[0]==='calibrate' && manual.groupKey===groupKey && manual.actualPct===48 &&
      snapshot().localShareAlert==='danger' && snapshot().localShareText.includes('48%') &&
      top('qc-groups').firstElementChild.dataset.alert==='danger' && quota('local-share-mark').style.left==='45%';
    const clear=clickControl(top('qc-cfg-groups').querySelector('button'));
    await settle();
    checks.cycleAuto=clear && changes[2]?.[0]==='calibrate' && changes[2][1].clearReference===true &&
      changes[2][1].groupKey===groupKey && snapshot().localShareAlert==='warn' && clickId('btn-qc-config');
    const single=clickControl(top('qc-groups').querySelector('.qc-group-right button:first-child'));
    await settle();
    checks.cycleSingle=single && changes[3]?.[0]==='calibrate' && changes[3][1].groupKey===groupKey &&
      changes[3][1].actualPct===undefined && !changes[3][1].clearReference &&
      cycle().summary.groups[0].pctSource==='calibrated' && snapshot().localShareText.includes('41%');
    checks.cycleArm=clickId('btn-qc-reset-all') && changes.length===4 && top('btn-qc-reset-all').classList.contains('is-confirm');
    const reset=clickId('btn-qc-reset-all');
    await settle();
    checks.cycleReset=reset && changes.length===5 && changes[4][0]==='reset' && changes[4][1].groupKey===null &&
      changes.every(([,p])=>p.accountEmail===email) && !top('btn-qc-reset-all').classList.contains('is-confirm') &&
      snapshot().localShareAlert==='normal' && snapshot().localShareText.includes('0%') &&
      cycle().summary.groups[0].canCalibrate===false && cycle().summary.groups[0].calibrationDrop===0 &&
      top('qc-groups').querySelectorAll('.qc-group-right button').length===1 && clickId('close-tokens');
    await settle();
    const disableRequested=await showSettings() && switchIs(true) && clickId('btn-toggle-quota-local-share');
    await settle();
    checks.cycleDisable=disableRequested && switchIs(false) && !top('btn-toggle-quota-local-share').disabled && localStorage.getItem('ag_quota_local_share_enabled_v1')==='false' &&
      preferences.join('/')==='true/false' && !snapshot().localShareVisible && !cycle().visible && clickId('close');
    await settle();
    api.ensureAlive();
    checks.topbar=visible(top('badge')) && visible(meter);
    checks.card=visible(card) && visible(quota('progress')) && checkDock();
    checks.unique=document.querySelectorAll('#ag-context-meter').length===1 &&
      document.querySelectorAll('#ag-model-quota-host').length===1;
    if (scene==='menu') {
      document.body.append(menu);
      await settle();
      checks.forkScene=hit(code) && code.textContent==='Fork' && controls.every((el,i)=>
        hit(el) && el.textContent===labels[i][1] && el.getAttribute('aria-label')===labels[i][1]);
    } else {
      checks.forkScene=scene==='dashboard' && !menu.isConnected;
    }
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
