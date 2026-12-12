'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createSelections}=require('../payload/dist/windows-icon-selection');
const installer=require('../payload/dist/modular-installer');
const file='D:\\图标 集\\猫.png';
const data={inputPath:file,rawIcon:false};
const other={inputPath:'D:\\图标 集\\其他.png'};
const always=()=>true;
const preview={ok:true,dataUrl:'synthetic'};
const image=Object.freeze({pixels:'synthetic'});

test('Windows preload accepts only a real drop in the icon zone and waits for registration',async()=>{
  const code=installer.generateMeterPreloadCode(true);
  let api,listener,expire,finish;
  const calls=[];
  const electron_1={
    contextBridge:{exposeInMainWorld(name,value){assert.equal(name,'contextMeterAPI');api=value;}},
    webUtils:{getPathForFile(item){assert.equal(item.id,1);return file;}},
    ipcRenderer:{invoke(channel,payload){
      calls.push({channel,payload});
      if (channel.endsWith('-drop')) return new Promise(resolve=>{finish=resolve;});
      return Promise.resolve({ok:true});
    }},
  };
  const window={
    addEventListener(type,fn,capture){assert.equal(type,'drop');assert.equal(capture,true);listener=fn;},
    setTimeout(fn){expire=fn;},
  };
  require('node:vm').runInNewContext(code,{electron_1,window});
  assert.equal(api.getFilePathForDrop({path:file}),'');
  const zone={id:'hakimi-icon-dropzone',getRootNode:()=>({host:{id:'ag-context-meter'}})};
  const drop={isTrusted:true,composedPath:()=>[zone],dataTransfer:{files:[{id:1}]}};
  listener({...drop,isTrusted:false});
  assert.equal(api.getFilePathForDrop(),'');
  listener({...drop,composedPath:()=>[]});
  assert.equal(api.getFilePathForDrop(),'');
  listener(drop);
  expire();
  assert.equal(api.getFilePathForDrop(),'');
  assert.equal(calls.length,0);
  listener(drop);
  assert.equal(api.getFilePathForDrop(),file);
  assert.equal(api.getFilePathForDrop(),'');
  const later=api.previewHakimiIcon(data);
  assert.deepEqual(calls,[{channel:'context-meter:hakimi-icon-drop',payload:file}]);
  finish({ok:true});
  assert.equal((await later).ok,true);
  assert.equal(calls.at(-1).channel,'context-meter:hakimi-icon-preview');
  await api.clearHakimiIconSelection();
  assert.equal(calls.at(-1).channel,'context-meter:hakimi-icon-clear');
  assert.equal(installer.cleanPreloadSource(code).trim(),'');
  assert.equal(installer.generateMeterPreloadCode().includes('windowsIconBridge'),false);
});

test('Windows approval binds a path, window, document, crop mode and the exact preview pixels',async()=>{
  const store=createSelections(),owner={};
  let live=true;
  const current=()=>live;
  let reads=0;
  const render=async args=>{
    assert.deepEqual(args,data);
    reads++;
    return {preview,image};
  };
  await assert.rejects(store.preview(owner,data,render),/重新选择/);
  await store.pick(owner,current,async()=>({ok:true,filePath:file}));
  await assert.rejects(store.preview({},data,render),/重新选择/);
  await assert.rejects(store.preview(owner,other,render),/重新选择/);
  assert.throws(()=>store.prepared(owner,data),/重新选择/);
  assert.equal(reads,0);
  assert.equal(await store.preview(owner,{...data,previewSize:30,other:true},render),preview);
  assert.throws(()=>store.prepared(owner,{...data,rawIcon:true}),/重新选择/);
  const approved=store.prepared(owner,data);
  assert.equal(approved.image,image);
  await store.pick(owner,current,async()=>({ok:true,canceled:true}));
  assert.equal(approved.current(),true);
  assert.equal(reads,1);
  live=false;
  assert.equal(approved.current(),false);
  assert.throws(()=>store.prepared(owner,data),/重新选择/);
  await assert.rejects(store.preview(owner,data,render),/重新选择/);
  assert.equal(reads,1);
});

test('Windows late selection or decoding cannot replace a newer preview, clear or navigation',async()=>{
  const store=createSelections(),owner={};
  let choose,decode;
  const oldPicker=store.pick(owner,always,()=>new Promise(resolve=>{choose=resolve;}));
  store.select(owner,file,always);
  choose({ok:true,filePath:other.inputPath});
  await assert.rejects(oldPicker,/重新选择/);
  const oldPreview=store.preview(owner,data,()=>new Promise(resolve=>{decode=resolve;}));
  const newer={...data,rawIcon:true};
  await store.preview(owner,newer,async()=>({preview,image}));
  decode({preview,image:{}});
  await assert.rejects(oldPreview,/重新选择/);
  const prepared=store.prepared(owner,newer);
  assert.equal(prepared.image,image);
  store.clear(owner);
  assert.equal(prepared.current(),false);
  assert.throws(()=>store.prepared(owner,newer),/重新选择/);
  assert.throws(()=>store.select(owner,'\\\\remote\\share\\cat.png',always),/重新选择/);
  assert.throws(()=>store.select(owner,file,()=>false),/重新选择/);
});
