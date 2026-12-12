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
    initialize({setPath(){},setAppUserModelId(){}},env);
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
    initialize({setPath(){},setAppUserModelId(){}},{USERPROFILE:root,LOCALAPPDATA:root});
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
