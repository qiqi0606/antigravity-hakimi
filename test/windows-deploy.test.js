'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {guard, separate, versionPath} = require('../windows/deploy');
test('reject traversal and overlapping installation directories', () => {
  assert.throws(() => versionPath('root','../target'));
  assert.throws(() => separate('app','app/child'));
  assert.throws(() => separate('app/child','app'));
  assert.throws(() => separate('app','app'));
  separate('app','app2');
});
test('Windows official guards handle case and directory boundaries', {skip:process.platform !== 'win32'}, () => {
  for (const p of ['C:\\Programs\\ANTIGRAVITY\\resources\\app.asar','C:\\Apps\\Google Antigravity\\resources']) {
    assert.throws(() => guard(p), /official/i);
    assert.ok(require('../payload/dist/hakimi-upgrade-helper').isOfficialAntigravityBundle(p));
    assert.ok(require('../payload/dist/meter-account-cold-helper').isOfficialAntigravityBundle(p));
  }
});
