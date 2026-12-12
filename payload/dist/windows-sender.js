'use strict';

// Only the host createWindow hook can nominate a hub. Electron's window events
// also fire for permission dialogs, auth flows and unrelated browser windows.
const hubs = new WeakMap();
const bindings = new WeakMap();
const navigating = new WeakSet();
const watchers = new WeakMap();
const windows = new WeakMap();
const tracked = new Set();

function changesDocument(details,url,sameDocument,mainFrame) {
  return (details?.isMainFrame ?? mainFrame) === true &&
    (details?.isSameDocument ?? sameDocument) !== true;
}
function releaseOther(win,wc) {
  const old=windows.get(win);
  if (!old || old===wc) return;
  windows.delete(win);
  if (bindings.delete(old)) watchers.get(old)?.();
}
function watch(win,wc,stop,resume) {
  const changed=windows.get(win)!==wc;
  releaseOther(win,wc);
  windows.set(win,wc);
  if (!tracked.has(win)) {
    tracked.add(win);
    win.once?.('closed',()=>{
      tracked.delete(win);
      releaseOther(win,null);
    });
  }
  if (watchers.has(wc)) return changed;
  watchers.set(wc,stop);
  const invalidate=()=>{
    const active=bindings.delete(wc);
    navigating.add(wc);
    if (active) stop();
  };
  let suspended=null;
  wc.on('did-start-navigation',(...args)=>{
    if (!changesDocument(...args)) return;
    suspended=bindings.get(wc) || suspended;
    invalidate();
  });
  wc.on('render-process-gone',()=>{suspended=null;invalidate();});
  wc.on('did-navigate',()=>{suspended=null;});
  wc.on('dom-ready',()=>{suspended=null;navigating.delete(wc);});
  wc.on('did-stop-loading',()=>{
    const old=suspended;
    suspended=null;
    navigating.delete(wc);
    // A cancelled navigation can leave a still-live, hidden tab with no
    // dom-ready or did-finish-load event. Use the ordinary binding path,
    // never put the revoked row (and its outstanding work) back in service.
    if (!old || bindings.has(wc) || windows.get(win)!==wc || !isHub(win) || wc.isDestroyed?.()) return;
    try {
      if (!old.frame.detached && old.frame===wc.mainFrame && wc.session===old.session &&
          origin(old.frame.url)===old.site && origin(wc.getURL())===old.site) resume?.();
    } catch {}
  });
  wc.once('destroyed',()=>{
    bindings.delete(wc);
    watchers.delete(wc);
    if (windows.get(win)===wc) {
      windows.delete(win);
      tracked.delete(win);
    }
  });
  return changed;
}
function origin(value) {
  try {
    const url = new URL(value);
    if (!['http:','https:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname) ||
        !url.port || url.username || url.password) return null;
    return url.origin;
  } catch { return null; }
}
function registerHub(win, url, ssh, resolveCurrent) {
  if (!win || win.isDestroyed?.() || hubs.has(win)) return false;
  const site = origin(url);
  if (!site && !ssh) return false;
  hubs.set(win,{site,ssh:!!ssh,resolveCurrent});
  win.once?.('closed',()=>hubs.delete(win));
  return true;
}
function isHub(win) {
  return hubs.has(win) && !win.isDestroyed?.();
}
function mainView(win, utils) {
  if (!isHub(win)) return null;
  try {
    if (typeof utils?.getHubWebContents === 'function') {
      const view = utils.getHubWebContents(win);
      return view && !view.isDestroyed?.() ? view : null;
    }
    if (win.webContents && !win.webContents.isDestroyed?.()) return win.webContents;
    // Older BaseWindow hosts expose only children. Wait if more than one
    // content view could be the hub. The curtain view uses a data URL.
    const candidates = (win.contentView?.children || []).map(child=>child?.webContents)
      .filter(wc=>wc && !wc.isDestroyed?.() && origin(wc.getURL?.()));
    return candidates.length === 1 ? candidates[0] : null;
  } catch { return null; }
}
function scope(win, wc, adapter, site) {
  const hub = hubs.get(win);
  if (!site || !hub || !isHub(win) || !wc?.session || wc.isDestroyed?.() || adapter.mainView(win) !== wc) return null;
  const fromWindow = adapter.windowBackend(win);
  const fromSender = adapter.senderBackend(wc);
  if (hub.ssh || fromWindow || fromSender || adapter.isRemoteSession?.(wc.session)) {
    // Both the backend and the currently registered SSH session must agree.
    // A stale panel must not become a local one while the tunnel is down.
    if (!fromSender?.hostId || (fromWindow && fromWindow.hostId !== fromSender.hostId)) return null;
    if (site !== origin(adapter.remoteOrigin?.(fromSender.hostId))) return null;
    return 'ssh:' + fromSender.hostId;
  }
  if (wc.session !== adapter.defaultSession) return null;
  const expected = typeof hub.resolveCurrent === 'function' ? origin(hub.resolveCurrent()) : hub.site;
  return expected === site ? 'local' : null;
}
function bind(win, wc, adapter) {
  try {
    const site = origin(wc?.getURL?.());
    const host = scope(win,wc,adapter,site);
    if (!host || !wc.mainFrame || wc.mainFrame.detached || navigating.has(wc)) return false;
    const old = bindings.get(wc);
    if (old && (old.win !== win || old.host !== host || old.session !== wc.session)) return false;
    const hub = hubs.get(win);
    if (hub.host && hub.host !== host) return false;
    hub.host = host;
    if (!old || old.site!==site || old.frame!==wc.mainFrame) {
      if (old) {
        bindings.delete(wc);
        watchers.get(wc)?.();
      }
      bindings.set(wc,{win,site,host,session:wc.session,frame:wc.mainFrame});
    }
    return true;
  } catch { return false; }
}
function current(win,wc,adapter) {
  try {
    const row = bindings.get(wc);
    return !!row && row.win === win && row.frame===wc.mainFrame && !row.frame.detached &&
      row.session === wc.session && origin(row.frame.url)===row.site && origin(wc.getURL()) === row.site &&
      scope(win,wc,adapter,row.site) === row.host;
  } catch { return false; }
}
function accepts(event, adapter) {
  const wc = event?.sender;
  const row = bindings.get(wc);
  if (!row || !wc.mainFrame || event.senderFrame !== wc.mainFrame) return false;
  return origin(event.senderFrame.url) === row.site && current(row.win,wc,adapter);
}
// No discovery by scanning all Electron pages. A local request needs a
// currently bound local frame. Ambiguous origins wait for the host to settle.
function localSource(adapter,owner) {
  const candidates=[];
  for (const win of tracked) {
    const wc=windows.get(win);
    const row=bindings.get(wc);
    if (row?.host!=='local' || !current(win,wc,adapter)) continue;
    candidates.push({win,wc,row});
  }
  if (new Set(candidates.map(({row})=>row.site)).size!==1) return null;
  const selected=owner ? candidates.find(item=>item.win===owner) : candidates[0];
  if (!selected) return null;
  const {win,wc,row}=selected;
  // Re-evaluate uniqueness as well as the chosen document when a request
  // returns. Another live local server may have registered in the meantime.
  return {origin:row.site,valid:()=>bindings.get(wc)===row &&
    localSource(adapter,win)?.origin===row.site};
}

// Pin asynchronous work to the exact document, even for same-origin reloads.
function capture(event,adapter) {
  const wc=event?.sender;
  const row=bindings.get(wc);
  const valid=accepts(event,adapter);
  return ()=>valid && row===bindings.get(wc) && current(row.win,wc,adapter);
}
module.exports = {registerHub,isHub,mainView,bind,current,accepts,capture,changesDocument,watch,releaseOther,localSource};
