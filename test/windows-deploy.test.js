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
test('ICO directory points to the single 256px PNG frame', () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10]);
  const ico = require('../payload/dist/windows-icon').toIco(png);
  assert.equal(ico.readUInt16LE(2),1);
  assert.equal(ico.readUInt16LE(4),1);
  assert.equal(ico.readUInt16LE(6),0);
  assert.equal(ico.readUInt32LE(14),png.length);
  assert.deepEqual(ico.subarray(ico.readUInt32LE(18)),png);
});
