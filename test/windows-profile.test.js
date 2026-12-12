'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const {initialize} = require('../payload/dist/windows-profile');
const {injectMainNetworkSource, cleanMainNetworkSource} = require('../payload/dist/modular-installer');
test('profile startup precedes proxy and vendor entry, and remains reversible', () => {
  const src = '"use strict";\nstartApplication();\n';
  const injected = injectMainNetworkSource(src,'./dist/hakimi-network',true);
  assert.ok(injected.includes('./dist/windows-profile'));
  assert.ok(injected.indexOf('windows-profile')<injected.indexOf('initializeNetwork'));
  assert.equal(cleanMainNetworkSource(injected).trim(),src.trim());
  assert.ok(!injectMainNetworkSource(src).includes('windows-profile'));
});
test('Chinese profile survives cold starts and does not touch neighboring data',()=>{
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'配置 目录 '));
  try {
    const env = {LOCALAPPDATA:temp};
    const paths = {};
    const app = {setPath(k,v){paths[k]=v;},setAppUserModelId(id){paths.id=id;}};
    const first = initialize(app,env);
    fs.writeFileSync(path.join(env.AG_METER_STATE_DIR,'fixture.txt'),'saved');
    assert.equal(initialize(app,env),first);
    assert.equal(paths.userData,paths.sessionData);
    assert.equal(paths.id,'Hakimi.Desktop');
    assert.equal(fs.readFileSync(path.join(env.AG_METER_STATE_DIR,'fixture.txt'),'utf8'),'saved');
    assert.deepEqual(fs.readdirSync(temp),['HakimiProfile']);
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});
