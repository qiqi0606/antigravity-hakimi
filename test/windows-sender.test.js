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
  assert.equal(guard.bind(win,wc,adapter),false);
  assert.equal(guard.registerHub(win,mainFrame.url,false),true);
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
  guard.registerHub(win,'data:,waiting',true);
  adapter.defaultSession = {};
  adapter.windowBackend = () => ({hostId:'fixture'});
  assert.equal(guard.bind(win,wc,adapter),false);
  adapter.senderBackend = adapter.windowBackend;
  assert.equal(guard.bind(win,wc,adapter),false);
  adapter.remoteOrigin = () => wc.getURL();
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

test('only the Windows packer nominates hubs and cleaning removes the nomination', () => {
  const {generateMeterUtilsCode,cleanUtilsSource} = require('../payload/dist/modular-installer');
  const ordinary = generateMeterUtilsCode().windowLoadHook;
  const injected = generateMeterUtilsCode(true).windowLoadHook;
  assert.ok(!ordinary.includes('registerHub'));
  assert.ok(injected.includes('registerHub(win, url,'));
  assert.ok(injected.indexOf('registerHub') < injected.indexOf('installContextMeter'));
  assert.ok(!cleanUtilsSource(injected).includes('registerHub'));
});

test('Windows popup is refused even when it shares a session and URL with the hub', () => {
  const {win,wc,adapter,mainFrame,event} = setup();
  const popup = {webContents:wc};
  assert.equal(guard.mainView(popup,{}),null);
  assert.equal(guard.bind(popup,wc,adapter),false);
  assert.equal(guard.registerHub(win,'https://elsewhere.invalid/',false),false);
  assert.equal(guard.registerHub(win,mainFrame.url,false),true);
  assert.equal(guard.registerHub(win,'http://localhost:22000/',false),false);
  win.webContents = {};
  const utils = {getHubWebContents:()=>wc};
  assert.equal(guard.mainView(win,utils),wc);
  assert.equal(guard.mainView(win,{getHubWebContents:()=>null}),null);
  adapter.mainView = w=>guard.mainView(w,utils);
  assert.equal(guard.bind(win,wc,adapter),true);
  assert.equal(guard.accepts(event,adapter),true);
  utils.getHubWebContents = ()=>({...wc});
  assert.equal(guard.accepts(event,adapter),false);
  assert.equal(guard.bind(popup,wc,adapter),false);
});

test('Windows main view accepts a new local port only after a matching host update', () => {
  const {win,wc,adapter,event,mainFrame} = setup();
  let url = mainFrame.url;
  guard.registerHub(win,url,false,()=>url);
  assert.equal(guard.bind(win,wc,adapter),true);
  mainFrame.url = 'http://127.0.0.1:21002/';
  assert.equal(guard.bind(win,wc,adapter),false);
  url = mainFrame.url;
  assert.equal(guard.accepts(event,adapter),false);
  assert.equal(guard.bind(win,wc,adapter),true);
  assert.equal(guard.accepts(event,adapter),true);
  adapter.defaultSession = wc.session = {};
  assert.equal(guard.bind(win,wc,adapter),false);
  assert.equal(guard.accepts(event,adapter),false);
});

test('Windows SSH reconnect pins the host even when the view and port change', () => {
  const {win,wc,adapter,event,mainFrame} = setup();
  let hostId = 'fixture';
  let url = mainFrame.url;
  guard.registerHub(win,url,true);
  assert.equal(guard.bind(win,wc,adapter),false);
  adapter.windowBackend = adapter.senderBackend = () => ({hostId});
  adapter.remoteOrigin = id=>id === hostId ? url : null;
  assert.equal(guard.bind(win,wc,adapter),true);
  url = null;
  assert.equal(guard.accepts(event,adapter),false);
  mainFrame.url = 'https://localhost:22000/';
  assert.equal(guard.bind(win,wc,adapter),false);
  url = mainFrame.url;
  assert.equal(guard.bind(win,wc,adapter),true);
  assert.equal(guard.accepts(event,adapter),true);
  const replacement = {...wc};
  adapter.mainView = ()=>replacement;
  assert.equal(guard.accepts(event,adapter),false);
  assert.equal(guard.bind(win,replacement,adapter),true);
  hostId = 'other';
  assert.equal(guard.bind(win,replacement,adapter),false);
});

test('Windows revokes output and old work on main-frame reload, retaining same-document activity',()=>{
  const {EventEmitter}=require('node:events');
  const {win,wc,event,adapter}=setup();
  Object.setPrototypeOf(wc,EventEmitter.prototype);
  let stopped=0;
  guard.registerHub(win,wc.getURL(),false);
  guard.watch(win,wc,()=>stopped++);
  assert.equal(guard.bind(win,wc,adapter),true);
  const before=guard.capture(event,adapter);
  assert.ok(before());
  wc.emit('did-start-navigation',{isSameDocument:true,isMainFrame:true});
  wc.emit('did-start-navigation',{},'',false,false);
  assert.ok(guard.bind(win,wc,adapter));
  assert.ok(before());
  assert.equal(stopped,0);
  wc.emit('did-start-navigation',{isSameDocument:false,isMainFrame:true});
  assert.equal(before(),false);
  assert.equal(guard.bind(win,wc,adapter),false);
  assert.equal(stopped,1);
  wc.emit('dom-ready');
  assert.ok(guard.bind(win,wc,adapter));
  assert.equal(before(),false);
  const after=guard.capture(event,adapter);
  assert.ok(after());
  wc.emit('did-start-navigation',{},'',false,true);
  assert.equal(stopped,2);
  assert.equal(after(),false);
  wc.emit('did-stop-loading');
  assert.ok(guard.bind(win,wc,adapter));
  wc.mainFrame.detached=true;
  assert.equal(guard.accepts(event,adapter),false);
});

test('Windows aborts pending starts and drops late command output and file actions on document replacement',async()=>{
  let valid=true,starts=0,files=0,send;
  const output=[];
  const {event}=setup();
  const deps={
    captureDocument:()=>()=>valid,
    isLocalMainFrameSender:()=>new URL(event.senderFrame.url),
    getRemoteBackendForSender:()=>null,
    callRpc:async()=>({}),
    runner:{
      resolveConversationCwd:async()=>{valid=false;return {ok:true,cwd:'C:\\work'};},
      startCodeBlockRun:(_,opts)=>{starts++;send=opts.emit;return {ok:true};},
    },
    fileActions:{isRelativeInput:()=>true,revealLocalFile:()=>{files++;return {ok:true};}},
    emit:data=>output.push(data)
  };
  const req={command:'synthetic'};
  assert.equal((await main.handleCodeBlockRun(event,req,deps)).ok,false);
  assert.equal(starts,0);
  valid=true;
  assert.equal((await main.handleFileReveal(event,{uri:'file.txt'},deps)).ok,false);
  assert.equal(files,0);
  valid=true;
  deps.runner.resolveConversationCwd=async()=>({ok:true,cwd:'C:\\work'});
  assert.equal((await main.handleCodeBlockRun(event,req,deps)).ok,true);
  assert.equal(starts,1);
  send('first');
  valid=false;
  send('late');
  assert.deepEqual(output,['first']);
});

test('Windows discovery excludes other pages, incomplete SSH sessions, ambiguous local origins and stale frames',()=>{
  const {EventEmitter}=require('node:events');
  const session={};
  const adapter={mainView:win=>win.view,defaultSession:session,senderBackend:wc=>wc.remote,windowBackend:win=>win.remote};
  const createView=(port,remote=false)=>{
    const win=new EventEmitter();
    const site='http://127.0.0.1:'+port;
    const wc=Object.assign(new EventEmitter(),{session,mainFrame:{url:site+'/'},getURL:()=>site+'/'});
    win.view=wc;
    guard.registerHub(win,site,remote);
    guard.watch(win,wc,()=>{});
    return {win,wc,site};
  };
  const ssh=createView(21002,true);
  assert.equal(guard.bind(ssh.win,ssh.wc,adapter),false);
  assert.equal(guard.localSource(adapter),null);
  const first=createView(21001);
  assert.equal(guard.localSource(adapter),null);
  assert.ok(guard.bind(first.win,first.wc,adapter));
  const source=guard.localSource(adapter);
  assert.equal(source.origin,first.site);
  assert.ok(source.valid());
  assert.equal(guard.localSource(adapter,ssh.win),null);
  const other=createView(21003);
  assert.ok(guard.bind(other.win,other.wc,adapter));
  assert.equal(guard.localSource(adapter),null);
  assert.equal(source.valid(),false);
  other.win.emit('closed');
  assert.equal(guard.localSource(adapter).origin,first.site);
  first.wc.emit('did-start-navigation',{isMainFrame:true,isSameDocument:false});
  assert.equal(source.valid(),false);
  assert.equal(guard.localSource(adapter),null);
  first.win.emit('closed');
  ssh.win.emit('closed');
});

test('Windows local collection has no cached-address fallback without a trusted chat window',
  {skip:process.platform!=='win32'},async()=>{
    const local=require('../payload/dist/local-api');
    assert.equal(local.setLastKnownOrigin('http://127.0.0.1:12345/'),null);
    await assert.rejects(local.connect(),/请等待本机聊天窗口就绪/);
  });

test('Windows reuses A after A to B to A without reviving stale work or duplicating listeners',()=>{
  const {EventEmitter}=require('node:events');
  const win=new EventEmitter();
  const session={};
  const site='http://127.0.0.1:21760';
  const adapter={mainView:win=>win.view,defaultSession:session,senderBackend:()=>null,windowBackend:()=>null};
  const view=()=>Object.assign(new EventEmitter(),{session,mainFrame:{url:site+'/'},getURL:()=>site+'/'});
  const a=view(),b=view();
  const stopped=[];
  const show=wc=>{
    win.view=wc;
    guard.releaseOther(win,wc);
    assert.ok(guard.bind(win,wc,adapter));
    assert.equal(guard.watch(win,wc,()=>stopped.push(wc)),true);
    assert.equal(guard.watch(win,wc,()=>assert.fail('duplicate watcher')),false);
    return guard.localSource(adapter,win);
  };
  guard.registerHub(win,site,false);
  const first=show(a);
  const old=guard.capture({sender:a,senderFrame:a.mainFrame},adapter);
  assert.ok(first.valid() && old());
  const second=show(b);
  assert.equal(first.valid(),false);
  assert.equal(old(),false);
  assert.ok(second.valid());
  const third=show(a);
  assert.equal(first.valid(),false);
  assert.equal(old(),false);
  assert.equal(second.valid(),false);
  assert.ok(third.valid());
  assert.equal(guard.accepts({sender:a,senderFrame:a.mainFrame},adapter),true);
  assert.equal(guard.accepts({sender:b,senderFrame:b.mainFrame},adapter),false);
  assert.deepEqual(stopped,[a,b]);
  assert.equal(a.listenerCount('did-start-navigation'),1);
  win.view=null;
  guard.releaseOther(win,null);
  assert.equal(third.valid(),false);
  assert.equal(guard.localSource(adapter,win),null);
  assert.deepEqual(stopped,[a,b,a]);
  win.emit('closed');
});

test('Windows navigation recovery excludes new frames, detached or foreign documents and lost renderers',()=>{
  const {EventEmitter}=require('node:events');
  for (const mutate of [
    ({wc})=>{wc.mainFrame={url:wc.mainFrame.url};},
    ({wc})=>{wc.mainFrame.detached=true;},
    ({wc})=>{wc.mainFrame.url='https://example.invalid/';},
    ({wc})=>{wc.session={};},
    ({wc})=>wc.emit('render-process-gone'),
    ({wc})=>wc.emit('did-navigate'),
    ({wc})=>wc.emit('dom-ready'),
    ({wc})=>wc.emit('destroyed'),
    ({win})=>guard.releaseOther(win,null),
  ]) {
    const ctx=setup();
    const {win,wc,adapter,event}=ctx;
    Object.setPrototypeOf(wc,EventEmitter.prototype);
    let resumed=0;
    guard.registerHub(win,wc.getURL(),false);
    guard.watch(win,wc,()=>{},()=>resumed++);
    assert.ok(guard.bind(win,wc,adapter));
    const old=guard.capture(event,adapter);
    wc.emit('did-start-navigation',{},'',false,true);
    mutate(ctx);
    wc.emit('did-stop-loading');
    assert.equal(resumed,0);
    assert.equal(old(),false);
    assert.equal(guard.accepts(event,adapter),false);
  }
});

test('Windows status-only account refresh accepts live identity for the same document and never uses a saved hint',async()=>{
  const options={readLiveStatus:true,currentEmail:'old@example.invalid',currentTierName:'Old'};
  const status={status:'identified',email:'current@example.invalid',tierName:'Current',other:'must stay private'};
  let localCalls=0,remoteCalls=0,valid=true,host=null;
  const deps={...trusted,getRemoteBackendForSender:()=>host,captureDocument:()=>()=>valid,
    switcher:new Proxy({},{get(){throw Error('Unexpected account store');}}),
    fetchUserStatusFromHost:async args=>{
      assert.equal(args.requireLive,true);
      assert.equal(args.force,true);
      if (args.remoteHostId) remoteCalls++;
      else localCalls++;
      return status;
    }};
  const initial=await main.handleAccountsStatus({},null,deps);
  assert.equal(initial.identity,'idle');
  assert.equal(localCalls,0);
  const local=await main.handleAccountsStatus({},options,deps);
  assert.deepEqual(local,{ok:true,supported:false,statusOnly:true,profiles:[],accounts:[],activeEmail:status.email,
    activeTierName:'Current',identity:'current',scope:'local',remoteHostId:null});
  for (const unsafe of [null,{...status,isArchiveFallback:true},{status:'identified',tierName:'Pro'}]) {
    const res=await main.handleAccountsStatus({},options,{...deps,fetchUserStatusFromHost:async()=>unsafe});
    assert.equal(res.identity,'unknown');
    assert.equal(res.activeEmail,'');
    assert.equal(res.activeTierName,'');
  }
  host={hostId:'alpha'};
  deps.getRemoteSession=()=>null;
  assert.equal((await main.handleAccountsStatus({},options,deps)).identity,'unknown');
  assert.equal(localCalls,1);
  deps.getRemoteSession=()=>({csrfToken:'fixture'});
  deps.createRemoteSessionRequester=()=>({call:async()=>({})});
  const remote=await main.handleAccountsStatus({},options,deps);
  assert.equal(remote.remoteHostId,'alpha');
  assert.equal(remote.activeEmail,status.email);
  assert.equal(remoteCalls,1);
  const changed={...deps,fetchUserStatusFromHost:async()=>{host={hostId:'beta'};return status;}};
  assert.equal((await main.handleAccountsStatus({},options,changed)).activeEmail,'');
  host=null;
  const closed={...deps,fetchUserStatusFromHost:async()=>{valid=false;return status;}};
  assert.equal((await main.handleAccountsStatus({},options,closed)).identity,'unknown');
  assert.equal((await main.handleAccountsSwitch({},options,deps)).ok,false);
});
