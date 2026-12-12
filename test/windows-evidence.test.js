'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {tapCases,featureEvidence}=require('../windows/evidence');
test('TAP evidence preserves case names, failures and directives with Windows newlines',()=>{
  const log=['TAP version 13','# Subtest: demo','ok 1 - 样例 # SKIP reason',
    'not ok 2 - failed','ok 3 - future # TODO','ok 4 - ready','    ok 1 - nested','1..4'].join('\r\n');
  assert.deepEqual(tapCases(log),[
    {number:1,title:'样例',result:'skip'},{number:2,title:'failed',result:'fail'},
    {number:3,title:'future',result:'todo'},{number:4,title:'ready',result:'pass'},
  ]);
});
test('layout and host evidence remain distinct and never imply feature parity',()=>{
  const items=[{id:'sample',title:'demo',verify_cmd:'node --test test/a.test.js && node windows/layout.js && node windows/host.js'}];
  const commands=[{id:'a',kind:'regression',exit:0,status:'ok',cases:[{title:'fixture'}]},
    {id:'b',kind:'regression',exit:0,status:'ok'},{id:'layout',args:['windows/layout.js'],status:'ok',exit:0},
    {id:'host',args:['windows/host.js'],status:'not_run',exit:null}];
  const [row]=featureEvidence(items,commands);
  assert.equal(row.verified,false);
  assert.deepEqual(row.relatedCommands.map(command=>command.id),['a','layout','host']);
  assert.equal(row.relatedCommands[2].status,'not_run');
  assert.equal(row.relatedCommands[0].cases,1);
});
