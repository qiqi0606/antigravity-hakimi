'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const runner = require('../payload/dist/meter-shell-runner');
test('Windows shell selection and detached terminal preserve cwd and arguments', () => {
  const opts = {platform:'win32', env:{SystemRoot:'C:\\Windows'}, language:'ps1'};
  const command = "Write-Output '中文 & space'";
  const ps = runner.resolveLoginShell(opts);
  assert.match(ps.shell, /powershell\.exe$/i);
  assert.ok(ps.argsFor(command).at(-1).endsWith(command));
  assert.match(runner.resolveLoginShell({...opts, language:'bat'}).shell, /cmd\.exe$/i);
  const cwd = 'C:\\项目 空格';
  let request;
  const result = runner.launchInExternalTerminal(command,cwd,{...opts,spawn(shell,args,options) {
    request = {shell,args,options};
    return {pid: 10};
  }});
  assert.equal(result.ok, true);
  assert.equal(request.options.cwd,cwd);
  assert.equal(request.options.detached,true);
  assert.equal(request.options.shell,false);
  assert.ok(request.args.includes('-NoExit'));
});
test('real Windows inline UTF-8 output', {skip:process.platform !== 'win32', timeout:20000}, async () => {
  let output = '';
  const result = await new Promise((resolve,reject) => {
    const start = runner.startCodeBlockRun({command:"Write-Output '中文输出'",language:'powershell'}, {
      cwd:process.cwd(), emit(event) {
        if(event.type === 'chunk') output += event.text;
        if(event.type === 'exit') resolve(event);
      }
    });
    if(!start.ok) reject(new Error(start.error));
  });
  assert.equal(result.exitCode,0);
  assert.match(output,/中文输出/);
});
