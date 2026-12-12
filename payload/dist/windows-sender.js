'use strict';

// Bind the main view at installation. A loopback URL alone is insufficient.
// A replacement view must be independently identified by its window.
const bindings = new WeakMap();
function origin(value) {
  try {
    const url = new URL(value);
    if (!['http:','https:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname) ||
        !url.port || url.username || url.password) return null;
    return url.origin;
  } catch { return null; }
}
function scope(win, wc, adapter) {
  if (!win || win.isDestroyed?.() || !wc || wc.isDestroyed?.() || adapter.mainView(win) !== wc) return null;
  const fromWindow = adapter.windowBackend(win);
  const fromSender = adapter.senderBackend(wc);
  if (fromWindow || fromSender) {
    // Do not allow a registration race to downgrade a remote view to local.
    if (!fromSender?.hostId || (fromWindow && fromWindow.hostId !== fromSender.hostId)) return null;
    return 'ssh:' + fromSender.hostId;
  }
  if (!wc.session || wc.session !== adapter.defaultSession || adapter.isRemoteSession?.(wc.session)) return null;
  return 'local';
}
function bind(win, wc, adapter) {
  const site = origin(wc?.getURL?.());
  const host = site && scope(win,wc,adapter);
  if (!host) return false;
  const old = bindings.get(wc);
  if (old && (old.win !== win || old.host !== host || old.site !== site)) return false;
  bindings.set(wc,{win,site,host});
  return true;
}
function accepts(event, adapter) {
  const wc = event?.sender;
  const row = bindings.get(wc);
  if (!row || !wc.mainFrame || event.senderFrame !== wc.mainFrame) return false;
  if (origin(event.senderFrame.url) !== row.site || origin(wc.getURL()) !== row.site) return false;
  return scope(row.win,wc,adapter) === row.host;
}
module.exports = {bind,accepts};
