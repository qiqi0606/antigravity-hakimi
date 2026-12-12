'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {parse,allowed} = require('../payload/dist/windows-feed');
test('Windows feed requires x64 payload, exact trusted host and digest', () => {
  const sha = Buffer.alloc(64).toString('base64');
  const make = url => ['version: 2.40.0','files:','  - url: '+url,'    sha512: '+sha,'    size: 42'].join('\n');
  assert.equal(parse(make('https://storage.googleapis.com/a/setup-x64.exe')).size,42);
  assert.equal(parse(make('setup-x64.exe')).sha512,sha);
  for (const url of ['setup-arm64.exe','http://dl.google.com/a.exe','https://storage.googleapis.com.example.org/a.exe','test.zip']) {
    assert.throws(() => parse(make(url)));
  }
  assert.throws(() => parse(make('setup.exe').replace(sha,'missing')));
  assert.equal(allowed('https://untrusted.run.app/setup.exe'),false);
});
test('stage is tied to the installed build and cannot downgrade the official client', () => {
  const {pending} = require('../payload/dist/windows-update');
  const fs = require('node:fs');
  const path = require('node:path');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hakimi-stage-'));
  const info = {id:require('node:crypto').randomUUID(),marker:'hakimi-windows-x64-v1',version:'2.40.0'};
  const id = require('node:crypto').randomUUID();
  const stage = path.join(root,id);
  fs.mkdirSync(stage);
  const record = path.join(root,'staged.json');
  const meta = path.join(stage,'hakimi-build.json');
  try {
    fs.writeFileSync(record,JSON.stringify({base:info.id,id}));
    const update={...info,id,version:'2.41.0'};
    fs.writeFileSync(meta,JSON.stringify(update));
    assert.equal(pending({root,info}),null);
    require('../payload/dist/windows-integrity').writeReceipt(root,update);
    assert.equal(pending({root,info:{...info,version:'2.42.0'}}),null);
    assert.equal(pending({root,info}).id,id);
    fs.writeFileSync(meta,JSON.stringify({...update,version:'2.43.0'}));
    assert.equal(pending({root,info}),null);
    fs.writeFileSync(meta,JSON.stringify(update));
    fs.writeFileSync(record,JSON.stringify({base:'other',id}));
    assert.equal(pending({root,info}),null);
  } finally {
    fs.rmSync(root,{recursive:true,force:true});
  }
});
