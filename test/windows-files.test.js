'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const files = require('../payload/dist/meter-file-actions');
test('drive, URI, Unicode and UNC workspace boundaries', {skip: process.platform !== 'win32'}, () => {
  const p = files.parseFileTarget('C:\\中文 项目\\a.md:21:4');
  assert.equal(p.localPath, 'C:\\中文 项目\\a.md');
  assert.deepEqual([p.line,p.column],[21,4]);
  assert.equal(files.parseFileTarget('file:///C:/a%20b.txt#L5').localPath, 'C:\\a b.txt');
  const cwd = '\\\\server\\work\\repo';
  assert.equal(files.parseFileTarget(cwd + '\\readme.md', {cwd}).ok, true);
  for (const name of ['\\\\other\\work\\doc', '..\\outside', '\\\\.\\pipe\\bad']) {
    assert.equal(files.parseFileTarget(name, {cwd}).ok, false);
  }
  assert.equal(files.parseFileTarget('C:\\a.txt:stream').ok, false);
  assert.equal(files.parseFileTarget('C:\\NUL').ok, false);
});
test('Windows default open refuses scripts before invoking the OS', {skip: process.platform !== 'win32'}, () => {
  const fs = {statSync: () => ({isDirectory: () => false})};
  assert.equal(files.openFileWithApp('C:\\bad.cmd', 'default', {fs}).status, 'blocked_runnable');
});
