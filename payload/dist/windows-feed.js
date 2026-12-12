'use strict';
const builder = require('./hakimi-builder');
const feed = builder.DEFAULT_OFFICIAL_FEED_URL;
const manifest = new URL('latest-x64-win.yml',feed).href;
function allowed(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      [new URL(feed).hostname,'storage.googleapis.com','dl.google.com'].includes(u.hostname);
  } catch { return false; }
}
function parse(text) {
  const data = builder.parseLatestMacYml(text);
  if (!/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(data.version)) throw Error('官方清单版本无效');
  const files = [...(data.files || []),{url:data.path,sha512:data.sha512}];
  const asset = files.find(f => /\.exe(?:$|\?)/i.test(f.url || '') && !/arm64|ia32/i.test(f.url));
  if (!asset) throw Error('清单无 Windows x64 安装包');
  const url = new URL(asset.url,feed).href;
  if (!allowed(url)) throw Error('官方安装包来源未经允许');
  const sha512 = asset.sha512 || (asset.url === data.path && data.sha512);
  if (!/^[A-Za-z0-9+/]{86}==$/.test(sha512)) throw Error('缺少 SHA-512');
  return {version:data.version,url,sha512,size:Number(asset.size)||0};
}
async function latest() {
  const response = await builder.defaultHttpRequest(manifest,{allowUrlFn:allowed});
  if (response.status !== 200) throw Error('官方清单 HTTP '+response.status);
  return parse(response.text);
}
async function download(asset,file) {
  const response = await builder.defaultHttpRequest(asset.url,{
    allowUrlFn:allowed,timeoutMs:180000,destFilePath:file,computeSha512:true,
  });
  if (response.status !== 200 || (asset.size && asset.size !== response.bytes) ||
      asset.sha512 !== response.sha512 || await builder.computeFileSha512Base64(file) !== asset.sha512) {
    throw Error('安装包大小或 SHA-512 校验失败');
  }
}
module.exports = {parse,latest,download,allowed};
