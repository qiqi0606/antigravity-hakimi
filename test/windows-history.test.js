'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {initialize,historySources}=require('../payload/dist/windows-profile');
const collector=require('../payload/dist/meter-collector');

test('Windows reads current user CLI usage only, rejects redirected transcripts and preserves CLI files',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'历史 统计 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const home=path.join(root,'家 目录');
    const source=path.join(home,'.gemini','antigravity-cli');
    const redirected=path.join(root,'other');
    const env={LOCALAPPDATA:root,USERPROFILE:home,AG_CLI_DIR:redirected};
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},env);
    const {agDir,agCliDir}=historySources();
    assert.equal(agCliDir,source);
    const at=new Date().toISOString();
    const day=collector.formatLocalDateKey(new Date(at));
    const record=(callId,amount)=>JSON.stringify({created_at:at,input_tokens:amount,output_tokens:2,
      cache_read_tokens:3,model:'fixture',callId,text:'NOT_IN_USAGE_ARCHIVES'})+'\n';
    const write=(file,text)=>{
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,text);
      return file;
    };
    const cli=write(path.join(source,'brain','会话','transcript.jsonl'),record('cli-1',10));
    write(path.join(agDir,'brain','app','.system_generated','logs','transcript.jsonl'),record('desktop-1',20));
    const diverted=write(path.join(redirected,'brain','second','transcript.jsonl'),record('unrelated',500));
    write(path.join(redirected,'logs','transcript.jsonl'),record('bad-log',200));
    write(path.join(redirected,'other.db'),'unrelated');
    write(path.join(source,'conversations','valid.pb'),'metadata only');
    write(path.join(source,'conversations','valid.db-wal'),'ignored');
    fs.symlinkSync(path.dirname(diverted),path.join(source,'brain','link'),'junction');
    const fast=path.join(source,'brain','fast');
    fs.mkdirSync(fast);
    fs.symlinkSync(redirected,path.join(fast,'.system_generated'),'junction');
    fs.linkSync(diverted,path.join(fast,'transcript.jsonl'));
    fs.linkSync(path.join(redirected,'other.db'),path.join(source,'conversations','linked.db'));
    const before=fs.readFileSync(cli);
    const collect=()=>collector.collectTokenHistoryAsync({agDir,agCliDir:redirected,force:true,userStatus:null});
    const first=await collect();
    assert.equal(first.sources.cli.conversationsCount,1);
    assert.equal(first.sources.cli.transcriptsCount,1);
    assert.equal(first.dailyMapBySource.cli[day].total,15);
    assert.equal(first.dailyMapBySource.desktop[day].total,25);
    assert.equal(first.summary.grandTotalTokens,40);
    assert.deepEqual(fs.readFileSync(cli),before);
    assert.deepEqual(fs.readdirSync(source).sort(),['brain','conversations']);
    assert.ok(!JSON.stringify(first).includes('NOT_IN_USAGE_ARCHIVES'));
    fs.appendFileSync(cli,record('cli-2',15));
    const updated=await collect();
    assert.equal(updated.dailyMapBySource.cli[day].total,35);
    assert.equal(updated.summary.grandTotalTokens,60);
    assert.equal((await collect()).summary.grandTotalTokens,60);
    for (const version of ['v1','v2']) {
      const archive=fs.readFileSync(path.join(agDir,'token_usage_archive_'+version+'.json'),'utf8');
      assert.ok(!archive.includes('NOT_IN_USAGE_ARCHIVES'));
    }
  });

test('Windows settings, cycle and archive writers leave outside files, linked backups and junctions unchanged',
  {skip:process.platform!=='win32'},t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'资料 安全 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{USERPROFILE:root,LOCALAPPDATA:root});
    const {agDir}=historySources();
    const {safeWriteJsonSync,safeReadJsonSync,copyStorageFileSync}=require('../payload/dist/meter-storage');
    const other=path.join(root,'other');
    fs.mkdirSync(other);
    const sentinel=path.join(other,'file.json');
    fs.writeFileSync(sentinel,'{"keep":true}');
    assert.equal(safeWriteJsonSync(sentinel,{}).ok,false);
    assert.equal(safeReadJsonSync(sentinel,null).ok,false);
    const target=path.join(agDir,'custom_plan_v1.json');
    const bak=path.join(agDir,'custom_plan_v1.bak.json');
    assert.equal(safeWriteJsonSync(target,{ok:1}).ok,true);
    fs.linkSync(sentinel,bak);
    assert.throws(()=>copyStorageFileSync(target,bak));
    fs.writeFileSync(target,'{');
    const read=safeReadJsonSync(target,null,{backupPath:bak});
    assert.equal(read.ok,false);
    assert.equal(read.data,null);
    for (const name of ['quota_cycles_v1.json','token_usage_archive_v2.json']) {
      const file=path.join(agDir,name);
      fs.linkSync(sentinel,file);
      assert.equal(safeReadJsonSync(file).ok,false);
      assert.equal(safeWriteJsonSync(file,{}).phase,'validate_target');
    }
    fs.renameSync(agDir,agDir+'-saved');
    fs.symlinkSync(other,agDir,'junction');
    assert.equal(safeWriteJsonSync(target,{}).ok,false);
    assert.equal(fs.existsSync(path.join(other,'custom_plan_v1.json')),false);
    assert.equal(fs.readFileSync(sentinel,'utf8'),'{"keep":true}');
  });

test('Windows counts existing desktop usage read-only and merges mirrored transcripts without guessing an account',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'双目录 记录 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const home=path.join(root,'用户 甲');
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:home});
    const roots=historySources();
    const {agDir,agDesktopDir}=roots;
    assert.equal(agDesktopDir,path.join(home,'.gemini','antigravity'));
    const put=(base,name,contents)=>{
      const file=path.join(base,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,contents);
      return file;
    };
    const at=new Date().toISOString();
    const line=(input_tokens,callId)=>JSON.stringify({created_at:at,input_tokens,callId,
      model:'Gemini 4 Neon (High)',text:'sensitive fixture content'})+'\n';
    const mirrored='brain/session-A/transcript.jsonl';
    put(agDir,mirrored,line(12)+line(15,'desktop-r1'));
    put(roots.agRuntimeDir,mirrored,line(12)+line(15,'desktop-r1'));
    put(roots.agRuntimeDir,'conversations/same.pb','metadata');
    put(agDir,'conversations/same.pb','metadata');
    put(agDesktopDir,'conversations/SAME.pb','metadata');
    put(agDesktopDir,'conversations/older.db','metadata');
    put(agDesktopDir,'conversations/older.db-shm','ignored');
    const original=put(agDesktopDir,mirrored,line(12)+line(15,'desktop-r1')+line(7,'desktop-r2'));
    const old=put(agDesktopDir,'brain/session-B/.system_generated/logs/transcript.jsonl',line(20,'desktop-r3'));
    const unrelated=put(root,'unrelated/transcript.jsonl',line(600,'must-not-count'));
    fs.symlinkSync(path.dirname(unrelated),path.join(agDesktopDir,'brain','redirect'),'junction');
    const archive=put(agDesktopDir,'token_usage_archive_v2.json','existing unrelated data');
    const unchanged=[original,old,archive].map(file=>[file,fs.readFileSync(file,'utf8')]);
    const scan=()=>collector.collectTokenHistoryAsync({agDir,force:true,userStatus:{email:'now@example.invalid'}});
    const report=await scan();
    assert.equal(report.summary.grandTotalTokens,54);
    assert.equal(report.summary.totalConversations,2);
    assert.equal(report.sources.desktop.conversationsCount,2);
    assert.equal(report.sources.desktop.transcriptsCount,2);
    assert.equal((await scan()).summary.grandTotalTokens,54);
    for (const [file,content] of unchanged) assert.equal(fs.readFileSync(file,'utf8'),content);
    assert.deepEqual(fs.readdirSync(agDesktopDir).sort(),['brain','conversations','token_usage_archive_v2.json']);
    const calls=Object.values(collector.loadPricingLedger(agDir).calls);
    assert.equal(calls.length,4);
    assert.ok(calls.every(call=>call.requiresAccountMatch===true && !call.accountEmail));
    assert.ok(calls.every(call=>!call.callId.includes(root)));
    assert.ok(!JSON.stringify(calls).includes('sensitive fixture content'));
    assert.throws(()=>require('../payload/dist/windows-profile').transcriptName(unrelated,'desktop',roots),/Unknown/);
    fs.appendFileSync(old,line(3,'desktop-r4'));
    assert.equal((await scan()).summary.grandTotalTokens,57);
  });

test('Windows unknown historical ownership is excluded from even the initial single-account quota cycle',()=>{
  const {reconcileAccountQuotaCycles,buildQuotaCycleSummary}=require('../payload/dist/meter-quota-cycle');
  const email='current@example.invalid',start=Date.parse('2026-12-01T00:00:00Z');
  const store={version:'1.0.0',updatedAt:'',accounts:{}};
  const groups=remainingFraction=>[{displayName:'Gemini Models',
    buckets:[{window:'weekly',remainingFraction,resetTime:'2026-12-08T00:00:00Z'}]}];
  reconcileAccountQuotaCycles(store,email,groups(1),{now:start,multiAccountDetected:false,calls:[]});
  const group=()=>store.accounts[email].groups['gemini-models'];
  assert.equal(group().allowUnassignedLegacy,true);
  const historical={callId:'older-1',source:'desktop',model:'Gemini 4 Neon (High)',inputTokens:7200,
    outputTokens:1100,cacheReadTokens:150,timestamp:start+60000,requiresAccountMatch:true};
  const calls=[historical,{...historical,callId:'other',accountEmail:'another@example.invalid'}];
  reconcileAccountQuotaCycles(store,email,groups(.95),{now:start+120000,calls});
  assert.equal(group().observedLocalDrop,0);
  const summarize=()=>buildQuotaCycleSummary({accountEmail:email,tierName:'Pro',quotaGroups:groups(.95),
    calls,store,now:start+120000}).groups[0];
  assert.equal(summarize().inputTokens,0);
  calls.push({...historical,callId:'matched',accountEmail:email});
  assert.equal(summarize().inputTokens,7200);
});

test('Windows excludes both local installation IDs from synced and live SSH totals, including cache refresh',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'共享 统计 '));
    const saved=process.env.AG_DIR;
    t.after(()=>{
      if (saved===undefined) delete process.env.AG_DIR; else process.env.AG_DIR=saved;
      fs.rmSync(root,{recursive:true,force:true});
    });
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir,agDesktopDir}=historySources();
    process.env.AG_DIR=agDir;
    fs.mkdirSync(agDesktopDir,{recursive:true});
    const marker=path.join(agDesktopDir,'installation_id');
    fs.writeFileSync(path.join(agDir,'installation_id'),'managed\n');
    fs.writeFileSync(marker,' original \n');
    const now=Date.now();
    const day=collector.formatLocalDateKey(new Date(now));
    function sync(id,n) {
      const result=collector.upsertRemoteHostTokenUsage({
        hostId:'ssh-'+id,installationId:id,syncedAt:new Date(now-5000).toISOString(),
        desktop:{conversationsCount:1,transcriptsCount:1,dailyMap:{
          [day]:{total:n,input:n,output:0,cache:0,steps:1}
        }},cli:{conversationsCount:0,transcriptsCount:0,dailyMap:{}}
      });
      assert.equal(result.ok,true);
    }
    sync('managed',500);
    sync('original',300);
    sync('remote',10);
    collector.recordModelCalls(['managed','original','remote'].map(id=>({
      callId:'live-'+id,remoteHostId:'ssh-'+id,cascadeId:'session-'+id,source:'ssh',
      status:'final',inputTokens:3,outputTokens:2,cacheReadTokens:0,timestamp:now
    })),{agDir});
    function check(report,total) {
      assert.deepEqual(report.sources.ssh.hosts.map(h=>h.hostId),['ssh-remote']);
      assert.equal(report.dailyMapBySource.ssh[day].total,total);
      assert.equal(report.summary.grandTotalTokens,total);
    }
    const scan=()=>collector.collectTokenHistoryAsync({force:true,userStatus:null});
    check(await scan(),15);
    sync('remote',22);
    check(collector.collectTokenHistory(),27);
    check(await scan(),27);
    assert.equal(fs.readFileSync(marker,'utf8'),' original \n');
    fs.linkSync(marker,path.join(root,'second-marker'));
    const linked=await scan();
    assert.ok(linked.sources.ssh.hosts.some(h=>h.hostId==='ssh-original'));
    assert.equal(linked.sources.ssh.hosts.some(h=>h.hostId==='ssh-managed'),false);
  });

test('Windows history and initial route hydration never confer account ownership in either order',
  {skip:process.platform!=='win32'},t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'历史 归属 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir}=historySources();
    const email='current@example.invalid';
    const original=Date.parse('2026-01-01T11:00:00Z');
    const base={source:'desktop',cascadeId:'same',status:'final',inputTokens:8,outputTokens:4,totalTokens:12};
    const transcript={...base,created_at:new Date(original).toISOString(),timestamp:original,requiresAccountMatch:true};
    const live={...base,timestamp:original+900000};
    const backfill={...live,isHydratedBackfill:true,email,accountEmail:email,outputTokens:8,totalTokens:16};
    const record=(callId,...entries)=>{
      for (const entry of entries) assert.equal(collector.recordModelCalls([{...entry,callId}],{agDir,accountEmail:email}).ok,true);
      return collector.loadPricingLedger(agDir).calls[callId];
    };
    const checkUnknown=entry=>{
      assert.equal(entry.accountEmail,undefined);
      assert.equal(entry.email,undefined);
      assert.equal(entry.requiresAccountMatch,true);
    };
    checkUnknown(record('only-backfill',backfill));
    for (const [id,first,second] of [['first',transcript,backfill],['second',backfill,transcript]]) {
      const unknown=record(id,first,second);
      checkUnknown(unknown);
      assert.equal(unknown.timestamp,original);
      assert.equal(unknown.isHydratedBackfill,undefined);
      checkUnknown(record(id,{...live,source:'ssh',remoteHostId:'remote'}));
      checkUnknown(record(id,{...live,cascadeId:'different'}));
      checkUnknown(record(id,{...live,source:'cli'}));
      const verified=record(id,live,backfill);
      assert.equal(verified.accountEmail,email);
      assert.equal(verified.timestamp,original);
      assert.equal(verified.isHydratedBackfill,undefined);
    }
    const higher={...live,outputTokens:12,totalTokens:20};
    for (const entry of [record('earlier',higher,transcript),record('later',transcript,higher)]) {
      assert.equal(entry.accountEmail,email);
      assert.equal(entry.timestamp,original);
      assert.equal(entry.totalTokens,20);
    }
    const lower=record('more',transcript,{...live,outputTokens:2,totalTokens:10});
    assert.equal(lower.accountEmail,email);
    assert.equal(lower.totalTokens,12);

    const {parseGeneratorCall}=require('../payload/dist/meter-core');
    const parsed=(inputTokens,cacheReadTokens)=>parseGeneratorCall({
      created_at:new Date(original+60000).toISOString(),
      chatModel:{modelDisplayName:'Gemini 4 Neon (High)',finishReason:'STOP',
        usage:{responseId:'same-response',inputTokens,outputTokens:4,cacheReadTokens}}
    },'same','desktop');
    const smaller=parsed(8,0),larger=parsed(15,5);
    assert.equal(smaller.totalTokens,undefined);
    const highHistory={...transcript,inputTokens:15,cacheReadTokens:5,cacheTokens:5,totalTokens:24};
    for (const item of [
      record('high-history-first',highHistory,smaller),
      record('high-history-last',smaller,highHistory),
      record('high-live-first',larger,transcript),
      record('high-live-last',transcript,larger),
      record('cache-correction',transcript,parsed(15,0),larger)
    ]) {
      assert.equal(item.accountEmail,email);
      assert.equal(item.timestamp,original);
      assert.equal(item.totalTokens,24);
      assert.deepEqual([item.inputTokens,item.outputTokens,item.cacheTokens,item.cacheReadTokens],[15,4,5,5]);
    }
  });

test('Windows cycle ownership requires nearby live evidence, including for a shared SSH home',()=>{
  const {deduplicateCycleCalls}=require('../payload/dist/meter-quota-cycle');
  const start=Date.parse('2026-12-05T00:00:00Z');
  const email='current@example.invalid';
  const common={source:'desktop',cascadeId:'one',modelExactId:'g1',status:'final',
    inputTokens:120,outputTokens:40,cacheReadTokens:2};
  const history={...common,requiresAccountMatch:true,timestamp:start,
    callId:'/desktop/brain/one/transcript.jsonl#2'};
  const live={...common,callId:'real',timestamp:start+2000,accountEmail:email};
  for (const variant of [
    {isHydratedBackfill:true},{requiresAccountMatch:true},{accountEmail:''},
    {timestamp:undefined,updatedAt:start+10},{timestamp:start+300001},{timestamp:start-300001},
    {source:'ssh',remoteHostId:'unrelated'},{source:'cli'},{status:'streaming'},{modelExactId:'g2'}
  ]) {
    const entries=deduplicateCycleCalls([history,{...live,...variant}]);
    assert.equal(entries.length,2);
    assert.equal(entries[0].accountEmail,undefined);
  }
  for (const receipt of [live,{...live,source:'ssh',remoteHostId:'home',sharedLocalDesktop:true}]) {
    const merged=deduplicateCycleCalls([receipt,history]);
    assert.equal(merged.length,1);
    assert.equal(merged[0].accountEmail,email);
    assert.equal(merged[0].timestamp,start);
  }
  const legacy=deduplicateCycleCalls([{...history,requiresAccountMatch:undefined},{...live,timestamp:start+500000}]);
  assert.equal(legacy.length,1);
  assert.equal(legacy[0].timestamp,start);
});

test('Windows mirrored desktop usage chooses one corrected measurement and keeps divergent anonymous events',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'镜像 校准 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir,agDesktopDir}=historySources();
    const stamp=new Date();
    const day=collector.formatLocalDateKey(stamp);
    const line=(n,responseId,text)=>JSON.stringify({responseId,input_tokens:n,created_at:stamp.toISOString(),
      model:'Gemini 4 Neon (High)',text})+'\n';
    const create=(base,n,other,text)=>{
      const parent=path.join(base,'brain','same');
      fs.mkdirSync(parent,{recursive:true});
      const file=path.join(parent,'transcript.jsonl');
      fs.writeFileSync(file,line(n,'correction')+line(5,null,text)+line(other)+'null\n'+line(-2,'invalid'));
      return file;
    };
    const managed=create(agDir,12,7,'IGNORE_THIS_BODY');
    const desktop=create(agDesktopDir,20,9,'IGNORE_OTHER_BODY');
    const check=async amount=>{
      const report=await collector.collectTokenHistoryAsync({agDir,force:true,userStatus:null});
      const data=report.dailyMapBySource.desktop[day];
      assert.equal(data.total,amount+5+7+9);
      assert.equal(data.steps,4);
      assert.equal(report.summary.grandTotalTokens,data.total);
      assert.equal(report.sources.desktop.transcriptsCount,1);
      const ledger=collector.loadPricingLedger(agDir).calls;
      assert.equal(Object.keys(ledger).length,4);
      assert.equal(ledger.correction.inputTokens,amount);
      assert.equal(Object.keys(ledger).filter(k=>k.includes('transcript.jsonl#')).length,3);
      assert.ok(!JSON.stringify(ledger).includes('IGNORE_'));
      assert.ok(!JSON.stringify(ledger).includes(root));
    };
    await check(20);
    // On coarse clocks a same-size V2 replacement can share an mtime with
    // the old index while V1 is new. Do not count the first correction twice.
    const v1=path.join(agDir,'token_usage_archive_v1.json');
    const v2=path.join(agDir,'token_usage_archive_v2.json');
    const fixed=new Date('2026-01-01T00:00:00Z');
    fs.utimesSync(v2,fixed,fixed);
    await check(20);
    fs.utimesSync(v2,fixed,fixed);
    fs.appendFileSync(managed,line(24,'correction'));
    await check(24);
    fs.utimesSync(v2,fixed,fixed);
    fs.utimesSync(v1,new Date('2026-01-02T00:00:00Z'),new Date('2026-01-02T00:00:00Z'));
    fs.appendFileSync(desktop,line(28,'correction'));
    await check(28);
    await check(28);
    // Real scan output has a label and sometimes a family key, no modelExactId.
    const anonymous=Object.values(collector.loadPricingLedger(agDir).calls).find(c=>c.inputTokens===5);
    assert.equal(anonymous.modelExactId,undefined);
    const {parseGeneratorCall}=require('../payload/dist/meter-core');
    const {deduplicateCycleCalls}=require('../payload/dist/meter-quota-cycle');
    const merge=modelDisplayName=>{
      const receipt=parseGeneratorCall({created_at:new Date(stamp.getTime()+2000).toISOString(),
        chatModel:{modelDisplayName,finishReason:'STOP',usage:{responseId:'live',inputTokens:5}}},'same','desktop');
      return deduplicateCycleCalls([anonymous,{...receipt,accountEmail:'current@example.invalid'}]);
    };
    for (const label of ['Gemini 4 Argon (High)','Gemini 4 Neon (Low)','Claude Opus']) {
      const distinct=merge(label);
      assert.equal(distinct.length,2);
      assert.equal(distinct[0].accountEmail,undefined);
    }
    assert.equal(merge('Gemini 4 Neon (High)').length,1);
  });

test('Windows records exact SSH response IDs separately unless the installation and desktop transcript agree',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'共享 响应 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir,agDesktopDir}=historySources();
    const folder=path.join(agDesktopDir,'brain','conversation');
    fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(path.join(agDesktopDir,'installation_id'),'home-installation\n');
    const file=path.join(folder,'transcript.jsonl');
    const start=Date.parse('2026-12-01T11:00:00Z');
    const email='live@example.invalid';
    const model='Gemini 4 Neon (High)';
    const {parseGeneratorCall}=require('../payload/dist/meter-core');
    const scan=()=>collector.collectTokenHistoryAsync({agDir,force:true,userStatus:null});
    for (const hostId of ['shared','unrelated']) {
      assert.ok(collector.upsertRemoteHostTokenUsage({
        hostId,installationId:hostId==='shared'?'home-installation':'other-installation',
        syncedAt:new Date(start-1000).toISOString(),desktop:{dailyMap:{}},cli:{dailyMap:{}}
      },agDir).ok);
    }
    for (const order of ['live','history']) {
      for (const hostId of ['shared','unrelated']) {
        const responseId=hostId+'-'+order;
        const receipt=parseGeneratorCall({created_at:new Date(start+2000).toISOString(),
          chatModel:{modelDisplayName:model,finishReason:'STOP',usage:{responseId,inputTokens:8,outputTokens:4}}
        },'conversation','ssh');
        const live=()=>assert.equal(collector.recordModelCalls([receipt],{agDir,remoteHostId:hostId,accountEmail:email}).ok,true);
        if (order==='live') live();
        fs.appendFileSync(file,JSON.stringify({created_at:new Date(start).toISOString(),
          chatModel:{modelDisplayName:model,usage:{responseId,inputTokens:20,outputTokens:4}}})+'\n');
        await scan();
        if (order==='history') live();
        const calls=Object.values(collector.loadPricingLedger(agDir).calls).filter(c=>c.callId===responseId);
        const desktop=calls.find(c=>c.source==='desktop');
        assert.equal(desktop.timestamp,start);
        assert.equal(desktop.totalTokens,24);
        assert.equal(desktop.remoteHostId,undefined);
        if (hostId==='shared') {
          assert.equal(calls.length,1);
          assert.equal(desktop.accountEmail,email);
        } else {
          assert.equal(calls.length,2);
          assert.equal(desktop.accountEmail,undefined);
          const remote=calls.find(c=>c.remoteHostId===hostId);
          assert.equal(remote.timestamp,start+2000);
          assert.equal(remote.totalTokens,12);
          assert.equal(remote.accountEmail,email);
        }
      }
    }

    // The first SSH sync can arrive after both receipts. Before confirmation,
    // only the actual SSH call is assigned. After confirmation, use one local
    // server measurement without copying the account into the original files.
    const late='late@example.invalid';
    const responseId='late-receipt';
    fs.appendFileSync(file,JSON.stringify({responseId,model,created_at:new Date(start).toISOString(),
      input_tokens:20,output_tokens:4})+'\n');
    await scan();
    const receipt=parseGeneratorCall({created_at:new Date(start+2000).toISOString(),
      chatModel:{modelDisplayName:model,finishReason:'STOP',usage:{responseId,inputTokens:8,outputTokens:4}}
    },'conversation','ssh');
    assert.ok(collector.recordModelCalls([receipt],{agDir,remoteHostId:'late',accountEmail:late}).ok);
    const cycle=require('../payload/dist/meter-quota-cycle');
    const quotaGroups=[{displayName:'Gemini Models',buckets:[{
      window:'weekly',remainingFraction:1,resetTime:'2026-12-08T11:00:00Z'
    }]}];
    const state=cycle.loadQuotaCycleStore(agDir);
    cycle.reconcileAccountQuotaCycles(state,late,quotaGroups,{now:start-1000,multiAccountDetected:true,calls:[]});
    assert.ok(cycle.saveQuotaCycleStore(state,agDir).ok);
    const summary=()=>collector.saveQuotaCycleConfig({groups:{'gemini-models':{warnThresholdPct:50}}},
      {agDir,accountEmail:late,quotaGroups,now:start+5000}).summary.groups[0];
    assert.equal(summary().bySource.ssh.totalTokens,12);
    assert.ok(collector.upsertRemoteHostTokenUsage({hostId:'late',installationId:'home-installation',
      syncedAt:new Date(start+3000).toISOString(),desktop:{dailyMap:{}},cli:{dailyMap:{}}},agDir).ok);
    const merged=summary();
    assert.equal(merged.bySource.desktop.totalTokens,24);
    assert.equal(merged.bySource.ssh.totalTokens,0);
    assert.equal(merged.inputTokens,20);
    assert.equal(fs.readFileSync(file,'utf8').includes(late),false);
  });

test('Windows corrects a response across days once and recovers a stale V1 file without consuming unrelated history',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'跨日 归档 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir,agDesktopDir,agCliDir}=historySources();
    const v1=path.join(agDir,'token_usage_archive_v1.json');
    const v2=path.join(agDir,'token_usage_archive_v2.json');
    const first=new Date(2026,10,30,12),second=new Date(2026,11,1,12);
    const a=collector.formatLocalDateKey(first),b=collector.formatLocalDateKey(second);
    const put=(base,date,input_tokens,responseId)=>{
      const folder=path.join(base,'brain','one');
      fs.mkdirSync(folder,{recursive:true});
      const file=path.join(folder,'transcript.jsonl');
      fs.writeFileSync(file,JSON.stringify({created_at:date.toISOString(),input_tokens,responseId,
        model:'Gemini 4 Neon (High)',text:'never-archive-this'})+'\n');
      return file;
    };
    // V1 contains a desktop 12, CLI 6 and an old unallocated 5.
    fs.writeFileSync(v1,JSON.stringify({dailyMap:{[a]:{total:23,input:23,output:0,cache:0,steps:3}}}));
    put(agDir,first,12,'identified-correction');
    put(agCliDir,first,6,'cli-receipt');
    const scan=instance=>instance.collectTokenHistoryAsync({agDir,force:true,userStatus:null});
    assert.equal((await scan(collector)).summary.grandTotalTokens,23);
    const priorV1=fs.readFileSync(v1);
    const newer=put(agDesktopDir,second,20,'identified-correction');
    const check=async instance=>{
      const report=await scan(instance);
      assert.equal(report.summary.grandTotalTokens,31);
      assert.equal(report.dailyMap[a].total,11);
      assert.equal(report.dailyMap[b].total,20);
      assert.equal(report.dailyMapBySource.cli[a].total,6);
      assert.equal(report.dailyMapBySource.legacyUnallocated[a].total,5);
      assert.equal(report.dailyMapBySource.desktop[a],undefined);
      assert.equal(report.dailyMapBySource.desktop[b].total,20);
      assert.equal(JSON.parse(fs.readFileSync(v1,'utf8')).dailyMap[a].total,11);
      const index=JSON.parse(fs.readFileSync(v2,'utf8')).windowsDesktopUsage;
      assert.equal(Object.keys(index.receipts).length,1);
      assert.ok(!JSON.stringify(index).includes('identified-correction'));
      assert.ok(!JSON.stringify(index).includes('never-archive-this'));
    };
    await check(collector);
    // Restore exactly the old V1 image to represent interruption between writes.
    fs.writeFileSync(v1,priorV1);
    const file=require.resolve('../payload/dist/meter-collector');
    const original=require.cache[file];
    t.after(()=>{require.cache[file]=original;});
    delete require.cache[file];
    const cold=require(file);
    await check(cold);
    await check(cold);
    fs.renameSync(newer,newer+'.archived');
    await check(cold);
  });

test('Windows same-day desktop correction preserves the CLI and unallocated V1 residual on cold reload',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'同日 归档 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir,agDesktopDir,agCliDir}=historySources();
    const at=new Date(2026,10,30,12);
    const day=collector.formatLocalDateKey(at);
    const put=(dir,responseId,input_tokens)=>{
      const folder=path.join(dir,'brain','one');
      fs.mkdirSync(folder,{recursive:true});
      fs.writeFileSync(path.join(folder,'transcript.jsonl'),JSON.stringify({
        responseId,input_tokens,model:'Gemini 4 Neon (High)',created_at:at.toISOString()
      })+'\n');
    };
    const v1=path.join(agDir,'token_usage_archive_v1.json');
    fs.writeFileSync(v1,JSON.stringify({dailyMap:{[day]:{total:23,input:23,output:0,cache:0,steps:3}}}));
    put(agDir,'desktop-id',12);
    put(agCliDir,'cli-id',6);
    const check=async (instance,expected)=>{
      const row=await instance.collectTokenHistoryAsync({agDir,force:true,userStatus:null});
      assert.equal(row.dailyMapBySource.desktop[day].total,expected);
      assert.equal(row.dailyMapBySource.cli[day].total,6);
      assert.equal(row.dailyMapBySource.legacyUnallocated[day].total,5);
      assert.equal(row.summary.grandTotalTokens,expected+11);
      assert.equal(row.summary.totalSteps,3);
      assert.equal(JSON.parse(fs.readFileSync(v1,'utf8')).dailyMap[day].total,expected+11);
    };
    await check(collector,12);
    put(agDesktopDir,'desktop-id',20);
    await check(collector,20);
    const entry=require.resolve('../payload/dist/meter-collector');
    const original=require.cache[entry];
    t.after(()=>{require.cache[entry]=original;});
    delete require.cache[entry];
    await check(require(entry),20);
  });

test('Windows anonymous mirrored rows retain distinct products and effort from generator metadata',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'模型 分叉 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir,agDesktopDir}=historySources();
    const at=new Date().toISOString();
    const line=(modelDisplayName,effort)=>JSON.stringify({created_at:at,
      chatModel:{modelDisplayName,effort,usage:{inputTokens:8,outputTokens:4}}})+'\n';
    const put=(dir,body)=>{
      const folder=path.join(dir,'brain','same');
      fs.mkdirSync(folder,{recursive:true});
      fs.writeFileSync(path.join(folder,'transcript.jsonl'),body);
    };
    const high=line('Gemini 4 Neon (High)');
    put(agDir,high+high+high);
    put(agDesktopDir,line('Gemini 4 Neon','low')+line('Gemini 4 Neon','high')+line('Claude Opus','high'));
    const report=await collector.collectTokenHistoryAsync({agDir,force:true,userStatus:null});
    assert.equal(report.summary.grandTotalTokens,60);
    assert.equal(report.summary.totalSteps,5);
    const calls=Object.values(collector.loadPricingLedger(agDir).calls);
    assert.equal(calls.length,5);
    assert.equal(calls.filter(entry=>entry.model==='Claude Opus').length,1);
    assert.equal(calls.filter(entry=>entry.effort?.toLowerCase()==='low').length,1);
    assert.equal(calls.filter(entry=>entry.effort?.toLowerCase()==='high').length,4);
  });

test('Windows keeps indexed same-day siblings while one log is temporarily missing before a cross-day correction',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'暂缺 归档 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir}=historySources();
    const a=new Date(2026,10,30,12),b=new Date(2026,11,1,12);
    const dayA=collector.formatLocalDateKey(a),dayB=collector.formatLocalDateKey(b);
    function put(id,date,input_tokens) {
      const parent=path.join(agDir,'brain',id);
      fs.mkdirSync(parent,{recursive:true});
      const file=path.join(parent,'transcript.jsonl');
      fs.writeFileSync(file,JSON.stringify({responseId:id,created_at:date.toISOString(),input_tokens})+'\n');
      return file;
    }
    const file=put('moved',a,12);
    put('unchanged',a,6);
    const entry=require.resolve('../payload/dist/meter-collector');
    const original=require.cache[entry];
    t.after(()=>{require.cache[entry]=original;});
    const scan=async (expectedA,expectedB)=>{
      delete require.cache[entry];
      const row=await require(entry).collectTokenHistoryAsync({agDir,force:true,userStatus:null});
      assert.equal(row.summary.grandTotalTokens,expectedA+expectedB);
      assert.equal(row.dailyMapBySource.desktop[dayA].total,expectedA);
      assert.equal(row.dailyMapBySource.desktop[dayB]?.total || 0,expectedB);
      assert.deepEqual(row.dailyMapBySource.legacyUnallocated,{});
      assert.equal(row.summary.totalSteps,2);
    };
    await scan(18,0);
    fs.renameSync(file,file+'.archived');
    await scan(18,0);
    await scan(18,0);
    put('moved',b,20);
    await scan(6,20);
    await scan(6,20);
  });

test('Windows live SSH aliases count a receipt once before and after syncing and during the quota cycle',
  {skip:process.platform!=='win32'},async t=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'同机 别名 '));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    initialize({setPath(){},setAppLogsPath(){},setAppUserModelId(){}},{LOCALAPPDATA:root,USERPROFILE:root});
    const {agDir}=historySources();
    const start=Date.parse('2026-12-01T11:00:00Z');
    const day=collector.formatLocalDateKey(new Date(start));
    const email='current@example.invalid';
    const quotaGroups=[{displayName:'Gemini Models',buckets:[{
      window:'weekly',remainingFraction:1,resetTime:'2026-12-08T11:00:00Z'
    }]}];
    const cycle=require('../payload/dist/meter-quota-cycle');
    const store=cycle.loadQuotaCycleStore(agDir);
    cycle.reconcileAccountQuotaCycles(store,email,quotaGroups,{now:start-1000,multiAccountDetected:true,calls:[]});
    assert.ok(cycle.saveQuotaCycleStore(store,agDir).ok);
    const sync=(hostId,installationId,ms,amount=0)=>assert.ok(collector.upsertRemoteHostTokenUsage({
      hostId,installationId,syncedAt:new Date(start+ms).toISOString(),desktop:{dailyMap:amount?{
        [day]:{total:amount,input:8,output:4,cache:amount-12,steps:1}
      }:{}},cli:{dailyMap:{}}
    },agDir).ok);
    const put=(hostId,cacheReadTokens=0)=>{
      const receipt=require('../payload/dist/meter-core').parseGeneratorCall({
        created_at:new Date(start+2000).toISOString(),chatModel:{modelDisplayName:'Gemini 4 Neon (High)',
          finishReason:'STOP',usage:{responseId:'same',inputTokens:8,outputTokens:4,cacheReadTokens}}
      },'conversation','ssh');
      assert.ok(collector.recordModelCalls([receipt],{agDir,remoteHostId:hostId,accountEmail:email}).ok);
    };
    const check=async (total,steps)=>{
      const report=await collector.collectTokenHistoryAsync({agDir,force:true,userStatus:null});
      assert.equal(report.dailyMapBySource.ssh[day].total,total);
      assert.equal(report.dailyMapBySource.ssh[day].input,8*steps);
      assert.equal(report.dailyMapBySource.ssh[day].cache,total-12*steps);
      assert.equal(report.summary.grandTotalTokens,total);
      const share=collector.saveQuotaCycleConfig({groups:{'gemini-models':{warnThresholdPct:50}}},
        {agDir,accountEmail:email,quotaGroups,now:start+10000}).summary.groups[0].bySource.ssh;
      assert.equal(share.totalTokens,total);
      assert.equal(share.callsCount,steps);
    };
    sync('alpha','shared',0);
    sync('beta','shared',1);
    put('alpha');
    put('beta');
    await check(12,1);
    put('alpha',5);
    await check(17,1);
    sync('beta','shared',5000,17);
    await check(17,1);
    sync('other','different',0);
    put('other');
    put('unidentified');
    await check(41,3);
  });

test('Windows matches raw, catalog and label-only receipts across one shared installation without joining distinct IDs',()=>{
  const core=require('../payload/dist/meter-core');
  const usage=require('../payload/dist/windows-usage');
  const {callInput}=require('../payload/dist/windows-preferences');
  const modelId='gemini-4-neon-high', label='Gemini 4 Neon (High)';
  const catalog=[{modelId,label,modelOrAlias:{model:'MODEL_NEON_HIGH'}}];
  const row=fields=>({created_at:'2026-12-01T11:00:00Z',chatModel:{
    modelDisplayName:label,finishReason:'STOP',usage:{inputTokens:8,outputTokens:4,responseId:'response'},...fields
  }});
  const live=(host,fields,configs=[])=>{
    const event=core.parseGeneratorCall(row(fields),'same','ssh',{cascadeModelConfigs:configs,windowsModelIdentity:true});
    return {...callInput([event],true)[0],remoteHostId:host,accountEmail:'active@example.invalid'};
  };
  const scanned=usage.transcriptModel(row({modelId}));
  const local={model:scanned.model,...scanned.metadata,source:'desktop',status:'final',callId:'response',
    desktopTranscript:true,cascadeId:'same',inputTokens:9,outputTokens:4,created_at:'2026-12-01T10:59:58Z'};
  const raw=live('one',{modelId});
  const resolved=live('two',{modelId},catalog);
  const fallback=live('three',{});
  assert.equal(raw.modelExactId,modelId);
  assert.equal(resolved.modelExactId,'model_neon_high');
  assert.equal(resolved.modelSourceId,modelId);
  assert.equal(fallback.modelIdFromLabel,true);
  for (const sample of [raw,resolved,fallback,live('four',{modelId,modelOrAlias:catalog[0].modelOrAlias},catalog)]) {
    const merged=usage.mergeSharedReceipt(local,sample);
    assert.equal(merged.created_at,local.created_at);
    assert.equal(merged.totalTokens,13);
    assert.equal(merged.modelSourceId,modelId);
  }
  const hosts=['one','two','three','four'].map(hostId=>({hostId,installationId:'shared'}));
  const other=live('four',{modelId:'gemini-4-neon-alt',modelOrAlias:catalog[0].modelOrAlias},catalog);
  assert.equal(usage.mergeSharedReceipt(local,other),null);
  assert.equal(usage.mergeSharedReceipt(local,live('two',{modelId,effort:'low'})),null);
  for (const pair of [[raw,resolved],[resolved,raw]]) {
    const result=usage.uniqueRemoteCalls([...pair,{...fallback,inputTokens:15},other],hosts);
    assert.equal(result.length,2);
    assert.equal(result[0].inputTokens,15);
    assert.equal(result[0].modelSourceId,modelId);
    assert.equal(result[1].modelSourceId,'gemini-4-neon-alt');
  }
});

test('Windows SSH alias-only model evidence survives a larger label-only sample in all six orders',()=>{
  const {uniqueRemoteCalls}=require('../payload/dist/windows-usage');
  const {parseGeneratorCall}=require('../payload/dist/meter-core');
  const hosts=['x','y','label'].map(hostId=>({hostId,installationId:'shared'}));
  const calls=hosts.map(({hostId},i)=>{
    const named=hostId!=='label';
    const parsed=parseGeneratorCall({chatModel:{modelDisplayName:'Gemini 4 Neon (High)',
      ...(named?{modelOrAlias:{model:'MODEL_'+hostId}}:{}),
      usage:{responseId:'r',inputTokens:[9,11,15][i],outputTokens:4},finishReason:'STOP'}},
      'shared-cascade','ssh',{windowsModelIdentity:true});
    return {...parsed,remoteHostId:hostId,accountEmail:'current@example.invalid'};
  });
  for (const permutation of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]) {
    const result=uniqueRemoteCalls(permutation.map(i=>calls[i]),hosts);
    const amounts=result.map(call=>[call.modelAliasId,call.inputTokens]).sort();
    assert.deepEqual(amounts,[['MODEL_x',9],['MODEL_y',15]]);
  }
  assert.equal(calls[1].inputTokens,11);
});
