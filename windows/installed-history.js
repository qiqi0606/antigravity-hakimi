'use strict';
// Only a disposable test profile ever receives these two local transcript
// records. No live service, credential, account, quota or request is simulated.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {guard,regular}=require('../payload/dist/windows-state');
const {observedAt}=require('./profile-observation');
const {isDeepStrictEqual:equal}=require('node:util');
const totals=[12345,35801,35801];

function historyGate(record,revision) {
  const opens=x=>x?.available===true && x.tokenInvoked===true && x.tokenPanel===true && x.tokenPanelClosed===true;
  const totalsAt=(x,first)=>opens(x) && x.totalCard===true && x.initialTotal===first && x.updatedTotal===!first;
  const windows=record?.windows;
  return record?.source==='synthetic-transcripts' && record.authenticated===false &&
    typeof revision==='string' && /^[a-f0-9]{40}$/.test(revision) && record.commit===revision &&
    !record.failure && record.unchanged===true && equal(record.expectedTotals,totals) &&
    observedAt(record.defaults,['historyClosed','historyRestartClosed']) &&
    Array.isArray(windows) && windows.length===2 && windows.every((w,i)=>
      w.mode===(i?'historyRestart':'history') && w.verifiedLaunch===true && w.spawned===true &&
      w.responding===true && w.noProfileOverrides===true && w.isolatedDirectories===true &&
      w.cleanClose===true && w.closeExitCode===0) &&
    totalsAt(windows[0].interaction,true) && totalsAt(windows[0].refresh,false) &&
    totalsAt(windows[1].interaction,false);
}

function privateTranscript(env) {
  if (process.platform!=='win32' || env.GITHUB_ACTIONS!=='true' || env.HK_PUBLIC!=='true' ||
      env.RUNNER_ENVIRONMENT!=='github-hosted' || env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi' ||
      !path.isAbsolute(env.RUNNER_TEMP) || !/^hk-lifecycle-[\w-]+$/.test(path.basename(env.RUNNER_TEMP)) ||
      env.LOCALAPPDATA!==path.join(env.RUNNER_TEMP,'中文 用户','AppData','Local')) throw Error('Disposable history test only');
  const brain=path.join(env.LOCALAPPDATA,'HakimiProfile','antigravity-data','brain');
  guard(brain);
  if (!fs.existsSync(brain)) fs.mkdirSync(brain);
  const owner=path.join(brain,randomUUID());
  guard(owner);
  fs.mkdirSync(owner);
  const folder=path.join(owner,'.system_generated','logs');
  guard(folder);
  fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,'transcript.jsonl');
  const line=amount=>JSON.stringify({created_at:new Date().toISOString(),model:'fixture',
    input_tokens:amount-45,output_tokens:40,cache_read_tokens:5,callId:randomUUID()})+'\n';
  let bytes=line(totals[0]);
  guard(file);
  fs.writeFileSync(file,bytes,{flag:'wx',flush:true});
  function unchanged() {
    return regular(file)?.size===Buffer.byteLength(bytes) && fs.readFileSync(file,'utf8')===bytes;
  }
  return {
    append() {
      if (!unchanged()) throw Error('Unexpected history source');
      const update=line(totals[1]-totals[0]);
      fs.appendFileSync(file,update,{flush:true});
      bytes+=update;
    },
    unchanged,
  };
}

async function observeHistory({id,report,save,launch}) {
  const env=process.env;
  const trial=report.history={source:'synthetic-transcripts',authenticated:false,commit:env.GITHUB_SHA,
    expectedTotals:[...totals],windows:[],defaults:[]};
  save();
  const fixture=privateTranscript(env);
  await launch(id,'history',trial,fixture.append);
  await launch(id,'historyRestart',trial);
  trial.unchanged=fixture.unchanged();
  save();
}
module.exports={historyGate,observeHistory};
