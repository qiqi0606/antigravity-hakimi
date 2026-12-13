'use strict';
// Headless Edge, synthetic host, no official client or sign-in data.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {randomUUID} = require('node:crypto');
const {spawn} = require('node:child_process');
const {temporary} = require('./official');
const {captures,imageRecord,validCapture}=require('./layout-evidence');
if (process.env.GITHUB_ACTIONS!=='true' || process.platform!=='win32' || process.env.HK_PUBLIC!=='true' ||
    process.env.RUNNER_ENVIRONMENT!=='github-hosted' || process.env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi') {
  throw Error('Windows hosted runner only');
}
const edge=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean)
  .map(base=>path.join(base,'Microsoft/Edge/Application/msedge.exe')).find(p=>fs.existsSync(p));
if (!edge) throw Error('Missing Edge');
const {samples}=require('./cycle-samples');
const markup=scene=>`<!doctype html><html lang="zh-CN" data-scene="${scene}"><head><meta charset="utf-8">
<title>Windows fixture · synthetic counters</title>
<style>body{margin:0;font:14px Segoe UI;color:#ebebef;background:#222329}
nav{width:248px;height:calc(100vh - 54px);display:flex;flex-direction:column;padding:0 8px;background:#1b1c22}
button{color:inherit;background:#383946;border:1px solid #474850;border-radius:5px;padding:7px}
footer button{width:244px;height:36px}.title{height:40px;display:flex;align-items:center;background:#1b1c22}
#trigger{position:fixed;left:340px;bottom:35px}</style></head><body>
<div class="@container/titlebar flex items-center title"><span>Windows · 模拟页面</span><div style="flex:1"></div><div class="shrink-0"></div></div>
<nav role="navigation"><div>离线夹具 · 额度数据为模拟值</div><div style="flex:1"></div><footer><button>设置</button></footer></nav>
<button id="trigger" data-testid="model-selector-trigger">Gemini 4 Neon (High)</button>
<script src="/localization.js"></script><script src="/meter-core.js"></script>
${scene==='session'?'<script src="/session-fixture.js"></script>':''}<script src="/meter-renderer.js"></script>
<script id="cycle-samples" type="application/json">${JSON.stringify(samples()).replace(/</g,'\\u003c')}</script>
${scene==='session'?'':'<script src="/fixture.js"></script>'}</body></html>`;
let key,result,scene;
const server=http.createServer((req,res)=>{
  const host='127.0.0.1:'+server.address().port;
  if (req.method!=='GET' || req.headers.host!==host || req.url.length>4096) return res.writeHead(400).end();
  res.setHeader('Cache-Control','no-store');
  if (req.url==='/'+key) {
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end(markup(scene));
  }
  if (req.url==='/localization.js') {
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    const base=path.join(__dirname,'../payload/dist/i18n');
    const dict=JSON.parse(fs.readFileSync(path.join(base,'zh-CN.json'),'utf8'));
    return res.end('window.__AGY_I18N_DATA__='+JSON.stringify(dict)+';\n'+
      fs.readFileSync(path.join(base,'i18n-runtime.js'),'utf8'));
  }
  const probe=scene==='session'?'/session-fixture.js':'/fixture.js';
  if (['/meter-core.js','/meter-renderer.js',probe].includes(req.url)) {
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    const base=req.url===probe?__dirname:path.join(__dirname,'../payload/dist');
    return res.end(fs.readFileSync(path.join(base,req.url.slice(1))));
  }
  if (req.url.startsWith('/fixture-result/'+key+'?') && !result) {
    try {
      const parsed=JSON.parse(new URL(req.url,'http://'+host).searchParams.get('data'));
      const {checks,metrics}=parsed;
      if (metrics.scene===scene && Object.entries(checks).every(([k,v])=>/^[a-zA-Z]{1,24}$/.test(k) && typeof v==='boolean')) {
        const timeline=Array.isArray(metrics.timeline) && metrics.timeline.length===4 &&
          metrics.timeline.every(row=>Array.isArray(row) && row.length===6 &&
            row.every(value=>value===null || Number.isSafeInteger(value))) ? metrics.timeline : null;
        result={checks,scene,scale:Number(metrics.scale),before:Number(metrics.before),after:Number(metrics.after),
          ...(scene==='session'?{timeline}:{}),
          failure:['type','reference','other'].includes(metrics.failure)?metrics.failure:null};
      }
    } catch {}
    return res.writeHead(204).end();
  }
  return res.writeHead(404).end();
});
async function capture({scale,scene:kind,base}) {
  scene=kind;
  key=randomUUID();
  result=null;
  const profile=temporary(os.tmpdir(),'hakimi-edge-');
  const folder=path.resolve('artifacts/verify/ci');
  const shot=path.join(folder,base+'.png');
  const args=['--headless','--no-first-run','--disable-extensions','--disable-background-networking','--no-default-browser-check',
    '--user-data-dir='+profile.dir,'--window-size=1440,960','--force-device-scale-factor='+scale,'--virtual-time-budget='+(kind==='session'?16000:7000),
    '--screenshot='+shot,'http://127.0.0.1:'+server.address().port+'/'+key];
  try {
    const code=await new Promise((resolve,reject)=>{
      const child=spawn(edge,args,{windowsHide:true,timeout:50000,stdio:'ignore'});
      child.once('error',reject);
      child.once('close',resolve);
    });
    const png=fs.existsSync(shot) ? fs.readFileSync(shot) : null;
    const evidence={synthetic:true,scene,code,requestedScale:scale,result,screenshot:imageRecord(png)};
    evidence.ok=validCapture(evidence,{scale,scene:kind});
    fs.writeFileSync(path.join(folder,base+'.json'),JSON.stringify(evidence,null,2));
    console.log(JSON.stringify(evidence));
    if (!evidence.ok) process.exitCode=1;
  } finally { profile.remove(); }
}
server.listen(0,'127.0.0.1',async()=>{
  try {
    for (const item of captures) {
      try {await capture(item);}
      catch (error) {console.error('Edge fixture',item.scene,item.scale,error.code||error.name);process.exitCode=1;}
    }
  } finally {server.close();}
});
