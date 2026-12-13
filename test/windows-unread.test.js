'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {fileStore,createUnread}=require('../payload/dist/windows-unread');
const active=email=>({planStatus:{status:'identified',email}});
const parent='synthetic-parent',side='synthetic-side';
const read=revision=>({action:'read',revision,items:[{parent,side}]});
const write=(revision,at,seen=false)=>({action:'write',revision,items:[{parent,side,at,read:seen}]});

test('Windows completion marks survive a new port only for the same identity, host and exact question',t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'旁路 未读-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const meter=path.join(folder,'HakimiProfile','meter');
  fs.mkdirSync(meter,{recursive:true});
  const env={LOCALAPPDATA:folder,AG_METER_STATE_DIR:meter};
  const open=()=>createUnread(()=>fileStore(env));
  const now=Date.now();
  const a=open(),b=open(),sender={},other={};
  let connected=true;
  const bind=(api,view,host=null,email='sample@example.invalid')=>api.observe(view,host,()=>connected)(active(email));
  const initial=bind(a,sender);
  assert.equal(a.apply(sender,write(initial,now)).ok,true);
  const raw=fs.readFileSync(path.join(meter,'side-unread-v1.json'),'utf8');
  assert.equal(raw.includes(parent),false);
  assert.equal(raw.includes(side),false);
  assert.equal(raw.includes('example.invalid'),false);
  const next=bind(b,other,null,'SAMPLE@example.invalid');
  assert.deepEqual(b.apply(other,read(next)),{ok:true,times:[now]});
  assert.deepEqual(b.apply(other,{...read(next),items:[{parent,side:'another'}]}).times,[0]);
  assert.equal(b.apply(other,write(next,now+1)).ok,true);
  assert.equal(a.apply(sender,write(initial,now,true)).ok,true);
  assert.deepEqual(b.apply(other,read(next)).times,[now+1]);
  const ssh=bind(b,other,'ssh-host');
  assert.equal(b.apply(other,read(next)).ok,false);
  assert.deepEqual(b.apply(other,read(ssh)).times,[0]);
  assert.equal(b.apply(other,write(ssh,now+2)).ok,true);
  const elsewhere=bind(b,other,'other-host');
  assert.deepEqual(b.apply(other,read(elsewhere)).times,[0]);
  const changed=bind(b,other,null,'other@example.invalid');
  assert.deepEqual(b.apply(other,read(changed)).times,[0]);
  connected=false;
  assert.equal(b.apply(other,write(changed,now)).ok,false);
  assert.equal(a.apply(sender,read(initial)).ok,false);
});

test('Windows unread state ignores delayed identity, logout, archives, malformed inputs and failed writes',()=>{
  let rows={};
  const storage={read:()=>rows,write:value=>{rows=value;}};
  const api=createUnread(()=>storage,()=>200);
  const sender={},bind=()=>api.observe(sender,null,()=>true);
  const old=bind();
  const revision=bind()(active('test@example.invalid'));
  assert.equal(old(active('other@example.invalid')),0);
  assert.equal(api.apply(sender,write(revision,100)).ok,true);
  assert.equal(api.apply(sender,write(revision,100,true)).ok,true);
  assert.deepEqual(api.apply(sender,read(revision)).times,[0]);
  for (const wrong of [write(revision,0),write(revision,90000),write(revision,99,'true'),
    {...read(revision),items:[{parent,side:'../other'}]}, {...read(revision),items:Array(129).fill({parent,side})}]) {
    assert.equal(api.apply(sender,wrong).ok,false);
  }
  for (const plan of [{planStatus:null},{...active('test@example.invalid'),rawPlanStatus:{email:'different@example.invalid'}},
    {planStatus:{email:'test@example.invalid',isArchiveFallback:true}},
    {planStatus:{email:'test@example.invalid',isUnavailable:true}}]) {
    const current=bind()(active('test@example.invalid'));
    assert.equal(bind()(plan),0);
    assert.equal(api.apply(sender,read(current)).ok,false);
  }
  const current=bind()(active('test@example.invalid'));
  storage.write=()=>{throw Error('locked');};
  assert.equal(api.apply(sender,write(current,111)).ok,false);
  assert.deepEqual(api.apply(sender,read(current)).times,[0]);
});
