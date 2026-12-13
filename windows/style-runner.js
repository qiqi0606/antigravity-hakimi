'use strict';
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const http=require('node:http');
const {execFileSync,spawn}=require('node:child_process');
const {createHash,randomUUID}=require('node:crypto');
const {pin,assets,matrix,compare,validMeasurement}=require('./style-evidence');
const {imageRecord}=require('./layout-evidence');
const {temporary}=require('./official');
const env=process.env;
if (process.platform!=='win32' || process.arch!=='x64' || env.GITHUB_ACTIONS!=='true' ||
    env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi' || env.HK_PUBLIC!=='true' ||
    env.RUNNER_ENVIRONMENT!=='github-hosted' || env.GITHUB_REF_NAME!=='windows-parity' ||
    !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA)) throw Error('Hosted Windows visual checks only');
const base=path.resolve(__dirname,'..');
const platformOnly=process.argv[2]==='platform';
const dest=path.join(base,'artifacts/verify',platformOnly?'platform':'styles');
fs.mkdirSync(dest,{recursive:true});
const edge=[env['ProgramFiles(x86)'],env.ProgramFiles].filter(Boolean)
  .map(dir=>path.join(dir,'Microsoft/Edge/Application/msedge.exe')).find(file=>fs.existsSync(file));
if (platformOnly && !edge) throw Error('Edge unavailable');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sources={};
const resources={};
for (const variant of ['upstream','windows']) {
  const files={};
  sources[variant]={};
  for (const [name,oid] of Object.entries(assets)) {
    const file='payload/dist/'+name;
    const bytes=variant==='upstream' ? execFileSync('git',['cat-file','blob',pin+':'+file],
      {cwd:base,windowsHide:true,maxBuffer:8*1024*1024,timeout:15000}) : fs.readFileSync(path.join(base,file));
    const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if (variant==='upstream' && blob!==oid) throw Error('Invalid reference '+name);
    sources[variant][name]={blob,sha256:sha(bytes)};
    files[name]=bytes;
  }
  resources[variant]=new Map([
    ['localization.js','window.__AGY_I18N_DATA__='+JSON.stringify(JSON.parse(files['i18n/zh-CN.json']))+';\n'+files['i18n/i18n-runtime.js']],
    ['meter-core.js',files['meter-core.js']],['meter-renderer.js',files['meter-renderer.js']],
    ['style-page.js',fs.readFileSync(path.join(__dirname,'style-page.js'))],
    ...(platformOnly?[['style-platform.js',fs.readFileSync(path.join(__dirname,'style-platform.js'))]]:[]),
  ]);
}
const input=JSON.parse(fs.readFileSync(path.join(base,'artifacts/verify/ci/commands.json'),'utf8'));
if (input.commit!==env.GITHUB_SHA || input.rendererBuilt!==true || input.rendererCurrent!==true ||
    input.rendererSha256!==sources.windows['meter-renderer.js'].sha256) throw Error('Unmatched Windows renderer');
function markup({scene,theme,control}) {
  const background=theme==='light'?'#f7f7f8':'#222329';
  const foreground=theme==='light'?'#25262c':'#ebebef';
  const surface=theme==='light'?'#ececf0':'#1b1c22';
  return '<!doctype html><html lang="zh-CN" data-scene="'+scene+'" data-theme="'+theme+'" data-control="'+(control||'')+'"><head><meta charset="utf-8">'+
    '<title>哈基米 · 离线界面对照</title><style>body{margin:0;font:14px Segoe UI;background:'+background+';color:'+foreground+'}'+
    // Isolate the mock sidebar and footer so an animated widget does not
    // change their raster layer. No rule targets the measured shadow trees.
    'nav,footer{will-change:transform}nav{width:248px;height:calc(100vh - 54px);display:flex;flex-direction:column;padding:0 8px;background:'+surface+'}'+
    'button{color:inherit;background:transparent;border:1px solid #85859055;border-radius:5px;padding:7px}'+
    'footer button{width:244px;height:36px}.title{height:40px;display:flex;align-items:center;padding-left:16px;background:'+surface+'}'+
    '#trigger{position:fixed;left:340px;bottom:35px}nav span{margin:14px 8px;color:#888892}</style></head>'+
    '<body class="theme-'+theme+'"><div class="@container/titlebar flex items-center title"><span>哈基米</span>'+
    '<div style="flex:1"></div><div class="shrink-0"></div></div><nav role="navigation"><span>离线界面对照 · 模拟数据</span>'+
    '<div style="flex:1"></div><footer><button>设置</button></footer></nav>'+
    '<button id="trigger" data-testid="model-selector-trigger">Gemini 4 Neon (High)</button>'+
    ['localization.js','meter-core.js',...(platformOnly?['style-platform.js']:[]),'style-page.js','meter-renderer.js'].map(name=>'<script src="/'+name+'"></script>').join('')+
    '</body></html>';
}
// Avoid GPU and compositor scheduling differences between independent,
// disposable Edge processes. Both sources use the same rendering path.
const rasterFlags=['--disable-gpu','--force-color-profile=srgb'];
if (platformOnly) rasterFlags.push('--run-all-compositor-stages-before-draw');
const childEnv={};
const allowed=new Set(('PATH PATHEXT SYSTEMROOT SYSTEMDRIVE WINDIR COMSPEC PROGRAMFILES PROGRAMFILES(X86) PROGRAMW6432 '+
  'COMMONPROGRAMFILES COMMONPROGRAMFILES(X86) COMMONPROGRAMW6432 PROGRAMDATA USERNAME PROCESSOR_ARCHITECTURE NUMBER_OF_PROCESSORS PUBLIC').split(' '));
for (const [name,value] of Object.entries(env)) if (allowed.has(name.toUpperCase())) childEnv[name]=value;
let visual;
async function render(item,variant,onFrame) {
  const key=randomUUID();
  const name=item.base+'-'+variant;
  const output=path.join(dest,name+'.png');
  const profile=temporary(os.tmpdir(),'hakimi-visual-');
  const local=path.join(profile.dir,'local'),roaming=path.join(profile.dir,'roaming');
  fs.mkdirSync(local);fs.mkdirSync(roaming);
  let metrics=null;
  const server=http.createServer((req,res)=>{
    const origin='http://127.0.0.1:'+server.address().port;
    if ('http://'+req.headers.host!==origin) return res.writeHead(403).end();
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    // Edge reserves space for browser chrome during page load, then resizes
    // to the screenshot bounds. Keep CSS dimensions fixed through both steps.
    if (req.method==='GET' && req.url==='/frame/'+key) {
      res.setHeader('Content-Security-Policy',"default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'");
      return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(
        '<!doctype html><style>body{margin:0;overflow:hidden}iframe{display:block;border:0;width:1440px;height:960px}</style>'+
        '<iframe title="Offline UI comparison" src="/c/'+key+'"></iframe>');
    }
    if (req.method==='GET' && req.url==='/c/'+key) {
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self'");
      return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(markup(item));
    }
    if (req.method==='GET' && resources[variant].has(req.url.slice(1))) {
      return res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(resources[variant].get(req.url.slice(1)));
    }
    if (req.method==='POST' && req.headers.origin===origin && req.url==='/measure/'+key && !metrics) {
      let body='';
      req.setEncoding('utf8');
      req.on('data',chunk=>{body+=chunk;if (body.length>65536) req.destroy();});
      req.once('end',()=>{
        try {metrics=JSON.parse(body);res.writeHead(204).end();}
        catch {res.writeHead(400).end();}
      });
      return;
    }
    res.writeHead(404).end();
  });
  try {
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
    if (!platformOnly) return await visual.capture({item,variant,origin:'http://127.0.0.1:'+server.address().port,key,dest,name,onFrame});
    const args=['--headless',...rasterFlags,'--no-first-run','--disable-extensions','--disable-background-networking','--no-default-browser-check',
      '--user-data-dir='+path.join(profile.dir,'edge'),'--window-size=1440,960','--force-device-scale-factor='+item.scale,
      '--virtual-time-budget='+(platformOnly?8500:4600),'--screenshot='+output,'http://127.0.0.1:'+server.address().port+'/frame/'+key];
    const exit=await new Promise((resolve,reject)=>{
      const child=spawn(edge,args,{cwd:profile.dir,stdio:'ignore',timeout:45000,windowsHide:true,env:{...childEnv,
        USERPROFILE:profile.dir,HOME:profile.dir,TEMP:profile.dir,TMP:profile.dir,LOCALAPPDATA:local,APPDATA:roaming}});
      child.once('error',reject);
      child.once('close',resolve);
    });
    const bytes=fs.existsSync(output)?fs.readFileSync(output):null;
    const sample={variant,exit,metrics,image:imageRecord(bytes)};
    fs.writeFileSync(path.join(dest,name+'.json'),JSON.stringify(sample,null,2));
    return {sample,bytes};
  } finally {server.close();profile.remove();}
}
async function platformChecks() {
  const rows=[];
  for (const scale of [1,1.5,2]) for (const theme of ['dark','light']) {
    const item={scene:'platform',scale,theme,base:'platform-'+theme+'-'+scale};
    try {
      const {sample}=await render(item,'windows');
      const m=sample.metrics;
      rows.push({...item,passed:validMeasurement(sample,item),sha256:sample.image?.sha256,
        controls:m?.controls,failedChecks:m?.failedChecks,navColor:m?.navColor,accountColor:m?.accountColor,failure:m?.failure});
    } catch(error) {
      rows.push({...item,passed:false,failure:error.code||error.name});
    }
    console.log(item.base,rows.at(-1).passed,rows.at(-1).failure||'');
  }
  const distinct=[1,1.5,2].every(scale=>['navColor','accountColor'].every(key=>
    new Set(rows.filter(row=>row.scale===scale && row.passed).map(row=>row[key])).size===2));
  const passed=rows.filter(row=>row.passed).length;
  const report={synthetic:true,host:'Windows Edge',revision:env.GITHUB_SHA,rasterFlags,sources:sources.windows,
    expected:6,passed,distinct,rows};
  fs.writeFileSync(path.join(dest,'platform.json'),JSON.stringify(report,null,2));
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY,
    '## Windows 标签与只读账号面板\n合成环境 '+passed+' / 6，深浅配色可区分 '+distinct+'。没有使用登录信息或操作真实账号。\n');
  if (!distinct || passed!==6) process.exitCode=1;
}
async function compareMatrix() {
  const {fixedSeries}=require('./style-evidence');
  const rows=[];
  function save() {
    const report={baseline:pin,revision:env.GITHUB_SHA,synthetic:true,host:'Windows Chromium',browserVersion:visual.version,
      rasterFlags,sources,expected:matrix.length,observed:rows.filter(row=>row.valid).length,
      initialMatches:rows.filter(row=>row.initial?.passed).length,stableMatches:rows.filter(row=>row.series?.stable).length,
      passed:rows.filter(row=>row.passed).length,platformLabels:rows.filter(row=>row.platformLabel).length,rows};
    fs.writeFileSync(path.join(dest,'comparison.json'),JSON.stringify(report,null,2));
    return report;
  }
  async function measure(item) {
    const result={...item,valid:false,passed:false,platformLabel:false,issues:[],frames:{upstream:[],windows:[]}};
    rows.push(result);
    const first={};
    function observe(variant,{sample,bytes}) {
      result.frames[variant].push({index:sample.index,elapsedMs:sample.elapsedMs,
        valid:validMeasurement(sample,item),sha256:sample.image?.sha256,failure:sample.metrics?.failure});
      if (sample.index===0 && variant!=='control') first[variant]={sample,bytes};
      if (!result.initial && first.upstream && first.windows) {
        const a=first.upstream,b=first.windows;
        const initial=compare(item,a.sample,b.sample,a.bytes,b.bytes);
        Object.assign(result,{initial,valid:initial.valid,parts:initial.parts,delta:initial.delta,
          upstream:a.sample.image?.sha256,windows:b.sample.image?.sha256,
          issues:[a.sample,b.sample].map(x=>x.metrics?.failure||(!x.metrics?'no measurement':null))});
      }
      save();
    }
    try {
      const pair=await Promise.allSettled(['upstream','windows'].map(v=>render(item,v,x=>observe(v,x))));
      for (const [index,outcome] of pair.entries()) {
        if (outcome.status==='rejected') result.issues.push((index?'windows':'upstream')+' '+outcome.reason?.name);
      }
      const failed=pair.find(outcome=>outcome.status==='rejected');
      if (failed) throw failed.reason;
      const [a,b]=pair.map(outcome=>outcome.value);
      result.series=fixedSeries(item,a,b);
      result.passed=result.series.exact;
      if (result.series.labels) {
        const control={...item,base:item.base+'-label-control',control:'label'};
        result.frames.control=[];
        const c=await render(control,'upstream',x=>observe('control',x));
        const checks=fixedSeries(item,c,b);
        result.sameLabel={...checks,sha256:c.sample.image?.sha256,
          passed:checks.exact && c.series.every((x,i)=>x.sample.metrics?.cli?.text===b.series[i].sample.metrics?.cli?.text)};
        result.platformLabel=result.sameLabel.passed;
      }
    } catch (error) {
      result.reason=error.code||error.name;
      result.passed=false;
      result.platformLabel=false;
    }
    save();
    console.log(item.base,result.valid,result.delta?.changed,result.passed,result.platformLabel,
      result.parts?.join(','),result.issues.join('/'),result.reason||'');
  }
  // Limit concurrent work to two pairs on the hosted four-core Windows VM.
  for (let i=0;i<matrix.length;i+=2) await Promise.all(matrix.slice(i,i+2).map(measure));
  const report=save();
  const md=['## 同一 Windows Chromium 环境下的上游与 Windows 渲染对照',
    '固定上游 '+pin+'，使用合成数据。每页固定采集四次，核对整张 PNG 和可见控件的位置、尺寸、样式，另查各自的相邻画面。首次差异不会由后续结果覆盖。',
    '首次完全匹配 '+report.initialMatches+' / '+matrix.length+'，后三次完全匹配 '+report.stableMatches+' / '+matrix.length+'，四次和连续性均匹配 '+report.passed+' / '+matrix.length+'。',
    '仅 CLI 标题文字不同且同文案对照完全匹配 '+report.platformLabels+'，单列为平台差异。未验证 macOS 原生字体、真实登录和桌面宿主。','',
    '| 场景 | 首次有效 | 四次各自不同像素 | 四次及连续性一致 | 说明 |','|---|---|---|---|---|',
    ...rows.map(r=>'| '+r.base+' | '+(r.valid?'是':'未核实')+' | '+
      (r.series?.observations.map(row=>row.delta?.changed??'未比较').join(' / ')||'未比较')+' | '+(r.passed?'是':'否')+
      ' | '+(r.platformLabel?'仅 CLI 平台文案':r.reason||r.parts?.join(', ')||r.issues.filter(Boolean).join(', ')||'—')+' |'),''];
  fs.writeFileSync(path.join(dest,'comparison.md'),md.join('\n'));
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY,md.join('\n'));
  if (report.passed+report.platformLabels!==matrix.length) process.exitCode=1;
}
async function main() {
  if (platformOnly) return await platformChecks();
  // Keep a diagnostic even if the dependency or browser cannot initialize.
  // Never retain raw exception text, launch arguments or environment values.
  const startup={baseline:pin,revision:env.GITHUB_SHA,synthetic:true,expected:matrix.length,
    observed:0,passed:0,platformLabels:0,rows:[],stage:'prepare'};
  function phase(stage) {
    startup.stage=stage;
    fs.writeFileSync(path.join(dest,'comparison.json'),JSON.stringify(startup,null,2));
    fs.writeFileSync(path.join(dest,'comparison.md'),'合成画面对照尚未完成，当前步骤为 '+stage+'。\n');
    console.log('Visual observation:',stage);
  }
  phase('prepare');
  const profile=temporary(os.tmpdir(),'hakimi-measurements-');
  try {
    const local=path.join(profile.dir,'local'),roaming=path.join(profile.dir,'roaming');
    fs.mkdirSync(local);
    fs.mkdirSync(roaming);
    phase('runtime');
    console.log('Visual runtime',process.version,require('./visual/node_modules/playwright-core/package.json').version);
    const {open}=require('./visual/runtime');
    phase('launch');
    visual=await open(rasterFlags,{...childEnv,USERPROFILE:profile.dir,
      HOME:profile.dir,TEMP:profile.dir,TMP:profile.dir,LOCALAPPDATA:local,APPDATA:roaming});
    phase('capture');
    await compareMatrix();
  } finally {
    try {await visual?.close();} finally {profile.remove();}
  }
}
main().catch(error=>{
  // Only fixed project file names and line numbers may reach the public log.
  const points=String(error.stack || '').match(/(?:style-runner|runtime|official|windows-state|browserType|chromium|registry)\.js:\d+:\d+/g);
  console.error(error.code||error.name,points?.slice(0,5).join(',')||'');
  process.exitCode=1;
});
