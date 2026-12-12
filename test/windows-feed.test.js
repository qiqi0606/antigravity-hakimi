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
