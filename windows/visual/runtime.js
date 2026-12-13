'use strict';
// Loaded only for the synthetic renderer comparison on GitHub's Windows VM.
// Every scene gets a new browser context. No user profile or application
// endpoint is involved, and the only permitted origin is the fixture server.
const {chromium}=require('playwright-core');
const {setTimeout:delay}=require('node:timers/promises');
const fs=require('node:fs');
const path=require('node:path');
const {imageRecord}=require('../layout-evidence');

async function open(edge,flags,environment) {
  if (process.env.GITHUB_ACTIONS!=='true' || process.env.RUNNER_ENVIRONMENT!=='github-hosted' ||
      process.env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi' || process.env.HK_PUBLIC!=='true' ||
      process.env.GITHUB_REF_NAME!=='windows-parity' || process.platform!=='win32') throw Error('Hosted comparison only');
  let browser;
  try {
    // Use the installed stable Edge channel's launch defaults, including
    // Playwright's private temporary profile and browser communication pipe.
    if (!fs.existsSync(edge)) throw Error('ENOENT');
    browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,
      args:flags,
      env:environment,timeout:30000});
  } catch (error) {
    const message=String(error?.message || '');
    const failures=[
      [/timeout/i,'EDGE_TIMEOUT'],[/executable doesn't exist|ENOENT/i,'EDGE_MISSING'],
      [/EPERM|EACCES|access denied/i,'EDGE_ACCESS'],[/unknown option|unexpected argument|expected string/i,'EDGE_OPTIONS'],
      [/invalid environment|env\[|env:|env\./i,'EDGE_ENVIRONMENT'],
      [/browser .*not found|distribution|install msedge/i,'EDGE_CHANNEL'],
      [/ECONNRESET|EPIPE|connection closed|protocol error/i,'EDGE_PIPE'],
      [/closed|exitCode/i,'EDGE_EARLY_EXIT'],[/sandbox/i,'EDGE_SANDBOX']
    ];
    const code=failures.find(([re])=>re.test(message))?.[1] || 'EDGE_LAUNCH';
    const exit=/exitCode=(-?\d{1,12})/.exec(message)?.[1];
    console.error('Hosted Edge:',code,exit || 'no exit status');
    throw Object.assign(Error('Hosted browser launch failed'),{code});
  }
  return {
    version:browser.version(),
    close:()=>browser.close(),
    async capture({item,variant,origin,key,dest,name,onFrame}) {
      if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !/^[a-f0-9-]{36}$/.test(key)) throw Error('Bad fixture address');
      const context=await browser.newContext({viewport:{width:1440,height:960},deviceScaleFactor:item.scale,
        locale:'zh-CN',timezoneId:'UTC',serviceWorkers:'block',acceptDownloads:false});
      try {
        await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
        const page=await context.newPage();
        page.setDefaultTimeout(12000);
        await page.goto(origin+'/frame/'+key,{waitUntil:'load'});
        const frame=page.frames().find(candidate=>candidate.url()===origin+'/c/'+key);
        if (!frame) throw Error('Missing fixture frame');
        await frame.waitForFunction(()=>typeof window.hakimiFixtureSample==='function');
        const series=[];
        const start=performance.now();
        for (let index=0;index<4;index++) {
          if (index) await delay(175);
          const metrics=await frame.evaluate(()=>window.hakimiFixtureSample());
          const stem=index?name+'-stable-'+index:name;
          const bytes=await page.screenshot({type:'png',scale:'device',animations:'allow',caret:'initial'});
          const sample={variant,index,elapsedMs:Math.round(performance.now()-start),metrics,
            captured:true,image:imageRecord(bytes)};
          fs.writeFileSync(path.join(dest,stem+'.png'),bytes);
          fs.writeFileSync(path.join(dest,stem+'.json'),JSON.stringify(sample,null,2));
          const observation={sample,bytes};
          series.push(observation);
          onFrame?.(observation);
        }
        return {...series[0],series};
      } finally {await context.close();}
    }
  };
}
module.exports={open};
