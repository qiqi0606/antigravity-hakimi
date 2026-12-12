'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const {sealTools,verifyWorker} = require('../payload/dist/windows-integrity');
function setup(t) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'哈基米 工具 '));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const tools = path.join(dir,'hakimi-tools'), node = path.join(dir,'node.exe');
  fs.mkdirSync(path.join(tools,'windows'),{recursive:true});
  const file = path.join(tools,'windows','switch.js');
  fs.writeFileSync(file,'// mock worker');
  fs.writeFileSync(node,'fixture only');
  const seal = sealTools(tools,node,'a'.repeat(40));
  const info = {...seal,node};
  return {dir,tools,node,file,seal,info};
}
test('worker must match the embedded manifest and exact allowed script', t=>{
  const {dir,tools,node,file,seal,info} = setup(t);
  assert.deepEqual(verifyWorker(dir,info,seal,'switch.js'),{node,file});
  for (const script of ['../switch.js','deploy.js','other.exe','unknown']) {
    assert.throws(()=>verifyWorker(dir,info,seal,script));
  }
  fs.writeFileSync(file,'// changed');
  assert.throws(()=>verifyWorker(dir,info,seal,'switch.js'));
  const forged = {...info,...sealTools(tools,node,info.revision)};
  assert.throws(()=>verifyWorker(dir,forged,seal,'switch.js'));
});
test('extra files and changed runtime fail validation even with unchanged metadata', t=>{
  const {dir,tools,node,seal,info} = setup(t);
  const extra = path.join(tools,'hakimi-build.json');
  fs.writeFileSync(extra,'{}');
  assert.throws(()=>verifyWorker(dir,info,seal,'switch.js'));
  fs.unlinkSync(extra);
  fs.writeFileSync(node,'runtime changed');
  assert.throws(()=>verifyWorker(dir,info,seal,'switch.js'));
});

test('Windows source-only updates pin original ASAR and local resources, including a same-version reinstall',t=>{
  const {dir}=setup(t);
  const {digest,treeDigest,sourceMatches}=require('../payload/dist/windows-integrity');
  const asar=path.join(dir,'app.asar');
  const library=path.join(dir,'companion.dll');
  fs.writeFileSync(asar,'fixture app');
  fs.writeFileSync(library,'fixture companion');
  const inspect=()=>({version:'2.40.0',sourceSha256:digest(asar),sourceTree:treeDigest(dir,{excludeBuildMeta:false})});
  const current=inspect();
  const sha=Buffer.alloc(64,1).toString('base64');
  const trusted={...current,installerSha512:sha};
  assert.equal(sourceMatches(current,inspect()),true);
  assert.equal(sourceMatches({...current,sourceTree:null},inspect()),false);
  fs.writeFileSync(library,'other companion');
  assert.equal(sourceMatches(current,inspect()),false);
  assert.equal(sourceMatches(trusted,{...inspect(),installerSha512:sha}),true);
  assert.equal(sourceMatches(trusted,{...inspect(),installerSha512:Buffer.alloc(64,2).toString('base64')}),false);
  fs.writeFileSync(asar,'different ASAR');
  assert.equal(sourceMatches(trusted,{...inspect(),installerSha512:sha}),false);
  assert.equal(sourceMatches(current,{...inspect(),version:'2.41.0'}),false);
  assert.equal(sourceMatches(current,{...inspect(),version:'2.41.0',installerSha512:sha}),true);
});
