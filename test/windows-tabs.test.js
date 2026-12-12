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
