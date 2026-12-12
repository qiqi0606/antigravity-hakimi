'use strict';
// Version discovery stays on the existing public web feed. Only a candidate
// update needs public job metadata. No user authentication is requested.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {defaultHttpRequest}=require('../payload/dist/hakimi-builder');
const {guard}=require('../payload/dist/windows-state');
const {files,identify,writeManifest}=require('./toolset');

const repo='qiqi0606/antigravity-hakimi';
const workflow='windows-parity.yml';
const approvalStep='Verify packaged Windows renderer matches the branch';
const desktopStep='Verify installed Windows meter, quota and restart controls';
const api='https://api.github.com/repos/'+repo;
const maxBytes=16*1024*1024;

async function publicRequest(request,url,limit,asJson=false) {
  const res=await request(url,{
    headers:asJson ? {Accept:'application/vnd.github+json'} : {},
    timeoutMs:30000,maxBytes:limit+1,maxRedirects:0,allowUrlFn:value=>value===url,
  });
  if (res.status!==200 || res.truncated) throw Error('Windows 分支响应不完整或不可用');
  if (asJson) return JSON.parse(res.text);
  if (!Buffer.isBuffer(res.buffer) || res.buffer.length!==limit) throw Error('Windows 分支文件大小不匹配');
  return res.buffer;
}

function chooseRun(data,revision,branch) {
  identify(revision,branch);
  const runs=Array.isArray(data?.workflow_runs)?data.workflow_runs:[];
  const run=runs.find(r=>r?.head_sha===revision && r.head_branch===branch &&
    r.repository?.full_name===repo && r.repository.private===false && r.head_repository?.full_name===repo &&
    r.event==='push' && r.path==='.github/workflows/'+workflow);
  if (!run || !Number.isSafeInteger(run.id) || run.id<=0 ||
      run.status!=='completed' || run.conclusion!=='success') throw Error('目标提交尚未通过 Windows CI');
  return run.id;
}
function requireJob(data,runId,revision) {
  const job=Array.isArray(data?.jobs) && data.jobs.find(j=>j.run_id===runId && j.head_sha===revision &&
    j.name==='windows' && j.status==='completed' && j.conclusion==='success' &&
    Array.isArray(j.labels) && j.labels.includes('windows-2022'));
  if (!Array.isArray(job?.steps) || ![approvalStep,desktopStep].every(name=>job.steps.some(step=>
      step.name===name && step.status==='completed' && step.conclusion==='success'))) {
    throw Error('Windows 分支缺少渲染层或实际窗口交互证据');
  }
}
function selectFiles(tree,treeId,allowlist=files) {
  if (!tree || tree.truncated!==false || tree.sha!==treeId || !Array.isArray(tree.tree)) throw Error('不完整的提交文件树');
  const needed=new Set(allowlist);
  const rows=[];
  let total=0;
  for (const row of tree.tree) {
    if (!needed.has(row.path)) continue;
    if (row.type!=='blob' || !['100644','100755'].includes(row.mode) || !/^[0-9a-f]{40}$/.test(row.sha) ||
        !Number.isSafeInteger(row.size) || row.size<1 || row.size>maxBytes) throw Error('Windows 分支文件类型或大小不匹配');
    total+=row.size;
    rows.push({file:row.path,size:row.size,sha:row.sha});
    needed.delete(row.path);
  }
  if (needed.size || total>64*1024*1024) throw Error('Windows 工具集合不兼容');
  return rows;
}
function blobId(buffer) {
  return createHash('sha1').update('blob '+buffer.length+'\0').update(buffer).digest('hex');
}
async function fetchVerifiedSource(destination,revision,branch,progress=()=>{},request=defaultHttpRequest) {
  identify(revision,branch);
  guard(destination);
  if (fs.existsSync(destination)) throw Error('Expected new source directory');
  const json=route=>publicRequest(request,api+route,4*1024*1024,true);
  progress('source_check');
  const runs=await json('/actions/workflows/'+workflow+'/runs?event=push&head_sha='+revision+
    '&branch='+encodeURIComponent(branch)+'&per_page=10');
  const runId=chooseRun(runs,revision,branch);
  requireJob(await json('/actions/runs/'+runId+'/jobs?filter=latest&per_page=30'),runId,revision);
  const commit=await json('/git/commits/'+revision);
  if (commit.sha!==revision || !/^[0-9a-f]{40}$/.test(commit.tree?.sha)) throw Error('提交对象不匹配');
  const treeId=commit.tree.sha;
  const rows=selectFiles(await json('/git/trees/'+treeId+'?recursive=1'),treeId);
  fs.mkdirSync(destination);
  let index=0,done=0;
  const total=rows.reduce((n,r)=>n+r.size,0);
  progress('source_download',0,total);
  let failed;
  async function take() {
    while (!failed && index<rows.length) {
      const row=rows[index++];
      try {
        const url='https://raw.githubusercontent.com/'+repo+'/'+revision+'/'+row.file;
        const data=await publicRequest(request,url,row.size);
        if (blobId(data)!==row.sha) throw Error('Windows 分支文件与提交不符');
        const file=path.join(destination,row.file);
        guard(file);
        fs.mkdirSync(path.dirname(file),{recursive:true});
        fs.writeFileSync(file,data,{flag:'wx'});
        done+=data.length;
        progress('source_download',done,total);
      } catch (error) {failed=error;}
    }
  }
  // Let all in-flight readers finish before the caller removes its sandbox.
  await Promise.all(Array.from({length:4},take));
  if (failed) throw failed;
  return writeManifest(destination,revision,branch);
}
module.exports={chooseRun,requireJob,selectFiles,blobId,fetchVerifiedSource,approvalStep,desktopStep};
