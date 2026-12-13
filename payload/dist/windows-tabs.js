'use strict';

function createWindowsTabs(current=()=>true,now=Date.now) {
  const members = new Map(); // BaseWindow lives longer than its main view.
  const hidden = new Set();
  let keyboardTarget = null;
  function forgetTarget(row) {
    if (keyboardTarget?.row === row) keyboardTarget = null;
  }
  let config = {mode:'off',alwaysShowTabBar:true};
  const alive = row => Boolean(row && !row.win.isDestroyed?.() && members.get(row.win) === row);
  const included = row => alive(row) && !row.detached &&
    (config.mode === 'all' || (config.mode === 'ssh-only' && row.ssh));
  const eligible = row => included(row) && row.ready && row.view && !row.view.isDestroyed?.() && current(row.win,row.view);
  const group = () => [...members.values()].filter(eligible);
  function list(row) {
    if (!eligible(row)) return [];
    const rows = group();
    if (!config.alwaysShowTabBar && rows.length === 1) return [];
    return rows.map((item,index) => {
      const neutral = (item.ssh ? 'SSH' : '哈基米')+' '+(index+1);
      const canReadTitle = item === row || (!item.ssh && !row.ssh);
      return {
        id:item.win.id, current:item === row,
        title:canReadTitle ? String(item.win.getTitle?.() || neutral).slice(0,100) : neutral,
        canCreate:item === row && !row.ssh && typeof row.openLocal === 'function',
      };
    });
  }
  function restore(row) {
    if (alive(row) && hidden.delete(row)) row.win.showInactive();
  }
  function showFallback(preferredIndex) {
    const rows = group();
    if (rows.some(r=>r.win.isVisible())) return;
    const candidates = rows.filter(r=>hidden.has(r));
    const next = candidates[Math.min(Math.max(0,preferredIndex),candidates.length-1)];
    if (next) restore(next);
  }
  function publish(focusRow = null) {
    for (const row of members.values()) {
      if (!alive(row)) continue;
      if (!included(row)) restore(row);
      if (!row.ready || !row.view || row.view.isDestroyed?.()) continue;
      try {
        if (!current(row.win,row.view)) continue;
        const items = list(row);
        // Only one update to the selected visible view may move DOM focus.
        // A normal list, a title update or a Ctrl+Tab keeps editor focus.
        if (row === focusRow && row.win.isVisible() && row.win.isFocused()) {
          const selected = items.find(item=>item.current);
          if (selected) selected.focusTab = true;
        }
        (row.view.mainFrame || row.view).send('context-meter:windows-tabs-changed',items);
      } catch {}
    }
  }
  function select(row,from,keyboard) {
    if (!eligible(row) || !eligible(from) || row === from) return;
    const win = row.win;
    keyboardTarget = keyboard ? {row,view:row.view,until:now()+750} : null;
    if (win.isMinimized()) win.restore();
    if (!win.isFullScreen() && !from.win.isFullScreen()) {
      if (win.isMaximized()) win.unmaximize();
      win.setBounds(from.win.getNormalBounds());
      if (from.win.isMaximized()) win.maximize();
    }
    if (win.isFullScreen() !== from.win.isFullScreen()) win.setFullScreen(from.win.isFullScreen());
    hidden.delete(row);
    win.show();
    win.focus();
    reconcile(row);
  }
  function reconcile(row) {
    if (!eligible(row) || !row.win.isVisible()) return;
    hidden.delete(row);
    for (const other of group()) {
      if (other !== row && other.win.isVisible()) {
        hidden.add(other);
        other.win.hide();
      }
    }
    const pending = keyboardTarget;
    const focused = row.win.isFocused();
    if (pending && (focused || pending.until < now())) keyboardTarget = null;
    publish(focused && pending?.row === row && pending.view === row.view && now() <= pending.until ? row : null);
  }
  function configure(next) {
    if (next) {
      if (next.mode !== config.mode) keyboardTarget = null;
      config = next;
    }
    const rows = group();
    const active = rows.find(r => r.win.isFocused() && r.win.isVisible()) || rows.find(r => r.win.isVisible());
    if (active) reconcile(active);
    else { showFallback(0); publish(); }
  }
  function bindView(row,view) {
    if (row.view === view) return;
    forgetTarget(row);
    row.cleanup?.();
    row.view = view;
    row.ready = false;
    if (!view || view.isDestroyed?.()) return;
    const onNavigation = (...args) => {
      if (row.view !== view || !require('./windows-sender').changesDocument(...args)) return;
      forgetTarget(row);
      row.ready = false;
      publish();
    };
    const onDestroy = () => {
      if (!alive(row) || row.view !== view) return;
      bindView(row,null);
      showFallback(0);
      publish();
    };
    view.on?.('did-start-navigation',onNavigation);
    view.once?.('destroyed',onDestroy);
    row.cleanup = () => {
      view.removeListener?.('did-start-navigation',onNavigation);
      view.removeListener?.('destroyed',onDestroy);
      row.cleanup = null;
    };
  }
  function attach(win,ssh,next,view = win?.webContents,openLocal) {
    if (!win || win.isDestroyed?.()) return false;
    let row = members.get(win);
    if (!row) {
      row = {win,ssh:!!ssh,detached:false,ready:false,view:null};
      members.set(win,row);
      win.on('focus', () => reconcile(row));
      win.on('blur', () => forgetTarget(row));
      win.on('page-title-updated', () => setImmediate(publish));
      win.once('closed', () => {
        forgetTarget(row);
        const index = [...members.keys()].indexOf(win);
        row.cleanup?.();
        hidden.delete(row);
        members.delete(win);
        showFallback(index);
        publish();
      });
    }
    if (typeof openLocal === 'function') row.openLocal = openLocal;
    // The early attach hook may know only the SSH partition. Never downgrade
    // an SSH window during a later main-view replacement.
    row.ssh ||= !!ssh;
    bindView(row,view || null);
    configure(next);
    return true;
  }
  function request(sender,action,id) {
    if (!sender || sender.isDestroyed?.()) return [];
    const row = [...members.values()].find(member=>member.view === sender);
    if (!alive(row)) return [];
    if (action === 'list' && !row.ready) {
      row.ready = true;
      configure(config);
    }
    if (!eligible(row)) return [];
    const dest = group().find(r => r.win.id === id);
    if (row.win.isFocused() && row.win.isVisible()) {
      if (['select','navigate','detach','close','new'].includes(action)) keyboardTarget = null;
      if ((action === 'select' || action === 'navigate') && dest) select(dest,row,action === 'navigate');
      if (action === 'new' && !row.ssh) row.openLocal?.();
      if (action === 'close') { row.win.close(); return list(row); }
      if (action === 'detach') {
        const index = group().indexOf(row);
        row.detached = true;
        showFallback(index);
        publish();
      }
    }
    return list(row);
  }
  function status() {
    return {openSshCount:[...members.values()].filter(r=>alive(r) && r.ssh).length,
      tabbedWindowCount:group().length,restartRequired:false};
  }
  function hasPeer(win) {
    const row = members.get(win);
    return !!eligible(row) && group().some(other => other !== row);
  }
  return {attach,configure,request,status,hasPeer};
}
module.exports = {
  ...createWindowsTabs((win,view)=>require('./meter-main').isCurrentWindowsView(win,view)),createWindowsTabs
};
