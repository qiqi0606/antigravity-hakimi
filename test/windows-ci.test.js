'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {suitePlan,tapResult,exclusions}=require('../windows/ci-policy');

test('a skipped, truncated, cancelled, empty or TODO TAP run cannot meet the Windows evidence requirement',()=>{
  const complete=['TAP version 13','1..2','# tests 2','# pass 2','# fail 0','# skipped 0','# cancelled 0','# todo 0'].join('\n');
  assert.equal(tapResult(complete,2).complete,true);
  assert.equal(tapResult(complete,3).complete,false);
  assert.equal(tapResult('',1).complete,false);
  assert.equal(tapResult(complete+'\n# pass 2',2).complete,false);
  for (const name of ['fail','skipped','cancelled','todo']) {
    assert.equal(tapResult(complete.replace(name+' 0',name+' 1'),1).complete,false);
  }
});
test('predeclared Windows exclusions are enumerated per source line and never silently remove new cases',()=>{
  for (const suite of Object.keys(exclusions)) {
    const source=fs.readFileSync(path.join(__dirname,suite+'.test.js'),'utf8');
    const plan=suitePlan(suite,source);
    assert.ok(plan.excluded.length>0);
    assert.ok(plan.excluded.every(e=>e.line>0 && e.credit===false && e.reason));
    const pattern=new RegExp(plan.args.find(arg=>arg.startsWith('--test-skip-pattern=')).split('=')[1]);
    assert.ok(plan.excluded.every(e=>pattern.test(e.name)));
    assert.equal(pattern.test('Windows synthetic fixture'),false);
    assert.equal(plan.minimum+1,suitePlan(suite,source+"\ntest('Windows synthetic fixture',()=>{});\n").minimum);
  }
  assert.throws(()=>suitePlan('asar-and-pruning',''),/obsolete/);
});
test('new suites run unfiltered by default',()=>{
  const unknown = suitePlan('additional',"test('custom',()=>{});");
  assert.equal(unknown.minimum,1);
  assert.deepEqual(unknown.excluded,[]);
  assert.equal(unknown.args.at(-1),'test/additional.test.js');
});
