'use strict';
const builder = require('./hakimi-builder');
const feed = builder.DEFAULT_OFFICIAL_FEED_URL;
const manifest = new URL('latest-x64-win.yml',feed).href;
const maxAssetBytes = 2*1024*1024*1024;

function allowed(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.hash &&
      [new URL(feed).hostname,'storage.googleapis.com','dl.google.com'].includes(u.hostname);
  } catch { return false; }
}
function checkAsset(asset) {
  if (typeof asset?.version!=='string' || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(asset.version)) throw Error('官方清单版本无效');
  if (typeof asset.sha512!=='string' || !/^[A-Za-z0-9+/]{86}==$/.test(asset.sha512) ||
      Buffer.from(asset.sha512,'base64').toString('base64')!==asset.sha512) throw Error('缺少有效 SHA-512');
  if (!Number.isSafeInteger(asset.size) || asset.size<0 || asset.size>maxAssetBytes) throw Error('安装包大小无效');
  return asset;
}
function parse(text) {
  return select(builder.parseLatestMacYml(text));
}
function select(data) {
  const files = [...(data.files || []),{url:data.path,sha512:data.sha512}];
  const candidates = files.filter(f=>{
    if (typeof f.url!=='string' || !f.url) return false;
    try {
      const filename = decodeURIComponent(new URL(f.url,feed).pathname);
      return /\.exe$/i.test(filename) && !/(?:arm64|aarch64|ia32|win32-x86\b|x86-32|i386)/i.test(filename);
    } catch { return false; }
  });
  const asset = candidates.find(f=>/(?:x64|amd64)/i.test(f.url)) || candidates[0];
  if (!asset) throw Error('清单无 Windows x64 安装包');
  const url = new URL(asset.url,feed).href;
  if (!allowed(url)) throw Error('官方安装包来源未经允许');
  const sha512 = asset.sha512 || (asset.url === data.path && data.sha512);
  return checkAsset({version:data.version,url,sha512,size:asset.size??0});
}
async function latest(request=builder.defaultHttpRequest,{currentVersion='',requireDownload=false}={}) {
  const versionPattern=/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
  if (typeof currentVersion!=='string' || (currentVersion && !versionPattern.test(currentVersion))) {
    throw Error('当前版本无效');
  }
  const read=async includeVersion=>{
    const headers=includeVersion ? {'x-app-version':currentVersion} : {};
    const response=await request(manifest,{headers,allowUrlFn:allowed,maxBytes:256*1024,timeoutMs:30000});
    if (response.status!==200 || response.truncated) throw Error('官方清单 HTTP '+response.status);
    const data=builder.parseLatestMacYml(response.text);
    if (!versionPattern.test(data.version)) throw Error('官方清单版本无效');
    return data;
  };
  const conditional=Boolean(currentVersion && !requireDownload);
  let data=await read(conditional);
  if (conditional && !data.files.length && !data.path && !data.sha512) {
    if (builder.compareSemver(data.version,currentVersion)<=0) {
      // A version-only response can settle a check but never authorize a download.
      return {version:data.version,upToDate:true,url:'',sha512:'',size:0};
    }
    data=await read(false);
  }
  const asset=select(data);
  if (currentVersion) asset.upToDate=builder.compareSemver(asset.version,currentVersion)<=0;
  return asset;
}
async function download(asset,file,onDownloadProgress,request=builder.defaultHttpRequest) {
  checkAsset(asset);
  if (!allowed(asset.url)) throw Error('官方安装包来源未经允许');
  const response = await request(asset.url,{
    allowUrlFn:allowed,timeoutMs:180000,destFilePath:file,computeSha512:true,
    maxDownloadBytes:asset.size || maxAssetBytes,onDownloadProgress,
  });
  if (response.status !== 200 || (asset.size && asset.size !== response.bytes) ||
      asset.sha512 !== response.sha512 || await builder.computeFileSha512Base64(file) !== asset.sha512) {
    throw Error('安装包大小或 SHA-512 校验失败');
  }
}
module.exports = {parse,latest,download,allowed,checkAsset};
