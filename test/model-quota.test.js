'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {
  fetchUserStatusFromHost,
  getPluginSettings,
  savePluginSettings,
  markConversationTurnCompleted,
  QUOTA_FORCE_REFRESH_MIN_INTERVAL_MS
} = require('../payload/dist/meter-collector');
const { resolveModelQuotaGroup } = require('../payload/dist/meter-core');

const ROOT = path.resolve(__dirname, '..');

test('native quota summary supports shared Gemini windows and the separate Argon limit', async () => {
  const calls = [];
  const requestFn = async (method, body) => {
    calls.push([method, body]);
    if (method === 'GetUserStatus') return { userStatus: { email: 'user@example.com' } };
    if (method === 'GetAvailableModels') return {};
    if (method === 'RetrieveUserQuotaSummary') {
      return {
        response: {
          groups: [
            { displayName: 'Gemini Models', buckets: [
              { window: 'weekly', remainingFraction: 0.62, resetTime: '2026-11-30T00:00:00Z' },
              { window: '5h', remainingFraction: 0.49, resetTime: '2026-11-24T06:00:00Z' },
              { window: 'daily', remainingFraction: 0, disabled: true }
            ] },
            { displayName: 'Claude & GPT Models', buckets: [
              { window: 'weekly', remainingFraction: 0 }
            ] },
            { displayName: 'Gemini 4 Argon', buckets: [
              { window: 'weekly', remainingFraction: 0.55 }
            ] }
          ]
        }
      };
    }
    throw new Error(`Unexpected method: ${method}`);
  };

  const status = await fetchUserStatusFromHost({ requestFn, force: true, remoteHostId: 'model-quota-test' });
  assert.ok(calls.some(([method, body]) => method === 'RetrieveUserQuotaSummary' && body.forceRefresh === false && body.request && typeof body.request === 'object'));
  const groups = status.modelQuotaGroups;
  assert.equal(resolveModelQuotaGroup('Gemini 4 Neon High', groups).window, '5h');
  assert.equal(resolveModelQuotaGroup('Gemini 4 Neon High', groups).remainingFraction, 0.49);
  assert.equal(resolveModelQuotaGroup('Gemini 4 Neon High', groups).resetTime, '2026-11-24T06:00:00Z');
  assert.equal(resolveModelQuotaGroup('Gemini 4 Argon High', groups).remainingFraction, 0.55);
  assert.equal(resolveModelQuotaGroup('Claude Opus', groups).remainingFraction, 0);
  assert.equal(resolveModelQuotaGroup('claude_opus_5_5', groups).remainingFraction, 0);
  assert.equal(resolveModelQuotaGroup('Unknown model', groups), null);

  // Transient RetrieveUserQuotaSummary failure preserves previous quota groups for the same account
  const degraded = await fetchUserStatusFromHost({
    force: true,
    remoteHostId: 'model-quota-test',
    requestFn: async (method) => {
      if (method === 'GetUserStatus') return { userStatus: { email: 'user@example.com' } };
      if (method === 'GetAvailableModels') return {};
      if (method === 'RetrieveUserQuotaSummary') throw new Error('temporary 503');
      throw new Error(`Unexpected method: ${method}`);
    }
  });
  assert.equal(degraded.modelQuotaGroups.length, 3);

  // Account switch must NOT leak previous account's quota groups on transient failure
  const otherAccount = await fetchUserStatusFromHost({
    force: true,
    remoteHostId: 'model-quota-test',
    requestFn: async (method) => {
      if (method === 'GetUserStatus') return { userStatus: { email: 'other@example.com' } };
      if (method === 'GetAvailableModels') return {};
      if (method === 'RetrieveUserQuotaSummary') throw new Error('temporary 503');
      throw new Error(`Unexpected method: ${method}`);
    }
  });
  assert.equal(otherAccount.modelQuotaGroups, undefined);
});

test('quota summary supports top-level buckets and dedicated model groups without cross-leaking', async () => {
  const status = await fetchUserStatusFromHost({
    force: true,
    remoteHostId: 'model-quota-buckets-test',
    requestFn: async (method) => {
      if (method === 'GetUserStatus') return { userStatus: {} };
      if (method === 'GetAvailableModels') return {};
      if (method === 'RetrieveUserQuotaSummary') {
        return {
          response: {
            buckets: [
              { displayName: 'Gemini 4 Models', window: 'daily', remaining: { remainingFraction: 0.72 } },
              { displayName: 'Gemini 4 Carbon', window: 'weekly', remainingFraction: 0.35 },
              { displayName: 'Claude Models', window: '5h', remainingFraction: 0.81 }
            ]
          }
        };
      }
      throw new Error(`Unexpected method: ${method}`);
    }
  });

  const groups = status.modelQuotaGroups;
  assert.equal(resolveModelQuotaGroup('Gemini 4 Carbon (High)', groups).remainingFraction, 0.35);
  assert.equal(resolveModelQuotaGroup('Gemini 4 Neon (High)', groups).remainingFraction, 0.72);
  assert.equal(resolveModelQuotaGroup('Gemini 4 Neon (High)', groups).window, 'daily');
  assert.equal(resolveModelQuotaGroup(['Claude Sonnet 5.5', 'claude_sonnet_5_5'], groups).remainingFraction, 0.81);
  // When no dedicated Argon group exists, Argon falls back to shared Gemini group instead of losing weekly quota
  assert.equal(resolveModelQuotaGroup('Gemini 4 Argon (High)', groups).remainingFraction, 0.72);
});

test('Pro-tier quota group splits (Gemini Pro/Flash, multi-model names, description fallback) match accurately', async () => {
  const status = await fetchUserStatusFromHost({
    force: true,
    remoteHostId: 'model-quota-pro-test',
    requestFn: async (method) => {
      if (method === 'GetUserStatus') return { userStatus: { userTier: { name: 'Google AI Pro' } } };
      if (method === 'GetAvailableModels') return {};
      if (method === 'RetrieveUserQuotaSummary') {
        return {
          response: {
            groups: [
              { displayName: 'Gemini Pro (Shared)', buckets: [{ window: 'weekly', remainingFraction: 0.44 }] },
              { displayName: 'Gemini 3 Flash', buckets: [{ window: 'weekly', remainingFraction: 0.91 }] },
              { displayName: 'Gemini 4 Neon & Carbon', buckets: [{ window: 'weekly', remainingFraction: 0.33 }] },
              { displayName: 'Partner Models', description: 'Includes Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B', buckets: [{ window: 'weekly', remainingFraction: 0.25 }] }
            ]
          }
        };
      }
      throw new Error(`Unexpected method: ${method}`);
    }
  });

  const groups = status.modelQuotaGroups;
  assert.equal(resolveModelQuotaGroup('Gemini 3.1 Pro (High)', groups).remainingFraction, 0.44);
  assert.equal(resolveModelQuotaGroup('Gemini 4 Hydrogen (High)', groups).remainingFraction, 0.44);
  assert.equal(resolveModelQuotaGroup('Gemini 3.8 Flash (High)', groups).remainingFraction, 0.91);
  assert.equal(resolveModelQuotaGroup('Gemini 4 Neon (High)', groups).remainingFraction, 0.33);
  assert.equal(resolveModelQuotaGroup('Gemini 4 Carbon (High)', groups).remainingFraction, 0.33);
  assert.equal(resolveModelQuotaGroup('Claude Opus 5.5 (High)', groups).remainingFraction, 0.25);
  assert.equal(resolveModelQuotaGroup('Unknown model', groups), null);
});

function createMinimalDomHarness() {
  class FakeElement {
    constructor(tagName) {
      this.tagName = String(tagName || 'div').toUpperCase();
      this.id = '';
      this.className = '';
      this.children = [];
      this.parentElement = null;
      this.attributes = new Map();
      this.hidden = false;
      this.title = '';
      this._textContent = '';
      this._value = null;
      this.shadowRoot = null;
      this.rect = { left: 0, top: 0, width: 220, height: 32, right: 220, bottom: 32 };
      this._listeners = new Map();
      this.style = {
        _props: new Map(),
        setProperty(k, v) { this._props.set(k, String(v)); },
        getPropertyValue(k) { return this._props.get(k) || ''; },
        removeProperty(k) { this._props.delete(k); },
        cssText: ''
      };
      this.classList = {
        contains: (c) => String(this.className || '').split(/\s+/).includes(c),
        add: (c) => {
          const parts = String(this.className || '').split(/\s+/).filter(Boolean);
          if (!parts.includes(c)) parts.push(c);
          this.className = parts.join(' ');
        },
        remove: (c) => {
          this.className = String(this.className || '').split(/\s+/).filter(x => x && x !== c).join(' ');
        },
        toggle: (c, force) => {
          const has = this.classList.contains(c);
          const next = force !== undefined ? Boolean(force) : !has;
          if (next) this.classList.add(c);
          else this.classList.remove(c);
        }
      };
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc.body || cur === doc.documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    get firstChild() { return this.children[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get nextSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? (this.parentElement.children[idx + 1] || null) : null;
    }
    get textContent() {
      if (this.children.length) return this.children.map(c => c.textContent).join('');
      return this._textContent;
    }
    set textContent(v) {
      this._textContent = String(v ?? '');
      this.children = [];
    }
    get value() { return this._value; }
    set value(v) {
      this._value = this.tagName === 'PROGRESS' ? Number(v) : String(v ?? '');
      this.attributes.set('value', String(v ?? ''));
    }
    set innerHTML(html) {
      this._innerHTML = String(html || '');
      this.children = [];
      const stripped = this._innerHTML.replace(/<style\b[\s\S]*?<\/style>/gi, '');
      const tagRe = /<([a-z][a-z0-9-]*)\b([^>]*)>/gi;
      let m;
      while ((m = tagRe.exec(stripped)) !== null) {
        const child = new FakeElement(m[1]);
        const attrStr = m[2] || '';
        const attrRe = /([a-zA-Z0-9_:-]+)(?:="([^"]*)")?/g;
        let am;
        while ((am = attrRe.exec(attrStr)) !== null) {
          const k = am[1];
          const val = am[2] ?? '';
          if (k === 'id') child.id = val;
          else if (k === 'class') child.className = val;
          else if (k === 'hidden') child.hidden = true;
          child.attributes.set(k, val);
        }
        child.parentElement = this;
        this.children.push(child);
      }
    }
    attachShadow() {
      this.shadowRoot = new FakeElement('shadow-root');
      return this.shadowRoot;
    }
    append(...children) {
      for (const child of children) this.appendChild(child);
    }
    appendChild(child) {
      if (child.parentElement) child.remove();
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentElement) child.remove();
      const idx = this.children.indexOf(ref);
      child.parentElement = this;
      if (idx === -1) this.children.push(child);
      else this.children.splice(idx, 0, child);
      return child;
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
    replaceChildren(...nodes) {
      for (const c of this.children) c.parentElement = null;
      this.children = [];
      for (const n of nodes) {
        if (n) this.appendChild(n);
      }
    }
    contains(node) {
      let cur = node;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (matchesSimpleSelector(cur, sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
      if (k === 'hidden') this.hidden = true;
    }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    hasAttribute(k) { return this.attributes.has(k); }
    removeAttribute(k) {
      this.attributes.delete(k);
      if (k === 'value') this._value = null;
      if (k === 'hidden') this.hidden = false;
    }
    getBoundingClientRect() { return this.rect; }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
    click() {
      for (const fn of this._listeners.get('click') || []) fn({ stopPropagation() {} });
    }
    cloneNode() {
      const c = new FakeElement(this.tagName);
      c._textContent = this.textContent;
      return c;
    }
    getElementById(id) {
      for (const node of walk(this)) {
        if (node.id === id) return node;
      }
      return null;
    }
    querySelectorAll(sel) {
      const selectors = String(sel).split(',').map(s => s.trim()).filter(Boolean);
      const out = [];
      for (const node of walk(this)) {
        if (node === this) continue;
        if (selectors.some(s => matchesSimpleSelector(node, s))) out.push(node);
      }
      return out;
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
  }

  function* walk(root) {
    yield root;
    for (const c of root.children) yield* walk(c);
  }

  function matchesSimpleSelector(el, sel) {
    if (!el || !sel) return false;
    if (sel.startsWith('#')) return el.id === sel.slice(1);
    if (sel === 'div[role="navigation"]') return el.tagName === 'DIV' && el.getAttribute('role') === 'navigation';
    if (sel === 'nav') return el.tagName === 'NAV';
    if (sel === 'aside') return el.tagName === 'ASIDE';
    if (sel === '[class*="@container/titlebar"]') return String(el.className || '').includes('@container/titlebar');
    if (sel === '[data-testid="model-selector-trigger"]') return el.getAttribute('data-testid') === 'model-selector-trigger';
    if (sel === 'button') return el.tagName === 'BUTTON';
    if (sel === 'a') return el.tagName === 'A';
    if (sel === '[role="button"]') return el.getAttribute('role') === 'button';
    if (sel === '[data-i18n]') return el.hasAttribute('data-i18n');
    if (sel === '[data-i18n-title]') return el.hasAttribute('data-i18n-title');
    if (sel === '[data-i18n-aria]') return el.hasAttribute('data-i18n-aria');
    if (sel === '[data-i18n-placeholder]') return el.hasAttribute('data-i18n-placeholder');
    const attrMatch = sel.match(/^\[([a-zA-Z0-9_-]+)="([^"]*)"\]$/);
    if (attrMatch) return el.getAttribute(attrMatch[1]) === attrMatch[2];
    return false;
  }

  const docListeners = new Map();
  const doc = {
    hidden: false,
    documentElement: new FakeElement('html'),
    head: new FakeElement('head'),
    body: new FakeElement('body'),
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag),
    createDocumentFragment: () => new FakeElement('fragment'),
    createTextNode: (t) => { const el = new FakeElement('#text'); el._textContent = String(t ?? ''); return el; },
    getElementById: (id) => doc.body.getElementById(id) || doc.head.getElementById(id),
    querySelector: (sel) => doc.body.querySelector(sel),
    querySelectorAll: (sel) => doc.body.querySelectorAll(sel),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => { docListeners.get(type)?.delete(fn); },
    _dispatch: (type, evt) => {
      for (const fn of [...(docListeners.get(type) || [])]) fn(evt);
    }
  };
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  return { doc, FakeElement };
}

function bootQuotaRendererFixture(options = {}) {
  const { doc } = createMinimalDomHarness();

  // Simulated Antigravity sidebar (collapsible wrapper + display:contents wrapper) + titlebar + model selector
  const navWrapper = doc.createElement('div');
  navWrapper.rect = { left: 0, top: 0, width: 240, height: 800, right: 240, bottom: 800 };
  navWrapper.computedStyle = { display: 'flex', overflowX: 'hidden', visibility: 'visible', opacity: '1' };
  const contentsWrapper = doc.createElement('div');
  // display: contents has 0x0 rect even when sidebar is expanded! Must NOT falsely trigger collapse!
  contentsWrapper.rect = { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  contentsWrapper.computedStyle = { display: 'contents', visibility: 'visible', opacity: '1' };
  const nav = doc.createElement('div');
  nav.setAttribute('role', 'navigation');
  nav.rect = { left: 0, top: 0, width: 240, height: 800, right: 240, bottom: 800 };
  const navHeader = doc.createElement('div');
  navHeader.rect = { left: 0, top: 0, width: 240, height: 40, right: 240, bottom: 40 };
  const navList = doc.createElement('div');
  navList.rect = { left: 0, top: 40, width: 240, height: 700, right: 240, bottom: 740 };
  const settingsFooter = doc.createElement('div');
  settingsFooter.rect = { left: 0, top: 750, width: 240, height: 48, right: 240, bottom: 798 };
  const settingsBtn = doc.createElement('button');
  settingsBtn.textContent = '设置';
  settingsBtn.rect = { left: 8, top: 758, width: 224, height: 32, right: 232, bottom: 790 };
  settingsFooter.appendChild(settingsBtn);
  nav.appendChild(navHeader);
  nav.appendChild(navList);
  nav.appendChild(settingsFooter);
  contentsWrapper.appendChild(nav);
  navWrapper.appendChild(contentsWrapper);
  doc.body.appendChild(navWrapper);

  const titlebar = doc.createElement('div');
  titlebar.className = '@container/titlebar flex items-center';
  doc.body.appendChild(titlebar);

  const trigger = doc.createElement('button');
  trigger.setAttribute('data-testid', 'model-selector-trigger');
  trigger.textContent = options.initialModel || 'Gemini 4 Neon (High)';
  trigger.rect = { left: 300, top: 740, width: 160, height: 28, right: 460, bottom: 768 };
  doc.body.appendChild(trigger);

  const windowListeners = new Map();
  const sandbox = {
    console, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, RegExp, Promise, Error, URL, AbortController,
    document: doc,
    location: { protocol: 'https:', hostname: '127.0.0.1', pathname: '/c/11111111-2222-3333-4444-555555555555' },
    ...(options.clock ? {Date:options.clock} : {}),
    ...(options.remote ? {__AGContextMeterRemote:options.remote} : {}),
    navigator: { platform: options.platform || 'MacIntel', language: 'zh-CN' },
    localStorage: { _m: new Map(), getItem(k) { return this._m.get(k) ?? null; }, setItem(k, v) { this._m.set(k, String(v)); } },
    matchMedia: () => ({ matches: true, addEventListener: () => {} }),
    getComputedStyle: (el) => el?.computedStyle || { backgroundColor: 'rgb(24, 24, 24)', display: 'block', visibility: 'visible', opacity: '1' },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    addEventListener: (type, fn) => {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => { windowListeners.get(type)?.delete(fn); },
    ...(options.bootSettings !== undefined ? { __AGContextMeterSettings: options.bootSettings } : {}),
    ...(options.contextMeterAPI ? { contextMeterAPI: options.contextMeterAPI } : {})
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const dispatchWindowEvent = (type, evt) => {
    for (const fn of [...(windowListeners.get(type) || [])]) fn(evt);
  };

  const coreSrc = fs.readFileSync(path.join(ROOT, 'payload', 'dist', 'meter-core.js'), 'utf8');
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'payload', 'dist', 'meter-renderer.js'), 'utf8');
  vm.runInNewContext(`${coreSrc}\n${rendererSrc}`, sandbox, { filename: options.filename || 'meter-renderer-quota-test.js' });
  return { doc, sandbox, api: sandbox.__AGContextMeter, navWrapper, nav, settingsFooter, trigger, dispatchWindowEvent, windowListeners };
}

test('renderer mounts model quota above Settings in sidebar, survives language switch, and handles collapse memory', async () => {
  const { doc, sandbox, api, navWrapper, nav, settingsFooter, trigger } = bootQuotaRendererFixture();
  assert.ok(api, 'meter runtime should initialize');

  // Feed real quota payload (both groups and per-model configs)
  const weeklyResetIso = new Date(Date.now() + (3 * 24 + 5) * 3600 * 1000).toISOString();
  const fiveHourResetIso = new Date(Date.now() + (2 * 60 + 15) * 60 * 1000).toISOString();
  api.applyTokenHistoryPayload({
    rawPlanStatus: {
      status: 'identified',
      email: 'user@example.com',
      modelQuotaGroups: [
        { displayName: 'Gemini Models', buckets: [
          { window: 'weekly', remainingFraction: 0.62, resetTime: weeklyResetIso },
          { window: '5h', remainingFraction: 0.12, resetTime: fiveHourResetIso }
        ] },
        { displayName: 'Claude & GPT Models', buckets: [
          { window: 'weekly', remainingFraction: 0.002, resetTime: new Date(Date.now() + 2 * 3600 * 1000).toISOString() },
          { window: '5h', remainingFraction: 0.45, resetTime: fiveHourResetIso }
        ] },
        { displayName: 'Gemini 4 Argon', buckets: [
          { window: 'weekly', remainingFraction: 0.55, resetTime: weeklyResetIso }
        ] }
      ]
    },
    cascadeModelConfigs: [
      { modelId: 'model-custom-x', label: 'Custom Model X', quotaInfo: { remainingFraction: 0.4, resetTime: fiveHourResetIso } }
    ],
    summary: { grandTotalTokens: 1000 },
    dailyMap: { '2026-11-24': { total: 1000, input: 600, output: 200, cache: 200, steps: 1 } }
  });

  const quotaHost = doc.getElementById('ag-model-quota-host');
  assert.ok(quotaHost, 'independent #ag-model-quota-host should exist');
  assert.equal(quotaHost.parentElement, nav, 'quota host should dock inside left sidebar nav');
  assert.equal(quotaHost.nextSibling, settingsFooter, 'quota host should sit directly above Settings footer');
  assert.equal(doc.getElementById('ag-context-meter').contains(quotaHost), false, 'quota host must not be trapped inside topbar host');

  let qs = api.getModelQuotaStateForTest();
  assert.equal(qs.hidden, false);
  assert.equal(qs.dock, 'sidebar');
  assert.equal(qs.minimized, false);
  assert.equal(qs.cardVisible, true);
  assert.equal(qs.dotVisible, false);
  assert.equal(qs.primaryTitle, '本周');
  assert.ok(qs.primaryReset.includes('3天') && qs.primaryReset.includes('重置'), `expected weekly reset countdown, got: ${qs.primaryReset}`);
  assert.equal(qs.amount, '已用 38%');
  assert.equal(qs.progressValue, 38);
  assert.equal(qs.primaryState, 'normal');
  assert.equal(qs.toggle5hVisible, true);
  assert.equal(qs.show5hRow, true);
  assert.equal(qs.title5h, '5 小时');
  assert.ok(qs.reset5h.includes('2时') && qs.reset5h.includes('重置'), `expected 5h reset countdown, got: ${qs.reset5h}`);
  assert.equal(qs.amount5h, '已用 88%');
  assert.equal(qs.progress5hValue, 88);
  assert.equal(qs.state5h, 'warn');
  assert.equal(qs.quotaState, 'warn'); // worst of visible rows
  assert.ok(qs.title.includes('本周已用 38%'));
  assert.ok(qs.title.includes('5 小时已用 88%'));
  assert.ok(qs.title.includes('重置：'));

  // Toggle 5h row hidden -> hides 5h row, lights alert dot because 5h is in warn state
  assert.equal(api.toggleModelQuota5hForTest(), false);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.toggle5hVisible, true);
  assert.equal(qs.show5hRow, false);
  assert.equal(qs.alertDot5hVisible, true);
  assert.equal(qs.quotaState, 'normal');
  assert.equal(sandbox.localStorage.getItem('ag_quota_show_5h'), '0');

  // Minimize while 5h is hidden -> dot shows SINGLE outer ring only (inner ring + track hidden!)
  assert.equal(api.setModelQuotaMinimizedForTest(true), true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.minimized, true);
  assert.equal(qs.cardVisible, false);
  assert.equal(qs.dotVisible, true);
  assert.equal(qs.quotaState, 'normal', 'host state matches visible outer ring when 5h is hidden');
  assert.equal(qs.dotOuterState, 'normal', 'outer ring (weekly 38%) should stay normal');
  assert.equal(qs.dotOuterOpacity, '1');
  assert.ok(parseFloat(qs.dotOuterDash) > 17 && parseFloat(qs.dotOuterDash) < 20, `outer arc ~38% of 48.69, got ${qs.dotOuterDash}`);
  assert.equal(qs.dotInnerVisible, false, 'when 5h is collapsed, minimized dot must show single outer ring only');
  assert.ok(qs.dotTitle.includes('本周已用 38%') && qs.dotTitle.includes('5 小时已用 88%') && qs.dotTitle.includes('重置：'));
  assert.equal(sandbox.localStorage.getItem('ag_quota_minimized'), '1');

  // Expand back from dot -> restores weekly-only, then re-enable 5h row and verify dual concentric rings!
  assert.equal(api.setModelQuotaMinimizedForTest(false), false);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.minimized, false);
  assert.equal(qs.cardVisible, true);
  assert.equal(qs.show5hRow, false);

  assert.equal(api.toggleModelQuota5hForTest(), true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.show5hRow, true);
  assert.equal(qs.alertDot5hVisible, false);
  assert.equal(qs.quotaState, 'warn');
  assert.equal(qs.dotOuterState, 'normal');
  assert.equal(qs.dotInnerVisible, true, 'when 5h is expanded, dot renders dual concentric rings');
  assert.equal(qs.dotInnerState, 'warn', 'inner ring (5h 88%) independently shows warn state');
  assert.equal(qs.dotInnerOpacity, '1');
  assert.ok(parseFloat(qs.dotInnerDash) > 23 && parseFloat(qs.dotInnerDash) < 25, `inner arc ~88% of 27.33, got ${qs.dotInnerDash}`);

  // Language switch must NOT wipe modelQuotaConfigs or modelQuotaGroups, and must re-render immediately
  await api.setPanelLanguage('en', { persist: false });
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.configsCount, 1, 'language switch must preserve modelQuotaConfigs');
  assert.equal(qs.groupsCount, 3, 'language switch must preserve modelQuotaGroups');
  assert.equal(qs.primaryTitle, 'Weekly');
  assert.ok(qs.primaryReset.includes('3d'), `expected en countdown, got: ${qs.primaryReset}`);
  assert.ok(qs.reset5h.includes('2h'), `expected en 5h countdown, got: ${qs.reset5h}`);
  assert.equal(qs.amount, '38% used');
  assert.equal(qs.title5h, '5h');
  assert.equal(qs.amount5h, '88% used');

  // Partial payload without modelQuotaGroups (e.g., archive fallback) must NOT wipe existing quota groups
  api.applyTokenHistoryPayload({
    rawPlanStatus: { status: 'identified', email: 'user@example.com' },
    summary: { grandTotalTokens: 1000 },
    dailyMap: { '2026-11-24': { total: 1000, input: 600, output: 200, cache: 200, steps: 1 } }
  });
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.groupsCount, 3);
  assert.equal(qs.amount, '38% used');

  // Claude shows weekly (danger, 99% clamped for 0 < remaining < 0.005) + 5h simultaneously, with independent ring colors
  trigger.textContent = 'Claude Opus 5.5';
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.primaryTitle, 'Weekly');
  assert.equal(qs.primaryState, 'danger');
  assert.equal(qs.quotaState, 'danger');
  assert.equal(qs.amount, '99% used');
  assert.equal(qs.progressValue, 99);
  assert.equal(qs.show5hRow, true);
  assert.equal(qs.amount5h, '55% used');
  assert.equal(qs.dotOuterState, 'danger');
  assert.equal(qs.dotInnerVisible, true);
  assert.equal(qs.dotInnerState, 'normal');

  // Argon has only weekly -> 5h toggle AND inner ring/track are hidden cleanly
  trigger.textContent = 'Gemini 4 Argon (High)';
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.primaryTitle, 'Weekly');
  assert.equal(qs.amount, '45% used');
  assert.equal(qs.toggle5hVisible, false);
  assert.equal(qs.show5hRow, false);
  assert.equal(qs.dotOuterState, 'normal');
  assert.equal(qs.dotOuterOpacity, '1');
  assert.equal(qs.dotInnerVisible, false, 'single-window model (Argon) must hide inner ring and track');

  // Unknown model with no quota data -> no colored arc drawn on outer ring, inner ring hidden
  trigger.textContent = 'Unknown Model Z';
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.dotOuterState, 'unknown');
  assert.equal(qs.dotOuterOpacity, '0');
  assert.equal(qs.dotInnerVisible, false);

  // Per-model fallback still works after language switch (and has no dangling leading "·" when window title is empty)
  trigger.textContent = 'Custom Model X';
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.amount, '60% used');
  assert.equal(qs.progressValue, 60);
  assert.equal(qs.primaryTitle, '');
  assert.ok(qs.primaryReset.includes('2h') && !qs.primaryReset.startsWith('·'), `expected clean countdown without leading dot, got: ${qs.primaryReset}`);
  assert.equal(qs.toggle5hVisible, false);
  assert.equal(qs.dotInnerVisible, false);

  // 1) While expanded in sidebar: collapsing sidebar auto-minimizes to status dot on body
  assert.equal(api.getModelQuotaStateForTest().minimized, false);
  nav.rect = { left: 0, top: 0, width: 0, height: 800, right: 0, bottom: 800 };
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.hidden, false);
  assert.equal(qs.dock, 'fixed');
  assert.equal(qs.minimized, true, 'collapsing sidebar while expanded should auto-minimize to dot');
  assert.equal(qs.dotVisible, true);
  assert.equal(qs.cardVisible, false);
  assert.equal(quotaHost.parentElement, doc.body);

  // Peeking by clicking dot while sidebar stays collapsed expands temporary floating card
  api.setModelQuotaMinimizedForTest(false);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.dock, 'fixed');
  assert.equal(qs.minimized, false);
  assert.equal(qs.cardVisible, true);

  // Re-expanding sidebar restores remembered expanded state above Settings footer
  nav.rect = { left: 0, top: 0, width: 240, height: 800, right: 240, bottom: 800 };
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.dock, 'sidebar');
  assert.equal(qs.minimized, false, 're-expanding sidebar should restore remembered expanded state');
  assert.equal(quotaHost.parentElement, nav);

  // 2) While manually minimized in sidebar: collapsing then re-expanding sidebar MUST stay minimized!
  api.setModelQuotaMinimizedForTest(true);
  assert.equal(api.getModelQuotaStateForTest().minimized, true);

  // Collapsing via transform translateX(-100%) (width stays 240, right=0) moves dot to body
  nav.rect = { left: -240, top: 0, width: 240, height: 800, right: 0, bottom: 800 };
  api.renderModelQuotaForTest(true);
  assert.equal(api.getModelQuotaStateForTest().dock, 'fixed');
  assert.equal(api.getModelQuotaStateForTest().minimized, true);
  assert.equal(quotaHost.parentElement, doc.body);

  // Re-expanding sidebar remembers userMinimized=true -> MUST NOT auto-expand!
  nav.rect = { left: 0, top: 0, width: 240, height: 800, right: 240, bottom: 800 };
  api.renderModelQuotaForTest(true);
  assert.equal(api.getModelQuotaStateForTest().dock, 'sidebar');
  assert.equal(api.getModelQuotaStateForTest().minimized, true, 're-expanding sidebar must stay minimized when user minimized before collapsing');

  // Restore expanded state and test outer clipping wrapper collapse (width=0 while inner nav stays 240)
  api.setModelQuotaMinimizedForTest(false);
  assert.equal(api.getModelQuotaStateForTest().minimized, false);

  navWrapper.rect = { left: 0, top: 0, width: 0, height: 800, right: 0, bottom: 800 };
  api.renderModelQuotaForTest(true);
  assert.equal(api.getModelQuotaStateForTest().dock, 'fixed');
  assert.equal(api.getModelQuotaStateForTest().minimized, true);
  assert.equal(quotaHost.parentElement, doc.body);

  // Re-expanding wrapper re-docks expanded card above Settings footer; removing trigger (e.g. Settings page) hides it
  navWrapper.rect = { left: 0, top: 0, width: 240, height: 800, right: 240, bottom: 800 };
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.hidden, false);
  assert.equal(qs.dock, 'sidebar');
  assert.equal(qs.minimized, false);
  assert.equal(quotaHost.parentElement, nav);
  assert.equal(quotaHost.nextSibling, settingsFooter);

  trigger.remove();
  api.renderModelQuotaForTest(true);
  assert.equal(api.getModelQuotaStateForTest().hidden, true);

  // Dispose removes #ag-model-quota-host
  api.dispose();
  assert.equal(doc.getElementById('ag-model-quota-host'), null);
});

test('model quota display state (weekly-only / minimized single or dual ring) persists across random-port restarts via host uiPreferences', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hakimi-quota-persist-'));
  try {
    const quotaPayload = {
      rawPlanStatus: {
        status: 'identified',
        email: 'ultra@example.com',
        modelQuotaGroups: [
          { displayName: 'Gemini Models', buckets: [
            { window: 'weekly', remainingFraction: 0.62, resetTime: new Date(Date.now() + 72 * 3600 * 1000).toISOString() },
            { window: '5h', remainingFraction: 0.12, resetTime: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }
          ] }
        ]
      },
      summary: { grandTotalTokens: 100 },
      dailyMap: { '2026-11-24': { total: 100, input: 50, output: 25, cache: 25, steps: 1 } }
    };
    const bootRendererOnFreshOrigin = (bootSettings) => bootQuotaRendererFixture({
      bootSettings,
      filename: 'meter-renderer-persist-test.js',
      contextMeterAPI: {
        getSettings: async () => getPluginSettings({ agDir: tmpDir }),
        saveSettings: async (p) => savePluginSettings(p, { agDir: tmpDir })
      }
    });
    const getDisplayModeButton = doc => doc.getElementById('ag-model-quota-host')
      .shadowRoot.getElementById('model-quota-display-mode');

    // Session 1: User hides 5h row and minimizes to single-ring dot, then exits
    const { api: api1, doc: doc1 } = bootRendererOnFreshOrigin(getPluginSettings({ agDir: tmpDir }));
    api1.applyTokenHistoryPayload(quotaPayload);
    const mode1 = getDisplayModeButton(doc1);
    assert.equal(api1.getModelQuotaStateForTest().progressValue, 38);
    mode1.click();
    const remaining = api1.getModelQuotaStateForTest();
    assert.equal(remaining.progressValue, 62);
    assert.equal(remaining.progress5hValue, 12);
    assert.match(remaining.amount, /62%/);
    assert.match(remaining.title, /(?:剩余|remaining)/);
    assert.equal(remaining.state5h, 'warn', 'color still reflects the same low quota');
    api1.toggleModelQuota5hForTest(); // false -> weekly-only
    api1.setModelQuotaMinimizedForTest(true); // true -> minimized single ring
    await new Promise(r => setTimeout(r, 20));
    api1.dispose();

    const disk1 = getPluginSettings({ agDir: tmpDir });
    assert.equal(disk1.uiPreferences.quotaShow5h, false);
    assert.equal(disk1.uiPreferences.quotaDisplayMode, 'remaining');
    assert.equal(disk1.uiPreferences.quotaMinimized, true);

    // Session 2 (fresh port, empty localStorage): restarts directly as minimized SINGLE-RING dot!
    const { api: api2, doc: doc2 } = bootRendererOnFreshOrigin(disk1);
    api2.applyTokenHistoryPayload(quotaPayload);
    let qs = api2.getModelQuotaStateForTest();
    assert.equal(qs.minimized, true);
    assert.equal(qs.dotVisible, true);
    assert.equal(qs.cardVisible, false);
    assert.equal(qs.dotInnerVisible, false, 'single-ring dot must persist across restart');
    assert.equal(qs.dotOuterState, 'normal');

    // Expanding in Session 2 shows weekly-only (no 5h row), then user re-enables 5h and minimizes as DUAL-RING dot
    api2.setModelQuotaMinimizedForTest(false);
    qs = api2.getModelQuotaStateForTest();
    assert.equal(qs.cardVisible, true);
    assert.equal(qs.show5hRow, false, 'weekly-only state must persist across restart');
    assert.equal(qs.progressValue, 62, 'remaining mode must survive a fresh origin');
    assert.match(qs.dotTitle, /62%/);
    getDisplayModeButton(doc2).click();
    assert.equal(api2.getModelQuotaStateForTest().progressValue, 38);

    api2.toggleModelQuota5hForTest(); // true -> weekly + 5h
    api2.setModelQuotaMinimizedForTest(true); // true -> minimized dual ring
    await new Promise(r => setTimeout(r, 20));
    api2.dispose();

    // Session 3 (fresh port, empty localStorage): restarts directly as minimized DUAL-RING dot!
    const disk2 = getPluginSettings({ agDir: tmpDir });
    assert.equal(disk2.uiPreferences.quotaShow5h, true);
    assert.equal(disk2.uiPreferences.quotaDisplayMode, 'used');
    assert.equal(disk2.uiPreferences.quotaMinimized, true);

    const { api: api3 } = bootRendererOnFreshOrigin(disk2);
    api3.applyTokenHistoryPayload(quotaPayload);
    qs = api3.getModelQuotaStateForTest();
    assert.equal(qs.minimized, true);
    assert.equal(qs.dotVisible, true);
    assert.equal(qs.dotInnerVisible, true, 'dual-ring dot must persist across restart');
    assert.equal(qs.dotOuterState, 'normal');
    assert.equal(qs.dotInnerState, 'warn');
    api3.dispose();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

function attachMockModelSelectorFiber(trigger) {
  const neonLow = { label: 'Gemini 4 Neon (Low)', value: 'MODEL_NEON_LOW', modelId: 'gemini-4-neon-low', disabled: false };
  const neonMed = { label: 'Gemini 4 Neon (Medium)', value: 'MODEL_NEON_MED', modelId: 'gemini-4-neon-medium', disabled: false };
  const neonHigh = { label: 'Gemini 4 Neon (High)', value: 'MODEL_NEON_HIGH', modelId: 'gemini-4-neon-high', disabled: false };
  const neonExtra = { label: 'Gemini 4 Neon (Extra)', value: 'MODEL_NEON_XHIGH', modelId: 'gemini-4-neon-xhigh', disabled: false };
  const claudeLow = { label: 'Claude Opus 5.5 (Low)', value: 'MODEL_CLAUDE_LOW', modelId: 'claude-opus-5-5-low', disabled: false };
  const claudeMed = { label: 'Claude Opus 5.5 (Medium)', value: 'MODEL_CLAUDE_MED', modelId: 'claude-opus-5-5-medium', disabled: false };
  const claudeHigh = { label: 'Claude Opus 5.5 (High)', value: 'MODEL_CLAUDE_HIGH', modelId: 'claude-opus-5-5-high', disabled: false };
  const flashOnly = { label: 'Gemini 3 Flash', value: 'MODEL_FLASH', modelId: 'gemini-3-flash', disabled: false };

  const effortIndex = new Map([
    ['gemini-4-neon', new Map([['low', neonLow], ['medium', neonMed], ['high', neonHigh], ['xhigh', neonExtra]])],
    ['claude-opus-5-5', new Map([['low', claudeLow], ['medium', claudeMed], ['high', claudeHigh]])]
  ]);
  const groupedModels = {
    'gemini-4-neon': {
      displayName: 'Gemini 4 Neon',
      supportedThinkingLevels: [
        { thinkingSuffix: 'low', thinkingDisplayName: 'Low' },
        { thinkingSuffix: 'medium', thinkingDisplayName: 'Medium' },
        { thinkingSuffix: 'high', thinkingDisplayName: 'High' },
        { thinkingSuffix: 'xhigh', thinkingDisplayName: 'Extra' }
      ]
    },
    'claude-opus-5-5': {
      displayName: 'Claude Opus 5.5',
      supportedThinkingLevels: [
        { thinkingSuffix: 'low', thinkingDisplayName: 'Low' },
        { thinkingSuffix: 'medium', thinkingDisplayName: 'Medium' },
        { thinkingSuffix: 'high', thinkingDisplayName: 'High' }
      ]
    }
  };
  const selectedCalls = [];
  const providerValue = {
    selectedModel: neonHigh,
    modelOptions: [neonLow, neonMed, neonHigh, neonExtra, claudeLow, claudeMed, claudeHigh, flashOnly],
    groups: [
      { groupName: 'Recommended', options: [neonLow, claudeLow, flashOnly] }
    ],
    effortIndex,
    userStatus: { cascadeModelConfigData: { groupedModels } },
    setSelectedModel(opt) {
      selectedCalls.push(opt);
      providerValue.selectedModel = opt;
      trigger.textContent = opt.label;
    }
  };
  trigger.__reactFiber$mock = {
    return: {
      return: {
        memoizedProps: { value: providerValue }
      }
    }
  };
  return { providerValue, selectedCalls, options: { neonLow, neonMed, neonHigh, neonExtra, claudeLow, claudeMed, claudeHigh, flashOnly } };
}

test('quota header displays effort with quick up/down/cycle controls and secondary shortcut popover', async () => {
  const { doc, api, trigger, dispatchWindowEvent, windowListeners } = bootQuotaRendererFixture({
    initialModel: 'Gemini 4 Neon (High)'
  });
  const mockFiber = attachMockModelSelectorFiber(trigger);

  api.applyTokenHistoryPayload({
    rawPlanStatus: {
      status: 'identified',
      email: 'user@example.com',
      modelQuotaGroups: [
        { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: 0.7 }] },
        { displayName: 'Claude & GPT Models', buckets: [{ window: 'weekly', remainingFraction: 0.5 }] }
      ]
    },
    summary: { grandTotalTokens: 100 },
    dailyMap: { '2026-11-24': { total: 100, input: 50, output: 25, cache: 25, steps: 1 } }
  });

  // 1. Shortcuts default to completely empty
  const initShortcuts = JSON.parse(JSON.stringify(api.getModelShortcutsForTest()));
  assert.deepEqual(initShortcuts.actions, {
    effortUp: '',
    effortDown: '',
    effortCycle: '',
    modelNext: '',
    modelPrev: ''
  });
  assert.deepEqual(initShortcuts.presets, []);

  // 2. Quota header shows clean model name + Effort + active up/down buttons
  let qs = api.getModelQuotaStateForTest();
  assert.equal(qs.label, 'Gemini 4 Neon');
  assert.equal(qs.effortVisible, true);
  assert.equal(qs.effortValue, 'High');
  assert.equal(qs.effortStepperVisible, true);
  assert.equal(qs.effortCanUp, true);
  assert.equal(qs.effortCanDown, true);
  assert.deepEqual([...qs.effortOptions], ['Low', 'Medium', 'High', 'Extra']);
  assert.equal(qs.shortcutsCount, 0);
  assert.equal(qs.shortcutsDotVisible, false);

  const qShadow = doc.getElementById('ag-model-quota-host').shadowRoot;
  const upBtn = qShadow.getElementById('model-quota-effort-up');
  const downBtn = qShadow.getElementById('model-quota-effort-down');
  const pillBtn = qShadow.getElementById('model-quota-effort-pill');
  const shortcutsBtn = qShadow.getElementById('model-quota-shortcuts-btn');

  // Step up: High -> Extra (max -> up button disabled)
  upBtn.click();
  qs = api.getModelQuotaStateForTest();
  assert.equal(mockFiber.providerValue.selectedModel.modelId, 'gemini-4-neon-xhigh');
  assert.equal(qs.effortValue, 'Extra');
  assert.equal(qs.effortCanUp, false);
  assert.equal(qs.effortCanDown, true);

  // Step down x3: Extra -> High -> Medium -> Low (min -> down button disabled)
  downBtn.click();
  assert.equal(api.getModelQuotaStateForTest().effortValue, 'High');
  downBtn.click();
  assert.equal(api.getModelQuotaStateForTest().effortValue, 'Medium');
  downBtn.click();
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.effortValue, 'Low');
  assert.equal(qs.effortCanDown, false);
  assert.equal(qs.effortCanUp, true);

  // Click effort pill cycles Low -> Medium
  pillBtn.click();
  assert.equal(api.getModelQuotaStateForTest().effortValue, 'Medium');

  // Non-effort model hides the effort bar cleanly
  mockFiber.providerValue.setSelectedModel(mockFiber.options.flashOnly);
  api.renderModelQuotaForTest(true);
  qs = api.getModelQuotaStateForTest();
  assert.equal(qs.label, 'Gemini 3 Flash');
  assert.equal(qs.effortVisible, false);
  assert.equal(qs.effortStepperVisible, false);

  // Switch back to Neon (High) for shortcut tests
  mockFiber.providerValue.setSelectedModel(mockFiber.options.neonHigh);
  api.renderModelQuotaForTest(true);

  // 3. Open secondary shortcuts popover mounted on document.body (never trapped inside sidebar nav)
  shortcutsBtn.click();
  const scHost = doc.getElementById('ag-model-shortcuts-host');
  assert.ok(scHost, 'secondary shortcuts host should exist on document.body');
  assert.equal(scHost.parentElement, doc.body);
  assert.equal(api.getModelQuotaStateForTest().shortcutsPopoverOpen, true);

  const scShadow = scHost.shadowRoot;
  const makeKeyEvent = (opts) => ({
    key: opts.key || '',
    code: opts.code || '',
    metaKey: Boolean(opts.metaKey),
    ctrlKey: Boolean(opts.ctrlKey),
    altKey: Boolean(opts.altKey),
    shiftKey: Boolean(opts.shiftKey),
    isComposing: Boolean(opts.isComposing),
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopPropagation() { this.stopped = true; }
  });

  // Record Effort Up via popover button: bare key rejected, Meta+Q rejected, Alt+ArrowUp accepted
  const recUpBtn = scShadow.querySelector('[data-ms-record-action="effortUp"]');
  assert.ok(recUpBtn);
  recUpBtn.click();

  const bareEvt = makeKeyEvent({ key: 'e', code: 'KeyE' });
  dispatchWindowEvent('keydown', bareEvt);
  assert.equal(bareEvt.prevented, true);
  assert.equal(api.getModelShortcutsForTest().actions.effortUp, '', 'bare letter without modifier must be rejected');

  const reservedEvt = makeKeyEvent({ key: 'q', code: 'KeyQ', metaKey: true });
  dispatchWindowEvent('keydown', reservedEvt);
  assert.equal(api.getModelShortcutsForTest().actions.effortUp, '', 'Meta+KeyQ must be rejected');

  const altUpEvt = makeKeyEvent({ key: 'ArrowUp', code: 'ArrowUp', altKey: true });
  dispatchWindowEvent('keydown', altUpEvt);
  assert.equal(api.getModelShortcutsForTest().actions.effortUp, 'Alt+ArrowUp');
  assert.equal(api.formatShortcutForDisplayForTest('Alt+ArrowUp', true), '⌥↑');
  assert.equal(api.formatShortcutForDisplayForTest('Alt+ArrowUp', false), 'Alt+↑');

  // Record macOS Option+E (where e.key is mangled dead-key '´' but e.code is 'KeyE') for Effort Cycle
  scShadow.querySelector('[data-ms-record-action="effortCycle"]').click();
  dispatchWindowEvent('keydown', makeKeyEvent({ key: '´', code: 'KeyE', altKey: true }));
  assert.equal(api.getModelShortcutsForTest().actions.effortCycle, 'Alt+KeyE');

  // Record Meta+Shift+] for Next Model
  scShadow.querySelector('[data-ms-record-action="modelNext"]').click();
  dispatchWindowEvent('keydown', makeKeyEvent({ key: '}', code: 'BracketRight', metaKey: true, shiftKey: true }));
  assert.equal(api.getModelShortcutsForTest().actions.modelNext, 'Meta+Shift+BracketRight');

  // Add a Direct Model + Effort preset (Claude Opus 5.5 · Medium) via the popover UI and bind Alt+1
  scShadow.getElementById('ms-btn-add-preset').click();
  const modelSel = scShadow.getElementById('ms-preset-model');
  const effortSel = scShadow.getElementById('ms-preset-effort');
  modelSel.value = 'claude-opus-5-5';
  for (const fn of modelSel._listeners.get('change') || []) fn({});
  assert.equal(effortSel.hidden, false);
  effortSel.value = 'medium';
  scShadow.getElementById('ms-preset-confirm').click();
  // Confirm auto-starts recording for the new preset!
  dispatchWindowEvent('keydown', makeKeyEvent({ key: '¡', code: 'Digit1', altKey: true }));

  const savedSc = api.getModelShortcutsForTest();
  assert.equal(savedSc.presets.length, 1);
  assert.equal(savedSc.presets[0].modelKey, 'claude-opus-5-5');
  assert.equal(savedSc.presets[0].effortKey, 'medium');
  assert.equal(savedSc.presets[0].shortcut, 'Alt+Digit1');
  assert.equal(api.getModelQuotaStateForTest().shortcutsCount, 4);
  assert.equal(api.getModelQuotaStateForTest().shortcutsDotVisible, true);

  // Close popover with Escape
  dispatchWindowEvent('keydown', makeKeyEvent({ key: 'Escape', code: 'Escape' }));
  assert.equal(api.getModelQuotaStateForTest().shortcutsPopoverOpen, false);

  // 4. Execute configured global shortcuts!
  // Unbound key passes through untouched
  const normalTyping = makeKeyEvent({ key: 'a', code: 'KeyA' });
  dispatchWindowEvent('keydown', normalTyping);
  assert.equal(normalTyping.prevented, false);

  // IME composing event passes through untouched even if combo matches
  const imeEvt = makeKeyEvent({ key: 'ArrowUp', code: 'ArrowUp', altKey: true, isComposing: true });
  dispatchWindowEvent('keydown', imeEvt);
  assert.equal(imeEvt.prevented, false);

  // Alt+ArrowUp steps Neon High -> Extra
  const runUp = makeKeyEvent({ key: 'ArrowUp', code: 'ArrowUp', altKey: true });
  dispatchWindowEvent('keydown', runUp);
  assert.equal(runUp.prevented, true);
  assert.equal(mockFiber.providerValue.selectedModel.modelId, 'gemini-4-neon-xhigh');

  // Alt+KeyE wraps Extra -> Low
  dispatchWindowEvent('keydown', makeKeyEvent({ key: '´', code: 'KeyE', altKey: true }));
  assert.equal(mockFiber.providerValue.selectedModel.modelId, 'gemini-4-neon-low');

  // Meta+Shift+BracketRight switches Next Model: Neon (Low) -> Claude Opus 5.5 (preserves matching Low!)
  dispatchWindowEvent('keydown', makeKeyEvent({ key: '}', code: 'BracketRight', metaKey: true, shiftKey: true }));
  assert.equal(mockFiber.providerValue.selectedModel.modelId, 'claude-opus-5-5-low');

  // Alt+Digit1 jumps directly to Claude Opus 5.5 · Medium
  mockFiber.providerValue.setSelectedModel(mockFiber.options.flashOnly);
  api.renderModelQuotaForTest(true);
  dispatchWindowEvent('keydown', makeKeyEvent({ key: '¡', code: 'Digit1', altKey: true }));
  assert.equal(mockFiber.providerValue.selectedModel.modelId, 'claude-opus-5-5-medium');

  // 5. Dispose removes shortcuts host and keydown listener
  api.dispose();
  assert.equal(doc.getElementById('ag-model-shortcuts-host'), null);
  assert.equal((windowListeners.get('keydown') || new Set()).size, 0);
});

test('model and effort shortcuts persist across random-port restarts via host uiPreferences', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hakimi-shortcuts-persist-'));
  try {
    const bootFresh = (bootSettings) => bootQuotaRendererFixture({
      bootSettings,
      filename: 'meter-renderer-shortcuts-persist.js',
      contextMeterAPI: {
        getSettings: async () => getPluginSettings({ agDir: tmpDir }),
        saveSettings: async (p) => savePluginSettings(p, { agDir: tmpDir })
      }
    });

    const { api: api1 } = bootFresh(getPluginSettings({ agDir: tmpDir }));
    api1.setModelShortcutsForTest({
      actions: {
        effortUp: 'Alt+ArrowUp',
        effortDown: 'Alt+ArrowDown',
        effortCycle: '',
        modelNext: 'Meta+Shift+BracketRight',
        modelPrev: ''
      },
      presets: [
        { id: 'p1', modelKey: 'claude-opus-5-5', modelLabel: 'Claude Opus 5.5', effortKey: 'high', effortLabel: 'High', shortcut: 'Alt+Digit2' }
      ]
    });
    await new Promise(r => setTimeout(r, 20));
    api1.dispose();

    const disk = getPluginSettings({ agDir: tmpDir });
    assert.equal(disk.uiPreferences.modelShortcuts.actions.effortUp, 'Alt+ArrowUp');
    assert.equal(disk.uiPreferences.modelShortcuts.actions.effortDown, 'Alt+ArrowDown');
    assert.equal(disk.uiPreferences.modelShortcuts.presets[0].shortcut, 'Alt+Digit2');

    // Fresh origin with empty localStorage restores all shortcuts immediately
    const { api: api2, trigger: trigger2, dispatchWindowEvent: dispatch2 } = bootFresh(disk);
    const mock2 = attachMockModelSelectorFiber(trigger2);
    const restored = api2.getModelShortcutsForTest();
    assert.equal(restored.actions.effortUp, 'Alt+ArrowUp');
    assert.equal(restored.presets.length, 1);
    assert.equal(restored.presets[0].shortcut, 'Alt+Digit2');

    // Persisted shortcut works immediately on fresh origin
    dispatch2('keydown', { key: '™', code: 'Digit2', altKey: true, preventDefault() {}, stopPropagation() {} });
    assert.equal(mock2.providerValue.selectedModel.modelId, 'claude-opus-5-5-high');
    api2.dispose();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('quota forceRefresh triggers only after completed turns and enforces a 10-minute minimum interval', async () => {
  assert.equal(QUOTA_FORCE_REFRESH_MIN_INTERVAL_MS, 10 * 60 * 1000);
  const hostId = 'quota-turn-throttle-test';
  const quotaCalls = [];
  let remaining = 0.85;
  const requestFn = async (method, body) => {
    if (method === 'GetUserStatus') return { userStatus: { email: 'user@example.com' } };
    if (method === 'GetAvailableModels') return {};
    if (method === 'RetrieveUserQuotaSummary') {
      quotaCalls.push({ forceRefresh: body.forceRefresh });
      if (body.forceRefresh) remaining = Math.max(0, Number((remaining - 0.1).toFixed(2)));
      return {
        response: {
          groups: [
            { displayName: 'Gemini Models', buckets: [{ window: 'weekly', remainingFraction: remaining }] }
          ]
        }
      };
    }
    throw new Error(`Unexpected method: ${method}`);
  };

  const t0 = 1_700_000_000_000;

  // 1. Initial idle fetch (no turn completed): forceRefresh must be false
  const s0 = await fetchUserStatusFromHost({ requestFn, remoteHostId: hostId, now: t0 });
  assert.equal(quotaCalls.length, 1);
  assert.equal(quotaCalls[0].forceRefresh, false);
  assert.equal(s0.modelQuotaGroups[0].buckets[0].remainingFraction, 0.85);

  // 2. First completed turn at t0 + 10s (within 60s cache window): bypasses 60s cache and sends forceRefresh: true
  const t1 = t0 + 10_000;
  assert.equal(markConversationTurnCompleted(hostId, t1), true);
  const s1 = await fetchUserStatusFromHost({ requestFn, remoteHostId: hostId, now: t1 });
  assert.equal(quotaCalls.length, 2);
  assert.equal(quotaCalls[1].forceRefresh, true);
  assert.equal(s1.modelQuotaGroups[0].buckets[0].remainingFraction, 0.75);

  // 3. Another completed turn 5 minutes later (< 10 min): must NOT forceRefresh
  const t2 = t1 + 5 * 60 * 1000;
  assert.equal(markConversationTurnCompleted(hostId, t2), false);
  const s2 = await fetchUserStatusFromHost({ requestFn, remoteHostId: hostId, now: t2 });
  assert.equal(quotaCalls.length, 3);
  assert.equal(quotaCalls[2].forceRefresh, false);
  assert.equal(s2.modelQuotaGroups[0].buckets[0].remainingFraction, 0.75);

  // 4. Idle poll 15 minutes later (no completed turn): must stay forceRefresh: false
  const t3 = t1 + 15 * 60 * 1000;
  const s3 = await fetchUserStatusFromHost({ requestFn, remoteHostId: hostId, now: t3 });
  assert.equal(quotaCalls.length, 4);
  assert.equal(quotaCalls[3].forceRefresh, false);
  assert.equal(s3.modelQuotaGroups[0].buckets[0].remainingFraction, 0.75);

  // 5. Completed turn after >= 10 minutes: triggers forceRefresh: true immediately
  const t4 = t3 + 5_000;
  assert.equal(markConversationTurnCompleted(hostId, t4), true);
  const s4 = await fetchUserStatusFromHost({ requestFn, remoteHostId: hostId, now: t4 });
  assert.equal(quotaCalls.length, 5);
  assert.equal(quotaCalls[4].forceRefresh, true);
  assert.equal(s4.modelQuotaGroups[0].buckets[0].remainingFraction, 0.65);
});

test('Windows shortcut recording respects composition, the close shortcut and Ctrl Tab ownership',async()=>{
  const selections=[];
  const tabs=[{id:7,title:'First',current:true},{id:9,title:'Second',current:false}];
  const {api,doc,trigger,dispatchWindowEvent}=bootQuotaRendererFixture({
    platform:'Win32',contextMeterAPI:{
      onWindowsTabs:()=>()=>{},
      windowsTabs:async(action,id)=>{if (action==='select') selections.push(id);return tabs;},
      getTokenHistory:async()=>null,getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[]}})
    }
  });
  try {
    const model=attachMockModelSelectorFiber(trigger);
    api.applyTokenHistoryPayload({rawPlanStatus:{status:'identified',email:'shortcuts@example.invalid',
      modelQuotaGroups:[{displayName:'Gemini Models',buckets:[{window:'weekly',remainingFraction:.7}]}]},
      summary:{grandTotalTokens:0},dailyMap:{}});
    await new Promise(resolve=>setImmediate(resolve));
    const key=props=>{
      const event={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...props};
      dispatchWindowEvent('keydown',event);
      return event;
    };
    const ctrlTab={key:'Tab',code:'Tab',ctrlKey:true};
    assert.equal(key(ctrlTab).defaultPrevented,true);
    assert.deepEqual(selections,[9]);
    const card=doc.getElementById('ag-model-quota-host').shadowRoot;
    card.getElementById('model-quota-shortcuts-btn').click();
    const layer=doc.getElementById('ag-model-shortcuts-host').shadowRoot;
    const bind=name=>layer.querySelector('[data-ms-record-action="'+name+'"]').click();
    const note=layer.getElementById('ms-status-note');
    bind('effortDown');
    assert.match(note.textContent,/Ctrl.*Alt.*Win/);
    for (const extra of [{isComposing:true},{keyCode:229},{key:'Process'},
      {getModifierState:name=>name==='AltGraph'}]) {
      assert.equal(key({...ctrlTab,...extra}).defaultPrevented,false);
      assert.equal(api.getModelShortcutsForTest().actions.effortDown,'');
    }
    assert.equal(key({key:'F4',code:'F4',altKey:true}).defaultPrevented,true);
    assert.equal(api.getModelShortcutsForTest().actions.effortDown,'');
    assert.equal(note.getAttribute('data-tone'),'warn');
    assert.equal(key(ctrlTab).defaultPrevented,true);
    assert.equal(api.getModelShortcutsForTest().actions.effortDown,'Ctrl+Tab');
    key({key:'Escape',code:'Escape'});
    assert.equal(api.getModelQuotaStateForTest().shortcutsPopoverOpen,false);
    key(ctrlTab);
    assert.equal(model.providerValue.selectedModel.modelId,'gemini-4-neon-medium');
    assert.deepEqual(selections,[9]);
    key({...ctrlTab,shiftKey:true});
    assert.deepEqual(selections,[9,9]);
  } finally {api.dispose();}
});

test('Windows ignores legacy Alt+F4 actions and direct presets without rewriting the stored shortcuts',()=>{
  for (const entry of ['action','preset']) {
    const shortcuts={actions:{effortUp:entry==='action'?'opt+f4':''},
      presets:[{id:'old',modelKey:'gemini-4-neon',modelLabel:'Neon',shortcut:entry==='preset'?'Alt+F4':''}]};
    const original=JSON.stringify(shortcuts);
    const bootSettings={uiPreferences:{modelShortcuts:shortcuts}};
    const {api}=bootQuotaRendererFixture({platform:'Win32',bootSettings});
    try {
      assert.equal(api.getModelShortcutsForTest().actions.effortUp,'');
      assert.equal(api.getModelShortcutsForTest().presets[0].shortcut,'');
      assert.equal(api.getModelQuotaStateForTest().shortcutsCount,0);
      assert.equal(JSON.stringify(bootSettings.uiPreferences.modelShortcuts),original);
    } finally {api.dispose();}
    const mac=bootQuotaRendererFixture({platform:'MacIntel',bootSettings});
    try {assert.equal(mac.api.getModelQuotaStateForTest().shortcutsCount,1);}
    finally {mac.api.dispose();}
  }
});

test('Windows discards a stale cycle form, reset confirmation and delayed operations on login or SSH changes',async()=>{
  const activity=[];
  let finish;
  const send=name=>payload=>{
    activity.push([name,payload.accountEmail]);
    return new Promise(resolve=>{finish=resolve;});
  };
  const {api,doc,sandbox}=bootQuotaRendererFixture({platform:'Win32',
    bootSettings:{uiPreferences:{quotaLocalShareEnabled:true}},
    contextMeterAPI:{saveQuotaCycleConfig:send('save'),calibrateQuotaCycle:send('calibrate'),resetQuotaCycle:send('reset')}});
  const a='first@example.invalid',b='second@example.invalid';
  const data=(accountEmail,pct)=>({supported:true,ready:true,accountEmail,weights:{input:1,output:4,cacheRead:.1},
    groups:[{groupKey:'gemini-models',displayName:'Gemini Models',localPct:pct,accountUsedPct:40,warnThresholdPct:50}]});
  const sync=(email,pct)=>api.setTokenHistoryForTest({planStatus:{status:'identified',email},
    rawPlanStatus:{email,modelQuotaGroups:[]},quotaCycleSummary:data(email,pct)});
  const snapshot=()=>api.getQuotaCycleSnapshotForTest();
  const top=id=>doc.getElementById('ag-context-meter').shadowRoot.getElementById(id);
  try {
    sync(a,10);
    assert.equal(snapshot().visible,true);
    top('btn-qc-config').click();
    top('qc-cfg-groups').querySelector('[data-qc-field="actualPct"]').value='22';
    top('btn-qc-reset-all').click();
    const saving=api.saveQuotaCycleConfigForTest();
    assert.deepEqual(activity,[['save',a]]);
    sync(b,17);
    assert.equal(snapshot().configOpen,false);
    assert.equal(top('qc-cfg-groups').children.length,0);
    top('btn-qc-reset-all').click();
    assert.deepEqual(activity,[['save',a]]);
    finish({ok:true,summary:data(a,29)});
    assert.equal((await saving).ok,false);
    assert.equal(snapshot().summary.accountEmail,b);
    assert.equal(snapshot().summary.groups[0].localPct,17);
    const resetting=api.resetQuotaCycleForTest();
    sync(a,6);
    sync(b,21);
    finish({ok:true,summary:data(b,0)});
    assert.equal((await resetting).ok,false);
    assert.equal(snapshot().summary.groups[0].localPct,21);
    const calibrating=api.calibrateQuotaCycleForTest('gemini-models',{actualPct:30});
    sandbox.__AGContextMeterRemote={kind:'ssh',hostId:'other-host'};
    finish({ok:true,summary:data(b,30)});
    assert.equal((await calibrating).ok,false);
    assert.equal(snapshot().summary.groups[0].localPct,21);
    sync(b,15);
    api.setTokenHistoryForTest({planStatus:{isArchiveFallback:true,email:b},quotaCycleSummary:data(b,50)});
    assert.equal(snapshot().visible,false);
    assert.equal((await api.resetQuotaCycleForTest()).ok,false);
    assert.deepEqual(activity,[['save',a],['reset',b],['calibrate',b]]);
  } finally {api.dispose();}
});

test('Windows retains historical totals without restoring an old account from language or source changes',async()=>{
  for (const next of [{status:'identified',email:'second@example.invalid',tierName:'Next'},
    {status:'unidentified',isArchiveFallback:true,tierName:'Offline'},null]) {
    const {doc,api}=bootQuotaRendererFixture({platform:'Win32',
      bootSettings:{uiPreferences:{quotaLocalShareEnabled:true}}});
    try {
      const top=id=>doc.getElementById('ag-context-meter').shadowRoot.getElementById(id);
      const email='before@example.invalid';
      const plan={email,status:'identified',tierName:'Before',promptCredits:{available:518,monthly:700},
        flowCredits:{available:241,monthly:400}};
      api.applyTokenHistoryPayload({summary:{grandTotalTokens:3000},
        dailyMap:{'2026-11-24':{total:3000,input:2600,output:200,cache:200,steps:1}},
        planStatus:plan,rawPlanStatus:{...plan,modelQuotaGroups:[{displayName:'Gemini Models',
          buckets:[{window:'weekly',remainingFraction:.62}]}]},
        cascadeModelConfigs:[{modelId:'a',maxTokens:30000,label:'Before'}],
        quotaCycleSummary:{ready:true,supported:true,accountEmail:email,groups:[
          {groupKey:'gemini-models',displayName:'Gemini Models',localPct:19,accountUsedPct:38}]}});
      assert.equal(api.getQuotaCycleSnapshotForTest().visible,true);
      assert.equal(api.getModelQuotaStateForTest().configsCount,1);
      assert.match(top('p-det-credits').textContent,/518/);
      assert.match(top('p-det-flow-credits').textContent,/241/);
      assert.equal(top('p-det-account').textContent,email);
      api.applyTokenHistoryPayload({planStatus:next});
      for (const lang of ['en','zh-TW','zh-CN']) {
        await api.setPanelLanguage(lang,{persist:false});
        api.switchTokenSourceForTest('desktop');
        api.switchTokenSourceForTest('all');
        assert.equal(top('t-total-val').textContent,'3.0K');
        assert.notEqual(top('p-det-account').textContent,email);
        if (next?.email) assert.equal(top('p-det-account').textContent,next.email);
        assert.equal(top('p-det-name').textContent,next?.isArchiveFallback ? '—' : next?.tierName || '—');
        assert.equal(top('p-det-credits').textContent,'—');
        assert.equal(top('p-det-flow-credits').textContent,'—');
        assert.equal(api.getModelQuotaStateForTest().groupsCount,0);
        assert.equal(api.getModelQuotaStateForTest().configsCount,0);
        assert.equal(api.getQuotaCycleSnapshotForTest().visible,false);
        assert.equal(api.buildQuotaCycleReportForTest(),'');
      }
    } finally {api.dispose();}
  }
});

test('Windows partial cycle data never chooses an owner, replaces another form or revives a previous login',()=>{
  const {api,doc,sandbox}=bootQuotaRendererFixture({platform:'Win32',
    bootSettings:{uiPreferences:{quotaLocalShareEnabled:true}}});
  const a='one@example.invalid',b='two@example.invalid';
  const send=(accountEmail,localPct,full=false)=>api.applyTokenHistoryPayload({
    ...(full?{planStatus:{status:'identified',email:accountEmail}}:{}),
    quotaCycleSummary:{supported:true,ready:true,accountEmail,groups:[
      {groupKey:'gemini-models',displayName:'Gemini Models',localPct,accountUsedPct:51}]}});
  const current=()=>api.getQuotaCycleSnapshotForTest();
  const top=id=>doc.getElementById('ag-context-meter').shadowRoot.getElementById(id);
  try {
    send(a,10);
    assert.equal(current().visible,false);
    send(a,11,true);
    send(a,12);
    assert.equal(current().summary.groups[0].localPct,12);
    send(b,17,true);
    top('btn-qc-config').click();
    const field=top('qc-cfg-groups').querySelector('[data-qc-field="actualPct"]');
    field.value='24';
    send(a,98);
    assert.equal(current().summary.accountEmail,b);
    assert.equal(current().summary.groups[0].localPct,17);
    assert.equal(current().configOpen,true);
    assert.equal(top('qc-cfg-groups').querySelector('[data-qc-field="actualPct"]').value,'24');
    for(const planStatus of [null,{email:b,isArchiveFallback:true}]) {
      api.applyTokenHistoryPayload({planStatus});
      send(b,99);
      assert.equal(current().visible,false);
      assert.equal(api.buildQuotaCycleReportForTest(),'');
      send(b,19,true);
      assert.equal(current().visible,true);
    }
    // The SSH switch now has its own explicit opt-in.
    sandbox.localStorage.setItem('ag_ssh_quota_share_enabled_v1','true');
    sandbox.__AGContextMeterRemote={kind:'ssh',hostId:'new-window'};
    send(b,92);
    assert.equal(current().visible,false);
    api.tickForTest();
    send(b,93);
    assert.equal(current().visible,false);
    send(b,27,true);
    assert.equal(current().summary.groups[0].localPct,27);
    assert.equal(current().visible,true);
  } finally {api.dispose();}
});

test('Windows host changes start new history immediately and ignore both superseded responses',async()=>{
  const requests=[];
  const {api,doc,sandbox}=bootQuotaRendererFixture({platform:'Win32',
    contextMeterAPI:{
      getTokenHistory:force=>new Promise(finish=>requests.push({force,finish})),
      getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[]}})
    }});
  const top=id=>doc.getElementById('ag-context-meter').shadowRoot.getElementById(id);
  const reply=(n,email)=>requests[n].finish({ok:true,data:{planStatus:{status:'identified',email},
    summary:{grandTotalTokens:1000*(n+1)},dailyMap:{'2026-11-13':{input:1000*(n+1),total:1000*(n+1)}}}});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  try {
    assert.equal(requests.length,1);
    sandbox.__AGContextMeterHistory={planStatus:{email:'old-window@example.invalid'}};
    for(const hostId of ['ssh-a','ssh-b']) {
      sandbox.__AGContextMeterRemote={kind:'ssh',hostId};
      api.tickForTest();
      assert.notEqual(top('p-det-account').textContent,'old-window@example.invalid');
    }
    assert.equal(requests.length,3);
    reply(0,'local@example.invalid');
    await flush();
    assert.notEqual(top('p-det-account').textContent,'local@example.invalid');
    reply(2,'current@example.invalid');
    await flush();
    assert.equal(top('p-det-account').textContent,'current@example.invalid');
    reply(1,'late@example.invalid');
    await flush();
    assert.equal(requests.length,3);
    assert.equal(top('p-det-account').textContent,'current@example.invalid');
    assert.equal(top('t-total-val').textContent,'3.0K');
    assert.equal(sandbox.__AGContextMeterHistory.planStatus.email,'old-window@example.invalid');
    delete sandbox.__AGContextMeterRemote;
    api.tickForTest();
    assert.equal(requests.length,4);
    api.switchTokenSourceForTest('desktop');
    api.switchTokenSourceForTest('all');
    assert.notEqual(top('p-det-account').textContent,'current@example.invalid');
    assert.equal(top('t-total-val').textContent,'3.0K');
    reply(3,'returned@example.invalid');
    await flush();
    assert.equal(top('p-det-account').textContent,'returned@example.invalid');
  } finally {api.dispose();}
});

test('Windows login transitions retire in-flight history and clear session samples before the next tick',async()=>{
  const requests=[];
  const {api,doc}=bootQuotaRendererFixture({platform:'Win32',
    contextMeterAPI:{
      getTokenHistory:force=>new Promise(finish=>requests.push({force,finish})),
      getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[{chatModel:{
        model:'Gemini 4 Neon',timeToFirstToken:'1s',streamingDuration:'3s',
        usage:{responseId:'windows-history-turn',inputTokens:100,cacheReadTokens:300,outputTokens:80},
        chatStartMetadata:{contextWindowMetadata:{maxContextTokens:960}}}}]}}),
      recordCalls:async()=>({ok:true,changed:false})
    }});
  const top=id=>doc.getElementById('ag-context-meter').shadowRoot.getElementById(id);
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const plan=email=>({planStatus:{status:'identified',email}});
  try {
    await flush();
    assert.equal(api.snapshot().latest.speed.tps,20);
    assert.equal(api.snapshot().sessionCalls.length,1);
    assert.equal(top('cache-val').textContent,'75.0%');
    api.applyTokenHistoryPayload(plan('new@example.invalid'));
    assert.equal(api.snapshot().latest,null);
    assert.equal(api.snapshot().sessionCalls.length,0);
    assert.equal(top('cache-val').textContent,'—');
    assert.equal(top('speed-amount').textContent.includes('20'),false);
    assert.equal(requests.length,1);
    requests[0].finish({ok:true,data:plan('old@example.invalid')});
    await flush();
    assert.equal(top('p-det-account').textContent,'new@example.invalid');
    assert.equal(requests.length,2);
    assert.equal(requests[1].force,true);
    requests[1].finish({ok:true,data:plan('new@example.invalid')});
    await flush();
    api.tickForTest();
    await flush();
    assert.equal(api.snapshot().latest.speed.tps,20);
    assert.equal(top('cache-val').textContent,'75.0%');
  } finally {api.dispose();}
});

test('Windows account refresh cannot consume a route change before tick closes the old panel',async()=>{
  for(const path of ['/','/c/12345678-1111-2222-3333-abcdefabcdef']) {
    const {api,doc,sandbox}=bootQuotaRendererFixture({platform:'Win32',
      contextMeterAPI:{getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[]}})}});
    try {
      await new Promise(resolve=>setImmediate(resolve));
      const panel=doc.getElementById('ag-context-meter').shadowRoot.getElementById('panel');
      const previous=api.snapshot().route;
      api.showPanelForTest('context');
      assert.equal(panel.hidden,false);
      sandbox.location.pathname=path;
      api.applyTokenHistoryPayload({planStatus:{status:'identified',email:'transition@example.invalid'}});
      assert.equal(api.snapshot().route,previous);
      api.tickForTest();
      assert.equal(api.snapshot().route,path==='/'?null:path.slice(3));
      assert.equal(panel.hidden,true);
    } finally {api.dispose();}
  }
});

test('Windows retries unavailable SSH history only while visible and caps each initial read at three attempts',async()=>{
  for (const recover of [true,false]) {
    let now=Date.parse('2026-11-14T12:00:00.000Z');
    class Clock extends Date { static now(){return now;} }
    const requests=[];
    const {api,doc,sandbox}=bootQuotaRendererFixture({clock:Clock,platform:'Win32',
      remote:{kind:'ssh',hostId:'isolated'},
      contextMeterAPI:{
        getTokenHistory:async force=>{
          requests.push(force);
          if (requests.length===1) return {ok:false,code:'REMOTE_SESSION_NOT_READY'};
          if (requests.length===2) throw Error('temporary');
          if (!recover) return {ok:false,code:'REMOTE_HISTORY_UNAVAILABLE'};
          return {ok:true,data:{rawPlanStatus:{status:'identified',email:'current@example.invalid',
            modelQuotaGroups:[{displayName:'Gemini Models',buckets:[{window:'weekly',remainingFraction:.62}]}]}}};
        },
        getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[]}})
      }});
    const tick=async ms=>{now+=ms;api.tickForTest();await new Promise(resolve=>setImmediate(resolve));};
    const quota=()=>api.getModelQuotaStateForTest();
    try {
      await tick(0);
      assert.equal(quota().quotaSynced,false);
      assert.equal(quota().progressValue,null);
      const visibility=hidden=>{
        doc.hidden=hidden;
        doc._dispatch('visibilitychange',{});
      };
      await tick(2499);
      visibility(true);
      await tick(3000);
      assert.deepEqual(requests,[false]);
      visibility(false);
      await tick(1);
      assert.equal(quota().quotaSynced,false);
      visibility(true);
      visibility(false);
      sandbox.location.pathname='/';
      await tick(4999);
      assert.deepEqual(requests,[false,false]);
      await tick(1);
      assert.deepEqual(requests,[false,false,false]);
      assert.equal(quota().quotaSynced,recover);
      assert.equal(quota().progressValue,recover?38:null);
      visibility(true);
      visibility(false);
      sandbox.location.pathname='/c/77777777-3333-4444-5555-666666666666';
      await tick(30000);
      assert.equal(requests.length,3);
      if (!recover) {
        delete sandbox.__AGContextMeterRemote;
        await tick(1);
        assert.equal(requests.length,4);
        await tick(10000);
        assert.equal(requests.length,4);
      }
    } finally {api.dispose();}
  }
});

test('Windows rejects a late history error from account A and reads account B again without waiting for idle',async()=>{
  const pending=[];
  const {api,doc}=bootQuotaRendererFixture({platform:'Win32',contextMeterAPI:{
    getTokenHistory:force=>new Promise((resolve,reject)=>pending.push({force,resolve,reject})),
    getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[]}})
  }});
  const plan=email=>({planStatus:{status:'identified',email}});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const account=()=>doc.getElementById('ag-context-meter').shadowRoot.getElementById('p-det-account').textContent;
  try {
    pending[0].resolve({ok:true,data:plan('first@example.invalid')});
    await flush();
    assert.equal(account(),'first@example.invalid');
    api.setLastHistorySyncForTest(Date.now()-130000);
    api.tickForTest();
    assert.equal(pending.length,2);
    api.applyTokenHistoryPayload(plan('second@example.invalid'));
    pending[1].reject(Error('obsolete'));
    await flush();
    assert.equal(account(),'second@example.invalid');
    assert.equal(pending.length,3);
    assert.equal(pending[2].force,true);
    pending[2].resolve({ok:true,data:plan('second@example.invalid')});
    await flush();
    assert.equal(api.getModelQuotaStateForTest().quotaSynced,true);
    assert.equal(account(),'second@example.invalid');
  } finally {api.dispose();}
});

test('Windows visibly labels last-known SSH quota until a successful same-host retry replaces it',async()=>{
  let now=Date.parse('2026-11-14T12:00:00.000Z'),reads=0;
  class Clock extends Date { static now(){return now;} }
  const {api,doc}=bootQuotaRendererFixture({clock:Clock,platform:'Win32',remote:{kind:'ssh',hostId:'same-host'},
    contextMeterAPI:{
      getSessionMetadata:async()=>({ok:true,data:{generatorMetadata:[]}}),
      getTokenHistory:async()=>{
        if (++reads===2) return {ok:false,code:'REMOTE_HISTORY_UNAVAILABLE'};
        const buckets=[{window:'weekly',remainingFraction:reads===1 ? .62 : .47},
          {window:'5h',remainingFraction:reads===1 ? .73 : .55}];
        return {ok:true,data:{dailyMap:{'2026-11-13':{total:3000,input:3000}},
          rawPlanStatus:{status:'identified',email:'same@example.invalid',
            modelQuotaGroups:[{displayName:'Gemini Models',buckets}]}}};
      }
    }});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const state=()=>api.getModelQuotaStateForTest();
  try {
    await flush();
    const host=doc.getElementById('ag-model-quota-host');
    assert.ok(host,'the first successful quota response must mount the card');
    const card=id=>host.shadowRoot.getElementById('model-quota-'+id);
    assert.equal(state().quotaSynced,true);
    assert.equal(state().progressValue,38);
    assert.equal(card('sync').hidden,true);
    now+=120000;
    api.tickForTest();
    await flush();
    assert.equal(reads,2);
    assert.equal(state().quotaSynced,false);
    assert.equal(state().progressValue,38);
    assert.equal(state().progress5hValue,27);
    assert.equal(card('sync').hidden,false);
    assert.match(card('sync').textContent,/未同步/);
    assert.equal(host.getAttribute('data-unsynced'),'true');
    for (const id of ['progress','5h-progress']) assert.match(card(id).getAttribute('aria-describedby'),/model-quota-sync/);
    assert.equal(doc.getElementById('ag-context-meter').shadowRoot.getElementById('t-total-val').textContent,'3.0K');
    await api.setPanelLanguage('en',{persist:false});
    assert.match(card('sync').textContent,/Last known quota/);
    card('minimize').click();
    assert.match(card('dot').getAttribute('aria-label'),/Last known quota/);
    now+=2500;
    api.tickForTest();
    await flush();
    assert.equal(reads,3);
    assert.equal(state().quotaSynced,true);
    assert.equal(state().progressValue,53);
    assert.equal(state().progress5hValue,45);
    assert.equal(host.hasAttribute('data-unsynced'),false);
    assert.equal(card('sync').hidden,true);
    assert.equal(card('dot').getAttribute('aria-label'),'Expand model quota');
    assert.equal(card('progress').getAttribute('aria-describedby'),'model-quota-amount');
  } finally {api.dispose();}
});

test('Windows account controls refresh only the current plan and clear it across alias, login, and SSH changes',async()=>{
  const read=[],pending=[];
  const {api,sandbox,doc}=bootQuotaRendererFixture({platform:'Win32',contextMeterAPI:{
    getAccountsStatus(opts) {
      read.push(opts);
      if (!opts.readLiveStatus) return Promise.resolve({ok:true,supported:false,statusOnly:true,identity:'idle'});
      return new Promise(resolve=>pending.push(resolve));
    }
  }});
  const result=(email,host=null)=>({ok:true,supported:false,statusOnly:true,identity:'current',
    remoteHostId:host,scope:host?'ssh':'local',activeEmail:email,activeTierName:'Pro',
    profiles:[{id:'never-displayed',email:'archive@example.invalid'}]});
  const ui=()=>api.getAccountsUiSnapshotForTest();
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const refresh=()=>api.refreshAccountsStatusForTest({refreshLiveIdentity:true});
  try {
    await flush();
    assert.equal(ui().state.statusOnly,true);
    assert.equal(ui().available,false);
    assert.equal(ui().loginPillVisible,false);
    assert.equal(ui().settingsSaveBtnHidden,true);
    assert.equal(ui().settingsAddBtnHidden,true);
    assert.equal(ui().settingsAutoAgyHidden,true);
    assert.equal(read.some(o=>o.readLiveStatus),false);
    api.applyTokenHistoryPayload({planStatus:{status:'identified',email:'first@example.invalid'}});
    api.openAccountsPopoverForTest();
    assert.equal(ui().popoverOpen,true);
    assert.equal(ui().saveBtnHidden,true);
    assert.equal(ui().addBtnHidden,true);
    const acc=doc.getElementById('ag-accounts-host');
    assert.equal(acc.getAttribute('data-windows-status'),'true');
    for (const name of ['saved-section','saved-heading','saved-count','current-pill','list','host-pill']) {
      assert.equal(acc.shadowRoot.getElementById('acc-'+name).hidden,true,name);
    }
    pending.shift()(result('first@example.invalid'));
    await flush();
    assert.equal(ui().currentEmailText,'first@example.invalid');
    assert.equal(ui().state.activeTierName,'Pro');
    assert.equal(ui().rowCount,0);
    const shadow=doc.getElementById('ag-context-meter').shadowRoot;
    assert.match(shadow.getElementById('accounts-settings-summary').textContent,/first@example\.invalid.*Pro/);
    api.applyTokenHistoryPayload({planStatus:{status:'identified',email:' FIRST@example.invalid '}});
    assert.equal(ui().currentEmailText,'first@example.invalid');
    const laterThanRead=refresh();
    api.applyTokenHistoryPayload({planStatus:{status:'identified',email:'first@example.invalid'}});
    pending.shift()(result('other@example.invalid'));
    await laterThanRead;
    assert.doesNotMatch(ui().currentEmailText,/@/);
    const matching=refresh();
    api.applyTokenHistoryPayload({planStatus:{status:'identified',email:'first@example.invalid'}});
    pending.shift()(result('first@example.invalid'));
    await matching;
    assert.equal(ui().currentEmailText,'first@example.invalid');
    const other=refresh();
    pending.shift()(result('other@example.invalid'));
    await other;
    assert.equal(ui().currentEmailText,'other@example.invalid');
    api.applyTokenHistoryPayload({planStatus:{status:'identified',email:'first@example.invalid'}});
    assert.doesNotMatch(ui().currentEmailText,/@/);
    assert.doesNotMatch(shadow.getElementById('accounts-settings-summary').textContent,/@/);
    const old=refresh();
    api.applyTokenHistoryPayload({planStatus:{status:'identified',email:'archive@example.invalid',isArchiveFallback:true}});
    pending.shift()(result('first@example.invalid'));
    await old;
    assert.doesNotMatch(ui().currentEmailText,/@/);
    assert.equal(ui().state.activeTierName,undefined);
    const delayedArchive=refresh();
    api.applyTokenHistoryPayload({planStatus:{email:'archive@example.invalid',isArchiveFallback:true}});
    pending.shift()(result('other@example.invalid'));
    await delayedArchive;
    assert.doesNotMatch(ui().currentEmailText,/@/);
    const between=refresh();
    pending.shift()(result('other@example.invalid'));
    await between;
    assert.equal(ui().currentEmailText,'other@example.invalid');
    api.applyTokenHistoryPayload({planStatus:{status:'identified',email:'archive@example.invalid',isArchiveFallback:true}});
    assert.doesNotMatch(ui().currentEmailText,/@/);
    assert.doesNotMatch(shadow.getElementById('accounts-settings-summary').textContent,/@/);
    const stale=refresh();
    sandbox.__AGContextMeterRemote={kind:'ssh',hostId:'beta',label:'Beta'};
    api.tickForTest();
    pending.shift()(result('first@example.invalid'));
    await stale;
    assert.doesNotMatch(ui().currentEmailText,/@/);
    const wrong=refresh();
    pending.shift()(result('other@example.invalid','alpha'));
    await wrong;
    assert.equal(ui().state.identity,'unknown');
    const current=refresh();
    pending.shift()(result('remote@example.invalid','beta'));
    await current;
    assert.equal(ui().currentEmailText,'remote@example.invalid');
    assert.equal(ui().hostPillText,'Beta');
    await api.setPanelLanguage('en',{persist:false});
    assert.equal(ui().titleText,'Account status');
    assert.equal(read.every(o=>Object.keys(o).join() === 'readLiveStatus'),true);
  } finally {api.dispose();}
});

test('Windows quota fallback needs two matching identities and expires after a failed account read',async()=>{
  if (process.platform!=='win32') return;
  const remoteHostId='windows-expire-quota';
  const email='owner@example.invalid';
  const read=(account,quota,force=true)=>fetchUserStatusFromHost({remoteHostId,force,requestFn:async method=>{
    if (method==='GetUserStatus') {
      if (account===null) throw Error('offline');
      return {userStatus:{email:account}};
    }
    if (method==='RetrieveUserQuotaSummary') {
      if (!quota) throw Error('no quota');
      return {response:{groups:[{displayName:'Gemini Models',buckets:[{window:'weekly',remainingFraction:.55}]}]}};
    }
    return {};
  }});
  assert.equal((await read(email,true)).modelQuotaGroups.length,1);
  assert.equal((await read(' OWNER@example.invalid ',false)).modelQuotaGroups.length,1);
  assert.equal((await read('',false)).modelQuotaGroups,undefined);
  assert.equal((await read(email,true)).modelQuotaGroups.length,1);
  assert.equal(await read(null,false),null);
  assert.equal((await read('other@example.invalid',false,false)).modelQuotaGroups,undefined);
  assert.equal((await read(email,true)).modelQuotaGroups.length,1);
  assert.equal((await read('other@example.invalid',false)).modelQuotaGroups,undefined);
});

test('Windows sign-out drops unowned, archived and mismatched quota without erasing historical totals',()=>{
  const {api,doc}=bootQuotaRendererFixture({platform:'Win32'});
  const top=id=>doc.getElementById('ag-context-meter').shadowRoot.getElementById(id);
  const email='previous@example.invalid';
  const plan={email,status:'identified',tierName:'Old',promptCredits:{available:762,monthly:800}};
  const group={displayName:'Gemini Models',buckets:[{window:'weekly',remainingFraction:.84}]};
  const raw={...plan,modelQuotaGroups:[group]};
  const config=[{modelId:'a',maxTokens:30000,label:'Before'}];
  try {
    for (const payload of [
      {planStatus:null,rawPlanStatus:raw},
      {planStatus:{...plan,email:''},rawPlanStatus:{...raw,email:''}},
      {planStatus:{...plan,isArchiveFallback:true},rawPlanStatus:raw},
      {planStatus:{...plan,isUnavailable:true},rawPlanStatus:raw},
      {planStatus:{...plan,email:'other@example.invalid'},rawPlanStatus:raw},
      {planStatus:plan,rawPlanStatus:{...raw,email:null}},
    ]) {
      api.applyTokenHistoryPayload({planStatus:plan,rawPlanStatus:raw,cascadeModelConfigs:config,
        dailyMap:{'2026-11-24':{total:3000,input:2600,cache:200,output:200,steps:1}},summary:{grandTotalTokens:3000}});
      assert.equal(api.getModelQuotaStateForTest().groupsCount,1);
      assert.equal(top('p-det-account').textContent,email);
      api.applyTokenHistoryPayload({...payload,cascadeModelConfigs:config});
      assert.equal(api.getModelQuotaStateForTest().groupsCount,0);
      assert.equal(api.getModelQuotaStateForTest().configsCount,0);
      assert.equal(top('p-det-credits').textContent,'—');
      assert.doesNotMatch(top('plan-summary-text').textContent,/刚刚更新|Old/);
      assert.notEqual(top('p-det-account').textContent,email);
      assert.equal(top('t-total-val').textContent,'3.0K');
    }
  } finally {api.dispose();}
});

test('Windows tab strip follows the meter theme and language and rejects late tab lists',async()=>{
  const tabs=[{id:11,title:'First',current:true,canCreate:true},{id:12,title:'Second',current:false}];
  let incoming,resolveList,removed=false;
  const selected=[];
  const {api,doc}=bootQuotaRendererFixture({platform:'Win32',contextMeterAPI:{
    windowsTabs(action,id) {
      if (action==='list') return new Promise(resolve=>{resolveList=resolve;});
      selected.push([action,id]);
      return Promise.resolve(tabs);
    },
    onWindowsTabs(fn){incoming=fn;return ()=>{removed=true;};}
  }});
  try {
    incoming(tabs);
    resolveList([]);
    await new Promise(resolve=>setImmediate(resolve));
    const bar=doc.getElementById('hakimi-windows-tabs');
    const nav=bar.shadowRoot.lastElementChild;
    assert.equal(bar.hidden,false);
    assert.equal(nav.children.length,4);
    assert.equal(nav.children[0].tabIndex,0);
    assert.equal(nav.children[2].tabIndex,-1);
    assert.equal(nav.children[1].getAttribute('aria-label'),'关闭窗口');
    api.setTheme('light');
    assert.equal(bar.getAttribute('data-theme'),'light');
    api.setTheme('dark');
    assert.equal(bar.getAttribute('data-theme'),'dark');
    await api.setPanelLanguage('en',{persist:false});
    assert.equal(nav.children[1].getAttribute('aria-label'),'Close window');
    assert.equal(nav.children[3].getAttribute('aria-label'),'New local window');
    const move=props=>nav.children[0].onkeydown({key:'ArrowRight',preventDefault(){},stopPropagation(){},...props});
    move({isComposing:true});
    move({altKey:true});
    assert.deepEqual(selected,[]);
    move({});
    assert.deepEqual(selected,[['navigate',12]]);
    await new Promise(resolve=>setImmediate(resolve));
    incoming([]);
    assert.equal(bar.hidden,true);
  } finally {api.dispose();}
  assert.equal(removed,true);
  assert.equal(doc.getElementById('hakimi-windows-tabs'),null);
});

test('A live Windows identity change withdraws the previous balance before a delayed history refresh',async()=>{
  const old='before@example.invalid',active='now@example.invalid';
  const pending=[];
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  let email=active;
  const {api,doc}=bootQuotaRendererFixture({platform:'Win32',contextMeterAPI:{
    getAccountsStatus:async({readLiveStatus})=>({ok:true,statusOnly:true,supported:false,remoteHostId:null,
      scope:'local',identity:readLiveStatus?(email?'current':'unknown'):'idle',activeEmail:readLiveStatus?email:''}),
    getTokenHistory:async force=>force ? new Promise(resolve=>pending.push(resolve)) : null,
  }});
  const data=owner=>({planStatus:{email:owner,status:'identified'},rawPlanStatus:{email:owner,status:'identified',
    modelQuotaGroups:[{displayName:'Gemini Models',buckets:[{window:'weekly',remainingFraction:.62}]}]},
    dailyMap:{'2026-11-24':{total:3000,input:2500,cache:200,output:300,steps:1}},summary:{grandTotalTokens:3000}});
  const top=id=>doc.getElementById('ag-context-meter').shadowRoot.getElementById(id).textContent;
  const groups=()=>api.getModelQuotaStateForTest().groupsCount;
  const refresh=()=>api.refreshAccountsStatusForTest({refreshLiveIdentity:true});
  try {
    await flush();
    api.applyTokenHistoryPayload(data(old));
    assert.equal(groups(),1);
    await refresh();
    assert.equal(top('p-det-account'),active);
    assert.equal(groups(),0);
    assert.equal(pending.length,1);
    pending.shift()({ok:true,data:data(old)});
    await flush();
    assert.equal(groups(),0);
    assert.notEqual(top('p-det-account'),old);
    assert.equal(top('t-total-val'),'3.0K');
    api.applyTokenHistoryPayload(data(active));
    assert.equal(groups(),1);
    email='';
    await refresh();
    assert.notEqual(top('p-det-account'),active);
    assert.equal(groups(),0);
    pending.shift()({ok:true,data:data(active)});
    await flush();
    assert.equal(groups(),0);
    assert.equal(top('t-total-val'),'3.0K');
  } finally {api.dispose();}
});

test('Windows restores theme and independent swatches on a fresh origin without undoing a newer edit',async()=>{
  const writes=[];
  let pending;
  const old={ok:true,uiPreferences:{themeMode:'dark',heatPreset:'blue',color_ringUsed:'#755533'}};
  const {api}=bootQuotaRendererFixture({platform:'Win32',bootSettings:structuredClone(old),contextMeterAPI:{
    getSettings:()=>new Promise(resolve=>{pending=resolve;}),
    saveSettings:async({uiPreferences})=>{writes.push({...uiPreferences});return {ok:true};}
  }});
  try {
    assert.equal(api.theme(),'dark');
    assert.equal(api.getHeatPreset(),'blue');
    assert.equal(api.getCustomColors().ringUsed,'#755533');
    assert.equal(writes.length,0);
    api.setTheme('light');
    api.setCustomColor('panelBg','#abc');
    pending({ok:true,uiPreferences:{themeMode:'auto',heatPreset:'green',color_ringUsed:'#aaaaaa',
      color_panelBg:'#000000',color_speedText:'url(file:///x)'}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(api.theme(),'light');
    assert.equal(api.getHeatPreset(),'green');
    assert.equal(api.getCustomColors().panelBg,'#aabbcc');
    assert.equal(api.getCustomColors().ringUsed,'#aaaaaa');
    assert.equal(api.getCustomColors().speedText,'');
    assert.deepEqual(writes,[{themeMode:'light'},{color_panelBg:'#aabbcc'}]);
    api.setCustomColor('heatLow','#345');
    assert.deepEqual(writes.at(-1),{color_heatLow:'#334455',color_heatLvl0:''});
    api.setHeatPreset('red');
    assert.equal(writes.at(-1).heatPreset,'red');
    assert.equal(writes.at(-1).color_heatLow,'');
    assert.equal(writes.at(-1).color_panelBg,undefined);
    const bootSettings={ok:true,uiPreferences:Object.assign({},...writes)};
    const fresh=bootQuotaRendererFixture({platform:'Win32',bootSettings});
    try {
      assert.equal(fresh.sandbox.localStorage.getItem('ag_theme_mode'),null);
      assert.equal(fresh.api.theme(),'light');
      assert.equal(fresh.api.getHeatPreset(),'red');
      assert.equal(fresh.api.getCustomColors().panelBg,'#aabbcc');
      assert.equal(fresh.api.getCustomColors().heatLow,'');
    } finally {fresh.api.dispose();}
    api.resetCustomColors();
    assert.equal(writes.at(-1).color_panelBg,'');
    assert.equal(writes.at(-1).heatPreset,'purple');
    assert.equal(writes.at(-1).themeMode,undefined);
    const mac=bootQuotaRendererFixture({platform:'MacIntel',bootSettings,contextMeterAPI:{
      saveSettings:async p=>{writes.push(p);}
    }});
    try {
      const count=writes.length;
      assert.equal(mac.api.getHeatPreset(),'purple');
      mac.api.setTheme('dark');
      mac.api.setCustomColor('panelBg','#123');
      assert.equal(writes.length,count);
    } finally {mac.api.dispose();}
  } finally {api.dispose();}
});


test('Windows warns on a rejected appearance save and protects the unsaved swatch during refresh', async()=>{
  const {doc,api}=bootQuotaRendererFixture({platform:'Win32',contextMeterAPI:{
    getSettings:async()=>({ok:true,uiPreferences:{themeMode:'dark',color_ringUsed:'#123456'}}),
    saveSettings:async({uiPreferences})=>{
      if (uiPreferences.themeMode) throw Error('unavailable');
      return {ok:false};
    }
  }});
  try {
    await new Promise(resolve=>setImmediate(resolve));
    api.setTheme('light');
    api.setCustomColor('ringUsed','#ff2211');
    await new Promise(resolve=>setImmediate(resolve));
    const toast=doc.getElementById('ag-model-shortcuts-host').shadowRoot.getElementById('model-switch-toast');
    assert.equal(toast.hidden,false);
    assert.match(toast.textContent,/外观设置未保存/);
    await api.restoreSettingsForTest();
    assert.equal(api.theme(),'light');
    assert.equal(api.getCustomColors().ringUsed,'#ff2211');
  } finally {api.dispose();}
});


test('Windows remembers the context tabs on another origin and never saves a restored snapshot', async()=>{
  const settings=contextTab=>({ok:true,uiPreferences:{contextTab}});
  const selected=(doc,name)=>doc.getElementById('ag-context-meter').shadowRoot
    .getElementById('tab-ctx-'+name).getAttribute('aria-selected')==='true';
  const writes=[];
  let complete;
  const first=bootQuotaRendererFixture({platform:'Win32',bootSettings:settings('settings'),contextMeterAPI:{
    getSettings:()=>new Promise(resolve=>{complete=resolve;}),
    saveSettings:async payload=>{writes.push({...payload.uiPreferences});return {ok:true};}
  }});
  try {
    assert.equal(selected(first.doc,'settings'),true);
    assert.equal(writes.length,0);
    first.api.switchContextTabForTest('speed');
    complete(settings('session'));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(selected(first.doc,'speed'),true);
    assert.deepEqual(writes,[{contextTab:'speed'}]);
  } finally {first.api.dispose();}
  const next=bootQuotaRendererFixture({platform:'Win32',contextMeterAPI:{
    getSettings:async()=>settings(writes[0].contextTab),
    saveSettings:async payload=>{writes.push({...payload.uiPreferences});return {ok:true};}
  }});
  try {
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(selected(next.doc,'speed'),true);
    assert.equal(next.sandbox.localStorage.getItem('ag_ctx_active_tab'),null);
    assert.equal(writes.length,1);
    next.api.switchContextTabForTest('session');
    assert.deepEqual(writes[1],{contextTab:'session'});
  } finally {next.api.dispose();}
});


test('Windows local and SSH cycle switches wait for a matching durable preference and roll back failed saves',async()=>{
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  for (const remote of [null,{kind:'ssh',hostId:'synthetic-host'}]) {
    const key=remote?'sshQuotaShareEnabled':'quotaLocalShareEnabled';
    const other=remote?'quotaLocalShareEnabled':'sshQuotaShareEnabled';
    const storage=remote?'ag_ssh_quota_share_enabled_v1':'ag_quota_local_share_enabled_v1';
    const calls=[];
    const bootSettings={ok:true,uiPreferences:{[other]:true}};
    const view=bootQuotaRendererFixture({platform:'Win32',remote,bootSettings,contextMeterAPI:{
      saveSettings:input=>new Promise((resolve,reject)=>calls.push({input,resolve,reject})),
    }});
    const top=id=>view.doc.getElementById('ag-context-meter').shadowRoot.getElementById(id);
    const toggle=top('btn-toggle-quota-local-share');
    const enabled=()=>view.api.getQuotaCycleSnapshotForTest().enabled;
    try {
      await flush();
      assert.equal(enabled(),false);
      toggle.click();
      assert.equal(enabled(),true);
      assert.equal(toggle.disabled,true);
      assert.equal(view.sandbox.localStorage.getItem(storage),null);
      assert.deepEqual(JSON.parse(JSON.stringify(calls[0].input)),{uiPreferences:{[key]:true}});
      calls[0].reject(Error('unavailable'));
      await flush();
      assert.equal(enabled(),false);
      assert.equal(toggle.disabled,false);
      assert.equal(top('quota-share-settings-badge').textContent,'保存失败，已恢复');
      toggle.click();
      calls[1].resolve({ok:true,uiPreferences:{[other]:true}});
      await flush();
      assert.equal(enabled(),false);
      toggle.click();
      calls[2].resolve({ok:true,uiPreferences:{[key]:true}});
      await flush();
      assert.equal(enabled(),true);
      assert.equal(view.sandbox.localStorage.getItem(storage),'true');
      const next=bootQuotaRendererFixture({platform:'Win32',remote,bootSettings:view.sandbox.__AGContextMeterSettings});
      try {assert.equal(next.api.getQuotaCycleSnapshotForTest().enabled,true);} finally {next.api.dispose();}
      toggle.click();
      calls[3].resolve({ok:false});
      await flush();
      assert.equal(enabled(),true);
      assert.equal(view.sandbox.localStorage.getItem(storage),'true');
    } finally {view.api.dispose();}
  }
});

test('Windows switching local and SSH scopes discards stale cycle display reads and writes, including A-B-A',async()=>{
  const requests=[],writes=[];
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const {sandbox,api}=bootQuotaRendererFixture({platform:'Win32',bootSettings:{ok:true,uiPreferences:{quotaLocalShareEnabled:true}},
    contextMeterAPI:{
      getSettings:()=>new Promise(resolve=>requests.push(resolve)),
      saveSettings:()=>new Promise(resolve=>writes.push(resolve))
    }});
  const enabled=()=>api.getQuotaCycleSnapshotForTest().enabled;
  const change=hostId=>{
    sandbox.__AGContextMeterRemote=hostId?{kind:'ssh',hostId}:null;
    api.tickForTest();
  };
  try {
    await flush();
    assert.equal(enabled(),true);
    change('A');
    const initialA=requests.at(-1);
    assert.equal(enabled(),false);
    api.setQuotaLocalShareEnabledForTest(true);
    initialA({ok:true,uiPreferences:{sshQuotaShareEnabled:false}});
    await flush();
    assert.equal(enabled(),true);
    change(null);
    assert.equal(enabled(),true);
    const local=requests.at(-1);
    change('A');
    assert.equal(enabled(),false);
    const restoredA=requests.at(-1);
    writes[0]({ok:true,uiPreferences:{sshQuotaShareEnabled:true}});
    local({ok:true,uiPreferences:{quotaLocalShareEnabled:true}});
    await flush();
    assert.equal(enabled(),false);
    restoredA({ok:true,uiPreferences:{sshQuotaShareEnabled:true}});
    await flush();
    assert.equal(enabled(),true);
    change('B');
    requests.at(-1)({ok:true,uiPreferences:{sshQuotaShareEnabled:false}});
    await flush();
    assert.equal(enabled(),false);
    change(null);
    assert.equal(enabled(),true);
  } finally {api.dispose();}
});
