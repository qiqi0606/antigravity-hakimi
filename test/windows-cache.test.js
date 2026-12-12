'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID,createHash} = require('node:crypto');
const {readCache,verifyInstaller,promote} = require('../windows/cache');
const {chooseSource,parseOptions,temporary} = require('../windows/official');
const feed = require('../payload/dist/windows-feed');
function fixture(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'缓存 试验 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  function candidate(version) {
    const dir=temporary(root,'incoming-').dir;
    const file=path.join(dir,'setup.exe');
    const bytes=Buffer.from('fixture only '+version);
    const sha512=createHash('sha512').update(bytes).digest('base64');
    fs.writeFileSync(file,bytes);
    return {file,asset:{version,size:bytes.length,sha512,url:'https://dl.google.com/test-x64.exe'}};
  }
  return {root,candidate};
}
const acceptFixture = ()=>{};
test('only promote staged verified downloads and never destroy the previous verified base on a failed check',t=>{
  const {root,candidate}=fixture(t);
  const first=candidate('2.40.0'),second=candidate('2.41.0');
  const old=promote(root,first.file,first.asset,acceptFixture);
  const read=()=>readCache(root);
  assert.equal(read().asset.version,'2.40.0');
  assert.equal('url' in read().asset,false);
  assert.throws(()=>promote(root,second.file,first.asset,acceptFixture));
  assert.throws(()=>promote(root,second.file,second.asset,()=>{throw Error('signature');}),/signature/);
  assert.equal(read().file,old.file);
  assert.equal(fs.existsSync(second.file),true);
  verifyInstaller(old.file,first.asset,acceptFixture);
  const fresh=promote(root,second.file,second.asset,acceptFixture);
  assert.equal(read().file,fresh.file);
  assert.equal(fs.existsSync(old.file),false);
  assert.equal(fresh.previousRetained,false);
});
test('unmanaged downloads, foreign metadata, changed files and links are never cleaned as a known base',t=>{
  const {root,candidate}=fixture(t);
  const first=candidate('2.40.0'),second=candidate('2.41.0');
  const old=promote(root,first.file,first.asset,acceptFixture);
  fs.writeFileSync(old.file,'preserve');
  const fresh=promote(root,second.file,second.asset,acceptFixture);
  assert.equal(fresh.previousRetained,true);
  assert.equal(fs.readFileSync(old.file,'utf8'),'preserve');
  assert.throws(()=>promote(root,old.file,first.asset,acceptFixture));
  fs.linkSync(fresh.file,path.join(root,'linked.exe'));
  assert.throws(()=>verifyInstaller(fresh.file,second.asset,acceptFixture));
  fs.writeFileSync(path.join(root,'clean-base.json'),'{}');
  assert.throws(()=>readCache(root));
});
test('offline selection never calls the manifest and rejects the wrong target or digest',async t=>{
  const {candidate}=fixture(t);
  const cached=candidate('2.40.0'),newer=candidate('2.41.0');
  const noNetwork=async()=>assert.fail('unexpected network');
  assert.equal((await chooseSource({cached:true},cached,noNetwork)).kind,'cache');
  await assert.rejects(chooseSource({cached:true},null,noNetwork),/缓存/);
  await assert.rejects(chooseSource({cached:true,target:'2.41.0'},cached,noNetwork),/缓存/);
  assert.equal((await chooseSource({target:'2.41.0'},cached,async()=>newer.asset)).kind,'download');
  await assert.rejects(chooseSource({target:'2.40.0',sha512:cached.asset.sha512},null,async()=>newer.asset),/变化/);
  const base=randomUUID();
  assert.deepEqual(parseOptions(['--base',base,'--target','2.40.0','--sha512',cached.asset.sha512]),
    {expectedActive:base,target:'2.40.0',sha512:cached.asset.sha512});
  for (const args of [['--local','--cached'],['--base','../app'],['--target','latest'],['--url','bad']]) assert.throws(()=>parseOptions(args));
});
test('download validates actual on-disk bytes and caps mismatched sizes before promotion',async t=>{
  const {candidate}=fixture(t);
  const {file,asset}=candidate('2.40.0');
  const progress=[];
  async function request(url,options) {
    assert.equal(url,asset.url);
    assert.equal(options.maxDownloadBytes,asset.size);
    options.onDownloadProgress(asset.size,asset.size);
    return {status:200,bytes:asset.size,sha512:asset.sha512};
  }
  const read=()=>feed.download(asset,file,(n,total)=>progress.push([n,total]),request);
  await read();
  assert.deepEqual(progress,[[asset.size,asset.size]]);
  fs.appendFileSync(file,'changed');
  await assert.rejects(read(),/SHA-512/);
  for (const size of [-1,1.1,Number.MAX_SAFE_INTEGER,NaN]) assert.throws(()=>feed.checkAsset({...asset,size}));
  await assert.rejects(feed.latest(async()=>({status:200,truncated:true})));
});

test('Automatic Windows source-only updates retry a bad cached installer without weakening offline mode',async t=>{
  const {chooseVerifiedSource}=require('../windows/official');
  const {root,candidate}=fixture(t);
  const original=candidate('2.40.0');
  const previous=promote(root,original.file,original.asset,acceptFixture);
  const cache=readCache(root);
  const opts={target:'2.40.0',sha512:original.asset.sha512};
  const calls=[];
  const transport={
    latest:async(_,flags)=>{calls.push(flags);return original.asset;},
    onPhase:()=>{},signature:acceptFixture,
  };
  assert.equal((await chooseVerifiedSource(opts,cache,transport)).kind,'cache');
  assert.equal(calls.length,0);
  const badSignature={...transport,signature(){throw Error('signature');}};
  await assert.rejects(chooseVerifiedSource({...opts,cached:true},cache,badSignature),/signature/);
  assert.equal(calls.length,0);
  assert.equal((await chooseVerifiedSource(opts,cache,badSignature)).kind,'download');
  assert.deepEqual(calls,[{requireDownload:true}]);
  fs.writeFileSync(previous.file,'damaged');
  calls.length=0;
  await assert.rejects(chooseVerifiedSource({...opts,cached:true},cache,transport),/摘要/);
  assert.equal(calls.length,0);
  const replacement=await chooseVerifiedSource(opts,cache,transport);
  assert.equal(replacement.kind,'download');
  assert.equal(replacement.asset.sha512,opts.sha512);
  assert.deepEqual(calls,[{requireDownload:true}]);
  assert.equal(fs.readFileSync(previous.file,'utf8'),'damaged');
  assert.deepEqual(readCache(root),cache);
  const wrong=async asset=>chooseVerifiedSource(opts,cache,{...transport,latest:async()=>asset});
  await assert.rejects(wrong({...original.asset,version:'2.41.0'}),/变化/);
  await assert.rejects(wrong({...original.asset,sha512:'A'.repeat(86)+'=='}),/变化/);
  assert.throws(()=>parseOptions(['--cached','--revision','a'.repeat(40),'--branch','windows-parity']),/Conflicting/);
});
