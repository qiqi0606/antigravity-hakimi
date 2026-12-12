'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const guard = require('../payload/dist/windows-sender');
const main = require('../payload/dist/meter-main');

function setup() {
  const win = {};
  const mainFrame = {url:'http://127.0.0.1:21001/'};
  const wc = {mainFrame,getURL:()=>mainFrame.url,session:{}};
  const event = {sender:wc,senderFrame:mainFrame};
  const adapter = {mainView:()=>wc,defaultSession:wc.session,windowBackend:()=>null,senderBackend:()=>null};
  return {win,wc,event,adapter,mainFrame};
}

test('Windows IPC pins the registered main view, frame, session and loopback origin', () => {
  const {win,wc,event,adapter,mainFrame} = setup();
  assert.equal(guard.accepts(event,adapter),false);
  assert.equal(guard.bind(win,wc,adapter),true);
  assert.equal(guard.accepts(event,adapter),true);
  assert.equal(guard.accepts({...event,senderFrame:{...mainFrame}},adapter),false);
  assert.equal(guard.accepts(event,{...adapter,mainView:()=>({})}),false);
  assert.equal(guard.accepts(event,{...adapter,isRemoteSession:()=>true}),false);
  assert.equal(guard.accepts(event,{...adapter,defaultSession:{}}),false);
  mainFrame.url = 'http://127.0.0.1:21001/project';
  assert.equal(guard.accepts(event,adapter),true);
  for (const value of ['http://localhost:21002/','https://example.invalid/','data:,loading','about:blank']) {
    mainFrame.url = value;
    assert.equal(guard.accepts(event,adapter),false);
    assert.equal(guard.bind(win,wc,adapter),false);
  }
});

test('Windows SSH view waits for sender registration and cannot fall back to local', () => {
  const {win,wc,event,adapter} = setup();
  adapter.defaultSession = {};
  adapter.windowBackend = () => ({hostId:'fixture'});
  assert.equal(guard.bind(win,wc,adapter),false);
  adapter.senderBackend = adapter.windowBackend;
  assert.equal(guard.bind(win,wc,adapter),true);
  assert.equal(guard.accepts(event,adapter),true);
  adapter.senderBackend = () => ({hostId:'another'});
  assert.equal(guard.accepts(event,adapter),false);
  adapter.senderBackend = adapter.windowBackend = () => null;
  adapter.defaultSession = wc.session;
  assert.equal(guard.accepts(event,adapter),false);
  assert.equal(guard.bind(win,wc,adapter),false);
});

const trusted = {
  platform:'win32',
  isLocalMainFrameSender:()=>new URL('http://127.0.0.1:21001/'),
  getRemoteBackendForSender:()=>({hostId:'fixture'})
};

test('Windows account IPC cannot select the platform or the account store', async () => {
  const payload = {platform:'darwin',stateDir:'not-an-authorized-directory'};
  const deps = {...trusted,switcher:new Proxy({}, {get(){throw Error('Unexpected access');}})};
  const read = await main.handleAccountsStatus({},payload,deps);
  assert.equal(read.supported,false);
  assert.deepEqual(read.accounts,[]);
  const write = await main.handleAccountsSwitch({},payload,deps);
  assert.equal(write.supported,false);
  assert.equal(write.ok,false);
});

test('Windows remote history cannot silently fall through to local account data', async () => {
  let count = 0;
  const deps = {...trusted, getRemoteSession:()=>null,collectTokenHistoryAsync:async () => {count++;return {};}};
  assert.equal((await main.handleTokenHistory({},false,deps)).code,'REMOTE_SESSION_NOT_READY');
  assert.equal(count,0);
  deps.getRemoteSession = () => ({csrfToken:'fixture'});
  deps.createRemoteSessionRequester = () => {throw Error('offline');};
  assert.equal((await main.handleTokenHistory({},true,deps)).code,'REMOTE_HISTORY_UNAVAILABLE');
  assert.equal(count,0);
  deps.createRemoteSessionRequester = () => ({call:async()=>({})});
  deps.collectTokenHistoryAsync = async () => ({summary:{total:3},uiPreferences:{quotaLocalShareEnabled:true,
    panelLanguage:'en'},customPlanSettings:{account:'private'}});
  const remote = await main.handleTokenHistory({},false,deps);
  assert.deepEqual(remote.data,{summary:{total:3},uiPreferences:{panelLanguage:'en'}});
});
