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

test('stream filter handles byte boundaries, ANSI color and split OSC strings independently',()=>{
  const stdout=runner.createOutputFilter(),stderr=runner.createOutputFilter();
  const data=Buffer.from('中\x1b[38;5;100m文\x1b[0m\x1b]8;;https://example.invalid/\x1b\\链接\x1b]8;;\x07 🙂\n');
  let text='';
  for (const byte of data) text+=stdout(Buffer.from([byte]));
  assert.equal(text,'中文链接 🙂\n');
  assert.equal(stdout('begin\x1b['),'begin');
  assert.equal(stderr('31m独立'),'31m独立');
  assert.equal(stdout('31mred\x1b[0m'),'red');
  assert.equal(stdout('a\x1b]title'),'a');
  assert.equal(stdout('x'.repeat(4096)),'');
  assert.equal(stdout('\x07z'),'z');
});
test('inline truncation never slices a multibyte character and exit is emitted only once',()=>{
  const {EventEmitter}=require('node:events');
  const child=new EventEmitter();
  child.stdout=new EventEmitter();
  child.stderr=new EventEmitter();
  const events=[];
  const start=runner.startCodeBlockRun({command:'echo fixture'},{
    platform:'win32',spawn:()=>child,emit:event=>events.push(event),maxOutputBytes:5,ownerKey:'utf8',
  });
  assert.ok(start.ok);
  child.stdout.emit('data',Buffer.from('中文'));
  child.stderr.emit('data','after');
  child.emit('close',0,null);
  child.emit('close',0,null);
  assert.equal(events.filter(e=>e.type==='exit').length,1);
  assert.deepEqual(events.filter(e=>e.stream==='stdout').map(e=>e.text),['中']);
  assert.match(events.find(e=>e.stream==='stderr').text,/上限/);
  assert.equal(events.at(-1).truncated,true);
  assert.equal(events.at(-1).exitCode,0);
});
