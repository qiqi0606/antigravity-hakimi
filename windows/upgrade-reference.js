'use strict';
// Only the hosted CI consumes these two public Google Storage generations.
// The normal application still selects the current official channel. The older
// object has no publisher SHA-512 in the current feed. Never treat a measured
// digest or CRC as publisher identity. Require Authenticode before extraction.
const fs=require('node:fs');
const path=require('node:path');
const {defaultHttpRequest}=require('../payload/dist/hakimi-builder');
const {regular}=require('../payload/dist/windows-state');
const {verifyInstaller}=require('./cache');
const {checkSignature}=require('./deploy');

const releases=Object.freeze([
  {
    "version": "2.39.0",
    "build": "6460267027103744",
    "generation": "1796694495137082",
    "size": 174387528,
    "crc32c": "iP6sKA==",
    "sha512": null
  },
  {
    "version": "2.40.0",
    "build": "5902526466359296",
    "generation": "1797034086095325",
    "size": 176793720,
    "crc32c": "w4I+kA==",
    "sha512": "DnFR5BoK9FEt6Hto+VlGokPty6o2fq6WLlsOcsQt3uwWNX/H5ZdPQa3E4FnOETdyQwjtR6Z5/MlgKx55GNiHhw=="
  }
].map(Object.freeze));

function referenceUrl(ref) {
  if (!releases.includes(ref)) throw Error('Unknown hosted upgrade fixture');
  return 'https://storage.googleapis.com/antigravity-public/antigravity-hub/'+ref.version+'-'+ref.build+
    '/windows-x64/Antigravity-x64.exe?generation='+ref.generation;
}

const table=Uint32Array.from({length:256},(_,value)=>{
  let n=value;
  for (let i=0;i<8;i++) n=(n>>>1)^((n&1)?0x82f63b78:0);
  return n;
});
async function crc32c(file) {
  let value=0xffffffff;
  for await(const chunk of fs.createReadStream(file)) {
    for(let i=0;i<chunk.length;i++) value=(value>>>8)^table[(value^chunk[i])&255];
  }
  const result=Buffer.alloc(4);
  result.writeUInt32BE((value^0xffffffff)>>>0);
  return result.toString('base64');
}
function validateTransfer(ref,response,checksum) {
  referenceUrl(ref);
  const hash=response?.sha512;
  if (response?.status!==200 || response.bytes!==ref.size ||
      response.headers?.['x-goog-generation']!==ref.generation || checksum!==ref.crc32c ||
      typeof hash!=='string' || !/^[A-Za-z0-9+/]{86}==$/.test(hash) ||
      Buffer.from(hash,'base64').toString('base64')!==hash || (ref.sha512 && ref.sha512!==hash)) {
    throw Object.assign(Error('Changed official release'),{code:'TRANSFER_MISMATCH'});
  }
  return {version:ref.version,sha512:hash,size:ref.size};
}

async function downloadReference(ref,folder) {
  const url=referenceUrl(ref);
  const file=path.join(folder,'setup.exe');
  if (fs.existsSync(file)) throw Error('Unexpected existing installer');
  const response=await defaultHttpRequest(url,{
    destFilePath:file,computeSha512:true,maxDownloadBytes:ref.size,timeoutMs:180000,
    allowUrlFn:value=>value===url,maxRedirects:0,
  });
  if (response?.status!==200) {
    const status=Number.isInteger(response?.status) && response.status>=100 && response.status<600 ? response.status : 0;
    throw Object.assign(Error('Official download rejected'),{code:'HTTP_'+status});
  }
  if (regular(file)?.size!==ref.size) throw Object.assign(Error('Missing or truncated installer'),{code:'SHORT_FILE'});
  const asset=validateTransfer(ref,response,await crc32c(file));
  verifyInstaller(file,asset,checkSignature);
  return {file,asset};
}

module.exports={releases,referenceUrl,validateTransfer,crc32c,downloadReference};
