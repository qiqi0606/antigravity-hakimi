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
    for (const {name} of plan.excluded) {
      assert.equal(pattern.test(name+' - Windows synthetic fixture'),false);
    }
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

test('Windows case evidence rejects substitutions, omissions, repeats, unexpected directives and unsupported dynamic names',()=>{
  const {tapCases,caseCoverage}=require('../windows/evidence');
  const plan=suitePlan('fixture',"test('alpha #1',()=>{});\ntest('beta',()=>{});");
  const ok=tapCases("ok 1 - alpha \\#1\nok 2 - beta\n");
  assert.equal(caseCoverage(plan,ok).complete,true);
  for (const rows of [ok.slice(1),[ok[0],{...ok[1],title:'other'}],
      [ok[0],{...ok[1],title:'alpha #1'}],[ok[0],{...ok[1],result:'skip'}],
      [ok[0],{...ok[1],number:4}],[]]) {
    assert.equal(caseCoverage(plan,rows).complete,false);
  }
  assert.throws(()=>suitePlan('fixture','test(makeTitle(),()=>{});'),/dynamic/);
  assert.throws(()=>suitePlan('fixture',"test('dup',()=>{});\ntest('dup',()=>{});"),/Duplicate/);
  const name='macos-window-reopen';
  const source=fs.readFileSync(path.join(__dirname,name+'.test.js'),'utf8');
  const titles=suitePlan(name,source).expected.map(item=>item.name);
  for(const key of ['linux','win32']) assert.ok(titles.some(t=>t.startsWith(key+' retains background')));
});
