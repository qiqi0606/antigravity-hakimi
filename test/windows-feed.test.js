'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {parse,allowed} = require('../payload/dist/windows-feed');
test('Windows feed requires x64 payload, exact trusted host and digest', () => {
  const sha = Buffer.alloc(64).toString('base64');
  const make = url => ['version: 2.40.0','files:','  - url: '+url,'    sha512: '+sha,'    size: 42'].join('\n');
  assert.equal(parse(make('https://storage.googleapis.com/a/setup-x64.exe')).size,42);
  assert.equal(parse(make('setup-x64.exe')).sha512,sha);
  for (const url of ['setup-arm64.exe','http://dl.google.com/a.exe','https://storage.googleapis.com.example.org/a.exe','test.zip']) {
    assert.throws(() => parse(make(url)));
  }
  assert.throws(() => parse(make('setup.exe').replace(sha,'missing')));
  assert.equal(allowed('https://untrusted.run.app/setup.exe'),false);
});
test('stage is tied to the installed build and cannot downgrade the official client', () => {
  const {pending} = require('../payload/dist/windows-update');
  const fs = require('node:fs');
  const path = require('node:path');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hakimi-stage-'));
  const info = {id:require('node:crypto').randomUUID(),marker:'hakimi-windows-x64-v1',version:'2.40.0'};
  const id = require('node:crypto').randomUUID();
  const stage = path.join(root,id);
  fs.mkdirSync(stage);
  const record = path.join(root,'staged.json');
  const meta = path.join(stage,'hakimi-build.json');
  try {
    fs.writeFileSync(record,JSON.stringify({base:info.id,id}));
    const {atomic}=require('../payload/dist/windows-state');
    const operation=require('node:crypto').randomUUID();
    atomic(path.join(root,'installation.json'),{marker:info.marker,active:info.id,previous:null,operation});
    const update={...info,id,version:'2.41.0',stageOperation:operation};
    fs.writeFileSync(meta,JSON.stringify(update));
    assert.equal(pending({root,info}),null);
    require('../payload/dist/windows-integrity').writeReceipt(root,update);
    assert.equal(pending({root,info:{...info,version:'2.42.0'}}),null);
    assert.equal(pending({root,info}).id,id);
    fs.writeFileSync(meta,JSON.stringify({...update,version:'2.43.0'}));
    assert.equal(pending({root,info}),null);
    fs.writeFileSync(meta,JSON.stringify(update));
    fs.writeFileSync(record,JSON.stringify({base:'other',id}));
    assert.equal(pending({root,info}),null);
  } finally {
    fs.rmSync(root,{recursive:true,force:true});
  }
});

test('Windows version-only checks stay quiet and Hakimi-only preparation requests the full clean source',async()=>{
  const feed=require('../payload/dist/windows-feed');
  const {chooseSource}=require('../windows/official');
  const sha=Buffer.alloc(64,2).toString('base64');
  const version='2.40.0';
  const full=['version: '+version,'path: Setup-x64.exe','sha512: '+sha].join('\n');
  const calls=[];
  const request=async(url,options)=>{
    assert.ok(url.endsWith('/latest-x64-win.yml'));
    assert.equal(options.allowUrlFn(url),true);
    calls.push(options.headers);
    return {status:200,text:options.headers['x-app-version'] ? 'version: '+version : full};
  };
  const check=await feed.latest(request,{currentVersion:version});
  assert.equal(check.upToDate,true);
  assert.throws(()=>feed.checkAsset(check));
  assert.deepEqual(calls,[{'x-app-version':version}]);
  const selected=await chooseSource({target:version},null,(_,options)=>feed.latest(request,{currentVersion:version,...options}));
  assert.equal(selected.kind,'download');
  assert.equal(selected.asset.sha512,sha);
  assert.deepEqual(calls,[{'x-app-version':version},{}]);
});

test('Windows retries a newer minimal response once and never trusts an incomplete installer',async()=>{
  const {latest}=require('../payload/dist/windows-feed');
  const sha=Buffer.alloc(64,7).toString('base64');
  const options={currentVersion:'2.40.0'};
  const responses=['version: 2.41.0','version: 2.41.0\npath: setup-x64.exe\nsha512: '+sha];
  const calls=[];
  const newer=await latest(async(_,opts)=>{
    calls.push(opts.headers);
    return {status:200,text:responses.shift()};
  },options);
  assert.deepEqual(calls,[{'x-app-version':'2.40.0'},{}]);
  assert.equal(newer.upToDate,false);
  assert.equal(newer.sha512,sha);
  let count=0;
  await assert.rejects(latest(async()=>{count++;return {status:200,text:'version: 2.41.0'};},options));
  assert.equal(count,2);
  const noSource=async()=>({status:200,text:'version: 2.40.0'});
  await assert.rejects(latest(noSource,{...options,requireDownload:true}));
  await assert.rejects(latest(noSource,{currentVersion:'2.40.0\r\nextra'}));
  await assert.rejects(latest(async()=>({status:200,text:'version: 2.40.0\npath: setup-arm64.exe'}),options));
});

test('Windows hosted upgrade pins both Google object generations and the public 2.40.0 manifest digest',async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
  const {releases,referenceUrl,validateTransfer,crc32c}=require('../windows/upgrade-reference');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hk-crc-'));
  const sample=path.join(dir,'reference');
  t.after(()=>{fs.unlinkSync(sample);fs.rmdirSync(dir);});
  fs.writeFileSync(sample,'123456789');
  assert.equal(await crc32c(sample),Buffer.from('e3069283','hex').toString('base64'));
  assert.deepEqual(releases.map(r=>r.version),['2.39.0','2.40.0']);
  assert.equal(releases[0].sha512,null);
  for (const ref of releases) {
    const url=new URL(referenceUrl(ref));
    assert.equal(url.origin,'https://storage.googleapis.com');
    assert.equal(url.pathname,'/antigravity-public/antigravity-hub/'+ref.version+'-'+ref.build+'/windows-x64/Antigravity-x64.exe');
    assert.equal(url.search,'?generation='+ref.generation);
    assert.throws(()=>referenceUrl({...ref,generation:'other'}));
    const response={status:200,bytes:ref.size,headers:{'x-goog-generation':ref.generation},
      sha512:ref.sha512||Buffer.alloc(64,1).toString('base64')};
    assert.equal(validateTransfer(ref,response,ref.crc32c).version,ref.version);
    for (const patch of [{status:206},{bytes:ref.size-1},{headers:{}},
      {headers:{'x-goog-generation':'0'}},{sha512:null},{sha512:'invalid'}]) {
      assert.throws(()=>validateTransfer(ref,{...response,...patch},ref.crc32c));
    }
    assert.throws(()=>validateTransfer(ref,response,'AAAAAAAA'));
    if (ref.sha512) assert.throws(()=>validateTransfer(ref,{...response,sha512:Buffer.alloc(64).toString('base64')},ref.crc32c));
  }
  const target=releases[1];
  const url=referenceUrl(target).split('?')[0];
  const metadata=['version: '+target.version,'files:','  - url: '+url,'    sha512: '+target.sha512,
    '    size: '+target.size,'path: Antigravity-x64.exe','sha512: '+target.sha512].join('\n');
  assert.deepEqual(parse(metadata),{version:'2.40.0',url,sha512:target.sha512,size:176793720});
});
