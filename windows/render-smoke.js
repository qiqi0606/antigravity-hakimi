'use strict';
// Real Chromium layout with a synthetic host and synthetic counters, never an account.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {spawn} = require('node:child_process');
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32') throw Error('Windows runner only');
const edge = [process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean)
  .map(base => path.join(base,'Microsoft/Edge/Application/msedge.exe')).find(p => fs.existsSync(p));
if (!edge) throw Error('Missing Edge');
const markup = `<!doctype html><meta charset="utf-8">
<style>body{margin:0;font:14px Segoe UI}nav{width:240px;height:90vh;display:flex;flex-direction:column}
footer button{width:210px;height:30px}.title{height:40px;display:flex}#trigger{position:fixed;left:340px;bottom:35px}</style>
<div class="@container/titlebar flex items-center title"></div>
<nav role="navigation"><div>Fixture</div><div style="flex:1"></div><footer><button>设置</button></footer></nav>
<button id="trigger" data-testid="model-selector-trigger">Gemini 4 Neon (High)</button>
<script src="/meter-core.js"></script><script src="/meter-renderer.js"></script>
<script>
try {
  const api = globalThis.__AGContextMeter;
  const read = remainingFraction => {
    api.applyTokenHistoryPayload({summary:{grandTotalTokens:1000},dailyMap:{},
      rawPlanStatus:{status:'identified',modelQuotaGroups:[{displayName:'Gemini Models',
        buckets:[{window:'weekly',remainingFraction, resetTime:new Date(Date.now()+86400000).toISOString()},
          {window:'5h',remainingFraction:.12,resetTime:new Date(Date.now()+3600000).toISOString()}]}]}});
    api.renderModelQuotaForTest(true);
    return api.getModelQuotaStateForTest();
  };
  const before = read(.62);
  const after = read(.47);
  const meter = document.getElementById('ag-context-meter');
  const card = document.getElementById('ag-model-quota-host');
  const visible = node => node && !node.hidden && node.getBoundingClientRect().width > 0 &&
    node.getBoundingClientRect().height > 0 && getComputedStyle(node).visibility !== 'hidden';
  const ok = visible(meter) && visible(card) && card.nextElementSibling?.tagName === 'FOOTER' &&
    before.progressValue === 38 && after.progressValue === 53 && after.cardVisible;
  document.title = ok ? 'PASS-38-53' : 'FAIL-' + [visible(meter),visible(card),before.progressValue,after.progressValue,after.dock].join('-');
} catch(e) { document.title = 'ERROR-' + e.message; }
</script>`;
const server = http.createServer((req,res) => {
  if (req.url === '/') { res.setHeader('Content-Type','text/html; charset=utf-8'); return res.end(markup); }
  if (['/meter-core.js','/meter-renderer.js'].includes(req.url)) {
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    return res.end(fs.readFileSync(path.join(__dirname,'../payload/dist',req.url.slice(1))));
  }
  res.writeHead(404).end();
});
server.listen(0,'127.0.0.1',async () => {
  try {
    for (const scale of [1,1.5]) {
      const profile = fs.mkdtempSync(path.join(os.tmpdir(),'hakimi-edge-'));
      const shot = path.resolve('artifacts/verify/ci/fixture-'+scale+'.png');
      const args = ['--headless','--no-first-run','--disable-extensions','--user-data-dir='+profile,
        '--window-size=1440,960','--force-device-scale-factor='+scale,'--virtual-time-budget=1500',
        '--dump-dom','--screenshot='+shot,'http://127.0.0.1:'+server.address().port+'/'];
      let dom = '';
      const code = await new Promise((resolve,reject) => {
        const child = spawn(edge,args,{windowsHide:true,timeout:45000,stdio:['ignore','pipe','inherit']});
        child.stdout.setEncoding('utf8');
        child.stdout.on('data',s => {dom+=s;});
        child.once('error',reject);
        child.once('close',resolve);
      });
      const result = dom.match(/<title>(.*?)<\/title>/)?.[1];
      console.log({scale,code,result});
      if (result !== 'PASS-38-53' || code !== 0 || !fs.existsSync(shot)) process.exitCode = 1;
    }
  } finally { server.close(); }
});
