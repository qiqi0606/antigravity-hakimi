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
