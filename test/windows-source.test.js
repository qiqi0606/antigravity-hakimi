'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {files,identify,verifyManifest,copyTools}=require('../windows/toolset');
const {chooseRun,requireJob,approvalStep,desktopStep,selectFiles,blobId,fetchVerifiedSource}=require('../windows/source');
const revision='a'.repeat(40),treeId='b'.repeat(40),branch='windows-parity-unit';
const repo='qiqi0606/antigravity-hakimi';
const data=Buffer.from('test data only\n');
const run={id:42,head_sha:revision,head_branch:branch,repository:{full_name:repo,private:false},
  head_repository:{full_name:repo},event:'push',path:'.github/workflows/windows-parity.yml',status:'completed',conclusion:'success'};
const step={status:'completed',conclusion:'success',name:approvalStep};
const job={name:'windows',run_id:42,head_sha:revision,labels:['windows-2022'],status:'completed',conclusion:'success',steps:[step,{...step,name:desktopStep}]};
const tree={sha:treeId,truncated:false,tree:files.map(name=>({path:name,type:'blob',mode:'100644',size:data.length,sha:blobId(data)}))};
function request({corrupt=false}={}) {
  return async (url,options)=>{
    assert.equal(options.maxRedirects,0);
    assert.ok(options.allowUrlFn(url));
    assert.equal(options.allowUrlFn(url+'?changed=1'),false);
    assert.deepEqual(Object.keys(options.headers).filter(k=>/auth|cookie/i.test(k)),[]);
    const json=obj=>({status:200,text:JSON.stringify(obj)});
    if (url.startsWith('https://raw.githubusercontent.com/'+repo+'/'+revision+'/')) {
      return {status:200,buffer:corrupt?Buffer.alloc(data.length):data};
    }
    assert.ok(url.startsWith('https://api.github.com/repos/'+repo+'/'));
    if (url.includes('/actions/workflows/')) return json({workflow_runs:[run]});
    if (url.includes('/actions/runs/42/jobs')) return json({jobs:[job]});
    if (url.endsWith('/git/commits/'+revision)) return json({sha:revision,tree:{sha:treeId}});
    if (url.includes('/git/trees/'+treeId)) return json(tree);
    assert.fail('unexpected endpoint');
  };
}
function fixture(t) {
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'Windows 来源 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return root;
}
test('accept only a passing push job on the matching public fork, branch and commit',()=>{
  assert.equal(chooseRun({workflow_runs:[run]},revision,branch),42);
  requireJob({jobs:[job]},42,revision);
  for (const bad of [{event:'pull_request'},{status:'in_progress'},{conclusion:'skipped'},
    {head_repository:{full_name:'other/repo'}},{repository:{full_name:repo,private:true}},
    {head_sha:treeId},{head_branch:'main'},{path:'untrusted.yml'}]) {
    assert.throws(()=>chooseRun({workflow_runs:[{...run,...bad}]},revision,branch));
  }
  for (const bad of [{labels:['self-hosted']},{run_id:999},{steps:[]},{steps:[step]},
    {steps:[step,{...step,name:desktopStep,conclusion:'skipped'}]},
    {steps:[{...step,conclusion:'skipped'}]}]) {
    assert.throws(()=>requireJob({jobs:[{...job,...bad}]},42,revision));
  }
  for (const name of ['main','windows-parity/other','windows-parity-../','windows-parity-bad?x']) {
    assert.throws(()=>identify(revision,name));
  }
});
test('tree selection checks the pinned allowlist and rejects links, truncation or oversized files',()=>{
  assert.equal(selectFiles(tree,treeId).length,files.length);
  assert.throws(()=>selectFiles({...tree,truncated:true},treeId));
  assert.throws(()=>selectFiles({...tree,tree:tree.tree.slice(1)},treeId));
  for (const bad of [{type:'commit'},{mode:'120000'},{size:100000000},{sha:'short'}]) {
    assert.throws(()=>selectFiles({...tree,tree:[{...tree.tree[0],...bad},...tree.tree.slice(1)]},treeId));
  }
});
test('verified files are handled as inert bytes, copied exactly once and sealed against changes',async t=>{
  const root=fixture(t),source=path.join(root,'stage');
  const progress=[];
  await fetchVerifiedSource(source,revision,branch,(phase,bytes,total)=>progress.push({phase,bytes,total}),request());
  assert.equal(progress.at(-1).bytes,progress.at(-1).total);
  const manifest=verifyManifest(source);
  assert.equal(manifest.revision,revision);
  fs.writeFileSync(path.join(source,'unapproved.txt'),'not part of the distribution');
  const installed=path.join(root,'used');
  assert.deepEqual(copyTools(source,installed),manifest);
  assert.equal(fs.existsSync(path.join(installed,'unapproved.txt')),false);
  fs.appendFileSync(path.join(installed,'payload/dist/meter-renderer.js'),'changed');
  assert.throws(()=>verifyManifest(installed));
  await assert.rejects(fetchVerifiedSource(path.join(root,'bad'),revision,branch,()=>{},request({corrupt:true})),/提交不符/);
});
