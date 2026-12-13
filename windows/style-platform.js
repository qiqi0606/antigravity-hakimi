'use strict';
// Loaded exclusively in an isolated, synthetic Edge page. This does not
// communicate with Electron or exercise real users, tabs or credentials.
function platformScenario(planStatus) {
  const labels=['项目总览','一个很长的中文工程目录 · 带有空格和长路径的窗口标题 · 版本二','新对话'];
  let current=0;
  let liveReads=0;
  const writes=[];
  const bridge={
    windowsTabs:async(action,id)=>{
      if (action==='select' || action==='navigate') current=id;
      return labels.map((title,i)=>({id:i,title,current:i===current,canCreate:true}));
    },
    onWindowsTabs:()=>()=>{},
    getAccountsStatus:async({readLiveStatus}={})=>{
      if (readLiveStatus) liveReads++;
      return {ok:true,statusOnly:true,supported:false,scope:'local',remoteHostId:null,
        identity:readLiveStatus?'current':'idle',activeEmail:readLiveStatus?planStatus.email:'',
        activeTierName:readLiveStatus?'Offline':''};
    },
    saveSettings:async({uiPreferences})=>{
      if (uiPreferences) writes.push(structuredClone(uiPreferences));
      return {ok:true};
    }
  };
  async function observe({api,top,quota,host,press,inspect,visible,delay,compare,theme}) {
    const check=(valid,id)=>{
      if (!valid) compare.failedChecks.push(id);
      else compare.controls.push(id);
    };
    compare.controls=[];
    compare.failedChecks=[];
    const bar=document.getElementById('hakimi-windows-tabs');
    const nav=bar?.shadowRoot?.querySelector('[role=tablist]');
    const tabs=()=>[...nav.querySelectorAll('[role=tab]')];
    const selected=()=>tabs().findIndex(t=>t.getAttribute('aria-selected')==='true');
    const account=id=>host('ag-accounts-host').getElementById(id);
    check(visible(nav) && tabs().length===3 && selected()===0,'tab-strip');
    const titlebar=document.querySelector('[class*="@container/titlebar"]');
    check(nav.getBoundingClientRect().top>=titlebar.getBoundingClientRect().bottom,'title-space');
    const segment=top('tab-ctx-session').closest('.ctx-tabs-bar');
    function colors() {
      const actual=getComputedStyle(nav),expected=getComputedStyle(segment);
      return ['backgroundColor','borderColor','gap','padding','borderRadius'].every(k=>actual[k]===expected[k]) &&
        actual.backgroundColor!=='rgba(0, 0, 0, 0)';
    }
    const reverse=theme==='light'?'dark':'light';
    api.setTheme(reverse);
    await delay(250);
    // The panel background intentionally tracks the original host surface
    // even in a forced theme. Borders and text follow the appearance switch.
    const firstColor=getComputedStyle(nav).backgroundColor;
    const firstBorder=getComputedStyle(nav).borderColor;
    const firstText=getComputedStyle(tabs()[0]).color;
    check(colors() && bar.getAttribute('data-theme')===reverse,'reverse-palette');
    api.setTheme(theme);
    await delay(250);
    check(colors() && firstColor===getComputedStyle(nav).backgroundColor &&
      firstBorder!==getComputedStyle(nav).borderColor && firstText!==getComputedStyle(tabs()[0]).color &&
      bar.getAttribute('data-theme')===theme,'meter-palette');
    const long=tabs()[1];
    check(long.title===labels[1] && long.scrollWidth>long.clientWidth &&
      getComputedStyle(long).textOverflow==='ellipsis','long-title');
    await api.setPanelLanguage('en',{persist:false});
    check(nav.querySelector('[aria-label="Close window"]') && nav.querySelector('[aria-label="New local window"]'),'english-actions');
    await api.setPanelLanguage('zh-CN',{persist:false});
    check(nav.querySelector('[aria-label="关闭窗口"]') && nav.querySelector('[aria-label="新建本机窗口"]'),'chinese-actions');
    tabs()[0].focus();
    tabs()[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true,composed:true}));
    await delay(100);
    check(selected()===1 && nav.getRootNode().activeElement===tabs()[1],'keyboard-focus');
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',ctrlKey:true,bubbles:true,cancelable:true}));
    await delay(100);
    check(selected()===2,'ctrl-tab');
    press(tabs()[1]);
    await delay(250);
    check(selected()===1 && tabs().every((t,i)=>t.tabIndex===(i===1?0:-1)),'pointer-tab');
    // Open the same palette as the user. A drag previews each color in the
    // renderer, but should only submit its final value once to the bridge.
    press(top('badge'));
    await delay(300);
    press(top('btn-panel-palette'));
    await delay(300);
    const swatch=top('swatch-ringUsed');
    swatch.scrollIntoView({block:'center',behavior:'instant'});
    press(swatch);
    await delay(300);
    const area=top('cp-sv-area');
    check(visible(area) && api.getActivePickerSlot()==='ringUsed','picker-open');
    const rect=area.getBoundingClientRect();
    const pointer=(type,x,y)=>new MouseEvent(type,{bubbles:true,composed:true,cancelable:true,
      buttons:type==='mouseup'?0:1,clientX:rect.left+rect.width*x,clientY:rect.top+rect.height*y});
    const changes=()=>writes.filter(p=>Object.hasOwn(p,'color_ringUsed'));
    const prior=changes().length;
    area.dispatchEvent(pointer('mousedown',.2,.7));
    const preview=api.getCustomColors().ringUsed;
    for (let n=1;n<=10;n++) window.dispatchEvent(pointer('mousemove',.2+n*.055,.7-n*.05));
    const last=api.getCustomColors().ringUsed;
    check(preview!==last && changes().length===prior,'picker-preview');
    window.dispatchEvent(pointer('mouseup',.75,.2));
    await delay(100);
    check(/^#[a-f0-9]{6}$/i.test(last) && changes().length===prior+1 && changes().at(-1).color_ringUsed===last &&
      getComputedStyle(document.getElementById('ag-context-meter')).getPropertyValue('--ag-custom-ring-used').trim()===last,'picker-commit');
    press(top('cp-close'));
    await delay(250);
    press(top('reset-ringUsed'));
    check(changes().at(-1).color_ringUsed==='' && api.getCustomColors().ringUsed==='','picker-reset');
    press(top('close'));
    await delay(300);
    check(liveReads===0,'no-automatic-read');
    press(quota('accounts-btn'));
    await delay(300);
    check(liveReads===1 && account('acc-current-email').textContent===planStatus.email,'current-account');
    const suppressed=['current-pill','host-pill','agy-warn','btn-save-current','btn-add','saved-section',
      'saved-heading','saved-count','list','switch-confirm','add-confirm','status'];
    check(suppressed.every(suffix=>{
      const control=account('acc-'+suffix);
      return control?.hidden && getComputedStyle(control).display==='none' && control.getClientRects().length===0;
    }),'status-only');
    press(account('acc-btn-refresh'));
    await delay(300);
    check(liveReads===2 && account('acc-current-email').textContent===planStatus.email,'manual-read');
    check(writes.filter(p=>p.themeMode).map(p=>p.themeMode).join(',')===[theme,reverse,theme].join(','),'theme-write-order');
    inspect(nav,'tab-nav');
    for (const [i,node] of tabs().entries()) inspect(node,'tab-'+i);
    inspect(nav.querySelector('[aria-label="关闭窗口"]'),'close-window');
    inspect(nav.querySelector('[aria-label="新建本机窗口"]'),'new-window');
    inspect(quota('accounts-btn'));
    for (const id of ['accounts-popover','acc-current-email','acc-btn-refresh','acc-btn-close']) inspect(account(id));
    compare.navColor=getComputedStyle(nav).backgroundColor;
    compare.accountColor=getComputedStyle(account('accounts-popover')).backgroundColor;
    if (compare.failedChecks.length) throw Error('control:'+compare.failedChecks[0]);
  }
  return {bridge,observe};
}
