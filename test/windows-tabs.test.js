'use strict';
const {EventEmitter} = require('node:events');
const test = require('node:test');
const assert = require('node:assert/strict');
const {createWindowsTabs} = require('../payload/dist/windows-tabs');
test('Windows tabs wait for renderer, scope SSH groups, restore hidden peers', () => {
  const tabs = createWindowsTabs();
  const config = {mode:'ssh-only',alwaysShowTabBar:true};
  function attach(id,ssh) {
    let visible = true;
    const win = Object.assign(new EventEmitter(),{
      id,webContents:{send(){}},isDestroyed:()=>false,getTitle:()=>String(id),
      isVisible:()=>visible,isFocused:()=>visible,hide(){visible=false;},showInactive(){visible=true;}
    });
    tabs.attach(win,ssh,config);
    return win;
  }
  const a = attach(1,true), b = attach(2,true), local = attach(3,false);
  assert.equal(tabs.request(a.webContents,'list').length,1);
  assert.equal(b.isVisible(),true);
  assert.equal(tabs.request(b.webContents,'list').length,2);
  assert.equal(tabs.request(local.webContents,'list').length,0);
  assert.equal(tabs.request({},'select',1).length,0);
  assert.equal(local.isVisible(),true);
  assert.equal(b.isVisible(),false);
  tabs.configure({...config,mode:'off'});
  assert.equal(b.isVisible(),true);
});

function fixture(id,title) {
  const view = new EventEmitter();
  const messages = [];
  view.send = (_channel,rows) => messages.push(rows);
  const win = Object.assign(new EventEmitter(),{
    id, visible:true, focused:false, closed:false, bounds:{x:id*10,y:1,width:800,height:700},
    isDestroyed(){return this.closed;},getTitle(){return title;},
    isVisible(){return this.visible;},isFocused(){return this.focused;},
    hide(){this.visible=false;this.focused=false;},showInactive(){this.visible=true;},
    getNormalBounds(){return this.bounds;},setBounds(b){this.bounds={...b};},
    isFullScreen(){return this.full===true;},setFullScreen(value){this.full=value;},
    isMaximized(){return this.max===true;}, maximize(){this.max=true;},unmaximize(){this.max=false;},
    isMinimized(){return false;},show(){this.visible=true;},focus(){this.focused=true;this.emit('focus');},
    close(){this.closed=true;this.emit('closed');}
  });
  return {view,win,messages};
}
test('BaseWindow supports a late main view and drops the previous sender after view replacement', () => {
  const tabs = createWindowsTabs();
  const config = {mode:'all',alwaysShowTabBar:true};
  const a = fixture(1,'local workspace'), b = fixture(2,'remote workspace');
  tabs.attach(a.win,false,config,null);
  tabs.attach(b.win,true,config,null);
  assert.deepEqual(tabs.request(undefined,'list'),[]);
  assert.equal(tabs.status().tabbedWindowCount,0);
  tabs.attach(a.win,false,config,a.view);
  tabs.attach(a.win,false,config,a.view);
  assert.equal(a.win.listenerCount('focus'),1);
  assert.equal(a.view.listenerCount('destroyed'),1);
  a.win.focus();
  assert.equal(tabs.request(a.view,'list').length,1);
  tabs.attach(b.win,true,config,b.view);
  const remote = tabs.request(b.view,'list');
  assert.equal(remote.length,2);
  assert.equal(remote[0].title,'哈基米 1');
  assert.equal(a.messages.at(-1)[1].title,'SSH 2');
  assert.equal(tabs.hasPeer(a.win),true);
  const replacement = fixture(3,'replacement').view;
  tabs.attach(a.win,false,config,replacement);
  assert.deepEqual(tabs.request(a.view,'close'),[]);
  assert.equal(a.win.closed,false);
  assert.equal(a.view.listenerCount('destroyed'),0);
  assert.equal(tabs.request(replacement,'list').length,2);
  replacement.emit('destroyed');
  assert.deepEqual(tabs.request(replacement,'list'),[]);
  assert.equal(b.win.isVisible(),true);
  assert.equal(tabs.hasPeer(b.win),false);
});
test('Windows tab selection carries size and full screen, restores remaining member after detach or close', () => {
  const tabs = createWindowsTabs();
  const config = {mode:'all',alwaysShowTabBar:false};
  const [a,b,c] = [1,2,3].map(id=>fixture(id,'view '+id));
  let created = 0;
  a.win.focus();
  for (const {win,view} of [a,b,c]) {
    tabs.attach(win,false,config,view,()=>{created++;});
    tabs.request(view,'list');
  }
  tabs.request(b.view,'new');
  assert.equal(created,0);
  tabs.request(a.view,'new');
  assert.equal(created,1);
  a.win.maximize();
  tabs.request(a.view,'select',b.win.id);
  assert.equal(b.win.isFocused(),true);
  assert.equal(b.win.isMaximized(),true);
  assert.deepEqual(b.win.bounds,a.win.bounds);
  b.win.setFullScreen(true);
  tabs.request(b.view,'select',c.win.id);
  assert.equal(c.win.isFullScreen(),true);
  tabs.request(c.view,'detach');
  assert.equal(c.win.isVisible(),true);
  assert.equal(b.win.isVisible(),true);
  assert.equal(tabs.status().tabbedWindowCount,2);
  b.win.focus();
  tabs.request(b.view,'close');
  assert.equal(a.win.isVisible(),true);
  assert.equal(b.win.closed,true);
  assert.deepEqual(tabs.request(a.view,'list'),[]);
  assert.equal(tabs.hasPeer(a.win),false);
});
test('Windows tabs deny cross-host titles and new local window requests from SSH', () => {
  const tabs = createWindowsTabs();
  const config = {mode:'ssh-only',alwaysShowTabBar:true};
  const a = fixture(11,'project 1'), b = fixture(12,'project 2');
  a.win.focus();
  for (const {win,view} of [a,b]) {
    tabs.attach(win,true,config,view,()=>assert.fail('unexpected local window'));
    tabs.request(view,'list');
  }
  const rows = tabs.request(a.view,'new');
  assert.equal(rows[0].canCreate,false);
  assert.equal(rows[1].title,'SSH 2');
  const previous = a.messages.length;
  a.view.emit('did-start-navigation',{},'https://example.invalid/',false,true);
  tabs.configure(config);
  assert.equal(a.messages.length,previous);
});

test('Windows tab broadcasts require a current document and react to modern Electron navigation',()=>{
  let authorized=true;
  const tabs=createWindowsTabs(()=>authorized);
  const {win,view,messages}=fixture(11,'private title');
  const config={mode:'all',alwaysShowTabBar:true};
  tabs.attach(win,false,config,view);
  assert.equal(tabs.request(view,'list').length,1);
  view.emit('did-start-navigation',{isSameDocument:true,isMainFrame:true});
  assert.equal(tabs.status().tabbedWindowCount,1);
  authorized=false;
  const count=messages.length;
  tabs.configure(config);
  assert.equal(messages.length,count);
  assert.equal(tabs.status().tabbedWindowCount,0);
  authorized=true;
  view.emit('did-start-navigation',{isSameDocument:false,isMainFrame:true});
  assert.equal(tabs.status().tabbedWindowCount,0);
});

test('Windows changes the active tab sender on a return to the first living view',()=>{
  const tabs=createWindowsTabs();
  const config={mode:'all',alwaysShowTabBar:true};
  const {win,view:a}=fixture(51,'local');
  const {view:b}=fixture(52,'other');
  for (const [current,former] of [[a,b],[b,a],[a,b]]) {
    tabs.attach(win,false,config,current);
    assert.deepEqual(tabs.request(former,'list'),[]);
    assert.equal(tabs.request(current,'list')[0].id,51);
    assert.equal(current.listenerCount('did-start-navigation'),1);
    assert.equal(former.listenerCount('did-start-navigation'),0);
    assert.equal(win.listenerCount('focus'),1);
  }
});

test('Windows cancelled main-frame navigation restores an otherwise hidden tab through a fresh binding',()=>{
  const sender=require('../payload/dist/windows-sender');
  const session={};
  const adapter={mainView:win=>win.webContents,defaultSession:session,windowBackend:()=>null,senderBackend:()=>null};
  const tabs=createWindowsTabs((win,wc)=>sender.current(win,wc,adapter));
  const config={mode:'all',alwaysShowTabBar:true};
  let stopped=0,resumed=0;
  const views=[fixture(51,'visible'),fixture(52,'hidden')];
  for (const {win,view} of views) {
    win.webContents=view;
    view.mainFrame={url:'http://127.0.0.1:23172/home',send:view.send};
    view.getURL=()=>view.mainFrame.url;
    view.session=session;
    assert.ok(sender.registerHub(win,view.getURL(),false));
    sender.watch(win,view,()=>stopped++,()=>{
      if (sender.bind(win,view,adapter)) {
        resumed++;
        tabs.request(view,'list');
      }
    });
    assert.ok(sender.bind(win,view,adapter));
    tabs.attach(win,false,config,view);
    tabs.request(view,'list');
  }
  const [a,b]=views;
  const event={sender:b.view,senderFrame:b.view.mainFrame};
  assert.equal(b.win.visible,false);
  const prior=sender.capture(event,adapter);
  assert.ok(prior());
  b.view.emit('did-start-navigation',{isMainFrame:true,isSameDocument:false});
  assert.equal(prior(),false);
  assert.equal(tabs.status().tabbedWindowCount,1);
  a.win.close();
  assert.equal(b.win.visible,false);
  b.view.emit('did-stop-loading');
  b.view.emit('did-stop-loading');
  assert.equal(stopped,2); // the navigation and the closed peer
  assert.equal(resumed,1);
  assert.equal(prior(),false);
  assert.ok(sender.accepts(event,adapter));
  assert.equal(tabs.status().tabbedWindowCount,1);
  assert.equal(b.win.visible,true);
  assert.equal(b.win.focused,false);
  assert.deepEqual(b.messages.at(-1).map(row=>row.id),[b.win.id]);
  b.win.close();
});

test('Windows keyboard tab moves send focus only to the selected view and never on a replay or Ctrl+Tab',()=>{
  const tabs=createWindowsTabs();
  const a=fixture(1,'A'),b=fixture(2,'B');
  const config={mode:'all',alwaysShowTabBar:true};
  tabs.attach(a.win,false,config,a.view);
  a.win.focus();
  tabs.request(a.view,'list');
  tabs.attach(b.win,true,config,b.view);
  tabs.request(b.view,'list');
  const moves=target=>target.messages.flat().filter(item=>item.focusTab===true);
  tabs.request(b.view,'navigate',1); // hidden view has no authority
  assert.equal(moves(a).length,0);
  tabs.request(a.view,'navigate',2);
  assert.equal(b.win.isFocused(),true);
  assert.deepEqual(moves(b).map(item=>[item.id,item.current]),[[2,true]]);
  assert.equal(moves(a).length,0);
  assert.equal(tabs.request(b.view,'list').some(item=>item.focusTab),false);
  tabs.configure(config);
  assert.equal(moves(b).length,1);
  tabs.request(b.view,'navigate',1);
  assert.deepEqual(moves(a).map(item=>[item.id,item.current]),[[1,true]]);
  tabs.request(a.view,'select',2);
  assert.equal(moves(b).length,1);
  assert.equal(moves(a).length,1);
});

test('A late Windows focus event consumes keyboard navigation once and never after expiry or blur',()=>{
  for (const scenario of ['focus','expired','blur']) {
    let time=20;
    const tabs=createWindowsTabs(()=>true,()=>time);
    const config={mode:'all',alwaysShowTabBar:true};
    const a=fixture(1,'A'),b=fixture(2,'B');
    tabs.attach(a.win,false,config,a.view);
    a.win.focus();
    tabs.request(a.view,'list');
    tabs.attach(b.win,false,config,b.view);
    tabs.request(b.view,'list');
    const focus=b.win.focus.bind(b.win);
    b.win.focus=()=>{};
    tabs.request(a.view,'navigate',2);
    const requests=()=>b.messages.flat().filter(item=>item.focusTab).length;
    assert.equal(requests(),0);
    if (scenario==='expired') time+=1000;
    if (scenario==='blur') b.win.emit('blur');
    focus();
    focus();
    assert.equal(requests(),scenario==='focus'?1:0);
  }
});
