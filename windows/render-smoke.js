'use strict';
// Headless Edge, synthetic host, no official client or sign-in data.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {randomUUID} = require('node:crypto');
const {spawn} = require('node:child_process');
const {temporary} = require('./official');
if (process.env.GITHUB_ACTIONS!=='true' || process.platform!=='win32' || process.env.HK_PUBLIC!=='true' ||
    process.env.RUNNER_ENVIRONMENT!=='github-hosted' || process.env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi') {
  throw Error('Windows hosted runner only');
}
const edge=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean)
  .map(base=>path.join(base,'Microsoft/Edge/Application/msedge.exe')).find(p=>fs.existsSync(p));
if (!edge) throw Error('Missing Edge');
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
<script src="/localization.js"></script><script src="/meter-core.js"></script><script src="/meter-renderer.js"></script>
<script src="/fixture.js"></script></body></html>`;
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
  if (['/meter-core.js','/meter-renderer.js','/fixture.js'].includes(req.url)) {
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    const base=req.url==='/fixture.js'?__dirname:path.join(__dirname,'../payload/dist');
    return res.end(fs.readFileSync(path.join(base,req.url.slice(1))));
  }
  if (req.url.startsWith('/fixture-result/'+key+'?') && !result) {
    try {
      const parsed=JSON.parse(new URL(req.url,'http://'+host).searchParams.get('data'));
      const {checks,metrics}=parsed;
      if (metrics.scene===scene && Object.entries(checks).every(([k,v])=>/^[a-zA-Z]{1,24}$/.test(k) && typeof v==='boolean')) {
        result={checks,scene,scale:Number(metrics.scale),before:Number(metrics.before),after:Number(metrics.after),
          failure:['type','reference','other'].includes(metrics.failure)?metrics.failure:null};
      }
    } catch {}
    return res.writeHead(204).end();
  }
  return res.writeHead(404).end();
});
async function capture(scale,kind) {
  scene=kind;
  key=randomUUID();
  result=null;
  const profile=temporary(os.tmpdir(),'hakimi-edge-');
  const folder=path.resolve('artifacts/verify/ci');
  const base='fixture-'+(scene==='menu'?'menu-':'')+scale;
  const shot=path.join(folder,base+'.png');
  const args=['--headless','--no-first-run','--disable-extensions','--disable-background-networking','--no-default-browser-check',
    '--user-data-dir='+profile.dir,'--window-size=1440,960','--force-device-scale-factor='+scale,'--virtual-time-budget=3500',
    '--screenshot='+shot,'http://127.0.0.1:'+server.address().port+'/'+key];
  try {
    const code=await new Promise((resolve,reject)=>{
      const child=spawn(edge,args,{windowsHide:true,timeout:50000,stdio:'ignore'});
      child.once('error',reject);
      child.once('close',resolve);
    });
    const png=fs.existsSync(shot) ? fs.readFileSync(shot) : null;
    const screenshot=png && png.length>32 && png.readUInt32BE(0)===0x89504e47 ?
      {width:png.readUInt32BE(16),height:png.readUInt32BE(20)} : null;
    const ok=Boolean(code===0 && screenshot && result?.checks.completed && result.scale===scale &&
      result.checks.forkLabels && result.checks.forkEvents && result.checks.forkCode &&
      result.checks.forkHit && result.checks.forkScene && result.scene===kind &&
      result.before===38 && result.after===53 && Object.values(result.checks).every(Boolean));
    const evidence={synthetic:true,scene,code,requestedScale:scale,result,screenshot,ok};
    fs.writeFileSync(path.join(folder,base+'.json'),JSON.stringify(evidence,null,2));
    console.log(JSON.stringify(evidence));
    if (!ok) process.exitCode=1;
  } finally { profile.remove(); }
}
server.listen(0,'127.0.0.1',async()=>{
  try {
    for (const scale of [1,1.5,2]) for (const kind of ['dashboard','menu']) {
      try {await capture(scale,kind);}
      catch (error) {console.error('Edge fixture',kind,scale,error.code||error.name);process.exitCode=1;}
    }
  } finally {server.close();}
});
