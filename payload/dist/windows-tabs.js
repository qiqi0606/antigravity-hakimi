'use strict';

function createWindowsTabs() {
  const members = new Map();
  const hidden = new Set();
  let config = { mode: 'off', alwaysShowTabBar: true };
  const eligible = row => row.ready && !row.detached && !row.win.isDestroyed() &&
    (config.mode === 'all' || (config.mode === 'ssh-only' && row.ssh));
  const group = () => [...members.values()].filter(eligible);
  function list(row) {
    if (!row || !eligible(row)) return [];
    const rows = group();
    if (!config.alwaysShowTabBar && rows.length === 1) return [];
    return rows.map(item => ({
      id: item.win.id, current:item === row,
      title: String(item.win.getTitle() || (item.ssh ? 'SSH' : '哈基米')).slice(0,100),
    }));
  }
  function publish() {
    for (const row of members.values()) {
      if (row.win.isDestroyed()) continue;
      if (!eligible(row) && hidden.delete(row)) row.win.showInactive();
      try { row.win.webContents.send('context-meter:windows-tabs-changed', list(row)); } catch {}
    }
  }
  function select(row,from) {
    if (!eligible(row)) return;
    const win = row.win;
    if (win.isMinimized()) win.restore();
    if (from && from !== row && !from.win.isDestroyed()) {
      if (!win.isFullScreen() && !from.win.isFullScreen()) {
        if (win.isMaximized() && !from.win.isMaximized()) win.unmaximize();
        win.setBounds(from.win.getNormalBounds());
        if (from.win.isMaximized()) win.maximize();
      }
      if (win.isFullScreen() !== from.win.isFullScreen()) win.setFullScreen(from.win.isFullScreen());
    }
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
    publish();
  }
  function configure(next) {
    config = next;
    const rows = group();
    const active = rows.find(r => r.win.isFocused()) || rows.find(r => r.win.isVisible());
    if (active) reconcile(active);
    else publish();
  }
  function attach(win,ssh,next) {
    if (members.has(win.webContents)) return;
    const key = win.webContents;
    const row = {win,ssh,detached:false};
    members.set(key,row);
    win.on('focus', () => reconcile(row));
    win.on('page-title-updated', () => setImmediate(publish));
    win.once('closed', () => {
      const wasHidden = hidden.delete(row);
      members.delete(key);
      const fallback = group().find(r => hidden.has(r));
      if (!wasHidden && !row.detached && fallback && !group().some(r => r.win.isVisible())) {
        hidden.delete(fallback);
        fallback.win.showInactive();
      }
      publish();
    });
    configure(next);
  }
  function request(sender,action,id) {
    const row = members.get(sender);
    if (row && action === 'list') {
      row.ready = true;
      configure(config);
    }
    if (!row || !eligible(row)) return [];
    const dest = group().find(r => r.win.id === id);
    // Only the focused window can change the group and only close itself.
    if (row.win.isFocused()) {
      if (action === 'select' && dest) select(dest,row);
      if (action === 'close') { row.win.close(); return []; }
      if (action === 'detach') {
        row.detached = true;
        const fallback = group().find(r => hidden.has(r));
        if (fallback) { hidden.delete(fallback); fallback.win.showInactive(); }
        publish();
      }
    }
    return list(row);
  }
  function status() {
    return { openSshCount:[...members.values()].filter(r => r.ssh).length,
      tabbedWindowCount:group().length, restartRequired:false };
  }
  function hasPeer(win) {
    const row = members.get(win?.webContents);
    return !!row && eligible(row) && group().some(other => other !== row);
  }
  return { attach, configure, request, status, hasPeer };
}
module.exports = { ...createWindowsTabs(), createWindowsTabs };
