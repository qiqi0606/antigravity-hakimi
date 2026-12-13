'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const runner = require('../payload/dist/meter-shell-runner');
test('Windows shell selection and detached terminal preserve cwd and arguments', async () => {
  const opts = {platform:'win32', env:{SystemRoot:'C:\\Windows'}, language:'ps1'};
  const command = "Write-Output '中文 & space'";
  const ps = runner.resolveLoginShell(opts);
  assert.match(ps.shell, /powershell\.exe$/i);
  assert.ok(ps.argsFor(command).at(-1).endsWith(command));
  assert.match(runner.resolveLoginShell({...opts, language:'bat'}).shell, /cmd\.exe$/i);
  const cwd = 'C:\\项目 空格';
  const {EventEmitter}=require('node:events');
  const {PassThrough}=require('node:stream');
  let request;
  function spawn(shell,args,options) {
    const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),pid:10});
    child.stdin.once('data',chunk=>{
      request={shell,args,options,payload:JSON.parse(chunk.toString('utf8'))};
      child.stdout.write('start');
      child.stdout.end('ed\r\n');
      child.emit('close',0);
    });
    return child;
  }
  const result=await runner.launchInExternalTerminal(command,cwd,{...opts,spawn});
  assert.equal(result.ok,true);
  assert.equal(request.options.cwd,cwd);
  assert.equal(request.options.windowsHide,true);
  assert.equal(request.options.shell,false);
  assert.equal(request.payload.cwd,cwd);
  assert.match(request.payload.args,/-NoExit/);
  assert.ok(request.payload.args.includes(command));
  assert.equal(request.args.some(a=>a.includes(command)),false);
  assert.match(request.args.at(-1),/UseShellExecute=\$true/);
  const failure=await runner.launchInExternalTerminal(command,cwd,{...opts,spawn(){
    const proc=new EventEmitter();
    proc.stdin=new PassThrough();
    proc.stdout=new PassThrough();
    process.nextTick(()=>proc.emit('error',Error('unavailable')));
    return proc;
  }});
  assert.equal(failure.ok,false);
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

test('Windows long commands avoid argv truncation and preserve shell selection',()=>{
  const {prepare,select}=require('../payload/dist/windows-shell');
  const env={SystemRoot:'C:\\Windows',ProgramFiles:'C:\\Program Files',Node_Options:'do not forward',PaTh:'keep'};
  const missing={env,fs:{existsSync:()=>false}};
  const installed={env,fs:{existsSync:()=>true}};
  assert.throws(()=>select({...missing,language:'pwsh'}),/PowerShell 7/);
  assert.throws(()=>select({...missing,language:'zsh'}),/zsh/);
  assert.match(select({...installed,language:'pwsh'}).shell,/\\7\\pwsh.exe$/);
  assert.deepEqual(runner.buildCleanChildEnv({env,platform:'win32'}).PaTh,'keep');
  assert.equal(runner.buildCleanChildEnv({env,platform:'win32'}).Node_Options,undefined);
  const text='#'+'x'.repeat(40000)+'\nWrite-Output "结尾"';
  for (const language of ['powershell','pwsh','bash','sh']) {
    const plan=prepare(text,'C:\\工作区',env,{...installed,language});
    assert.equal(plan.input.toString('utf8'),text);
    assert.ok(plan.args.join(' ').length<1024);
  }
  const cmd={...installed,language:'cmd'};
  assert.throws(()=>prepare('x'.repeat(8192),'C:\\work',env,cmd),/8191/);
  assert.throws(()=>prepare('echo ok','\\\\host\\share',env,cmd),/UNC/);
  assert.throws(()=>prepare('x\0other','C:\\work',env,cmd),/空字符/);
  const tooLong=runner.startCodeBlockRun({command:'中'.repeat(21846)},{platform:'win32',spawn(){assert.fail();}});
  assert.equal(tooLong.ok,false);
  assert.match(tooLong.error,/64KB/);
});
test('multiline batch scripts use a single owned temporary file, preserving edits and sibling files',()=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const {prepare}=require('../payload/dist/windows-shell');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'批处理 目录-'));
  try {
    const create=()=>prepare('echo first\necho second',root,{}, {language:'bat',tmpDir:root});
    const first=create(),second=create();
    const file=first.env.HAKIMI_BATCH_FILE,other=second.env.HAKIMI_BATCH_FILE;
    assert.notEqual(file,other);
    assert.equal(first.args.includes(file),false);
    assert.equal(first.shellOptions.windowsVerbatimArguments,true);
    assert.match(fs.readFileSync(file,'utf8'),/echo first\r\necho second/);
    fs.writeFileSync(other,'user change');
    first.cleanup();
    first.cleanup();
    second.cleanup();
    assert.equal(fs.existsSync(file),false);
    assert.equal(fs.readFileSync(other,'utf8'),'user change');
  } finally {fs.rmSync(root,{recursive:true,force:true});}
});
test('Windows executes an exact 64 KiB inline PowerShell block and multiline batch in a Chinese cwd',
  {skip:process.platform!=='win32',timeout:40000},async()=>{
    const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'终端 空格-'));
    const run=(language,command)=>new Promise((resolve,reject)=>{
      let out='';
      const start=runner.startCodeBlockRun({language,command,mode:'inline'},{cwd:root,tmpDir:root,emit(e){
        if(e.type==='chunk') out+=e.text;
        if(e.type==='exit') resolve({...e,out});
      }});
      if(!start.ok) reject(Error(start.error));
    });
    try {
      const end="\nWrite-Output '结束' \nWrite-Output (Get-Location).Path\n";
      const body='#'+'x'.repeat(65535-Buffer.byteLength(end))+end;
      assert.equal(Buffer.byteLength(body),65536);
      const ps=await run('ps1',body);
      assert.equal(ps.exitCode,0);
      assert.match(ps.out,/结束/);
      assert.ok(ps.out.includes(root));
      const cmd=await run('batch','echo first\necho second\nexit /b 7');
      assert.equal(cmd.exitCode,7);
      assert.match(cmd.out,/first[\r\n]+second/);
      assert.deepEqual(fs.readdirSync(root),[]);
    } finally {fs.rmSync(root,{recursive:true,force:true});}
  });
test('window owner, active task limit and timeout status are isolated',async()=>{
  const {EventEmitter}=require('node:events');
  const events=[],children=[];
  const start=(ownerKey,timeoutMs=5000)=>runner.startCodeBlockRun({command:'echo fixture'},{
    platform:'win32',ownerKey,timeoutMs,emit:e=>events.push(e),spawn(){
      const fake=new EventEmitter();
      children.push(fake);
      return fake;
    }
  });
  try {
    const one=start('one',20);
    assert.equal(runner.stopCodeBlockRun(one.runId,{ownerKey:'other'}).ok,false);
    for (let i=1;i<8;i++) assert.equal(start('one').ok,true);
    assert.equal(start('one').ok,false);
    assert.equal(start('other').ok,true);
    await new Promise(resolve=>setTimeout(resolve,60));
    children[0].emit('close',1);
    assert.equal(events.at(-1).timedOut,true);
    assert.equal(events.at(-1).stopped,false);
    assert.equal(runner.stopAllRunsForOwner('one'),7);
    for (const child of children.slice(1)) child.emit('close',0);
    assert.equal(events.filter(e=>e.stopped).length,7);
    assert.equal(events.at(-1).stopped,false);
  } finally {for(const child of children)child.emit('close',0);}
});

test('Windows argument boundaries retain quotes, whitespace and final separators',()=>{
  const {quotedArg}=require('../payload/dist/windows-shell');
  assert.equal(quotedArg(''), '""');
  assert.equal(quotedArg('plain'), 'plain');
  assert.equal(quotedArg('C:\\用户 空格\\'), '"C:\\用户 空格\\\\"');
  assert.equal(quotedArg('x"y'), '"x\\"y"');
  assert.equal(quotedArg('a\nb'), '"a\nb"');
});
test('hosted Windows terminal has a distinct console and keeps the project directory',
  {skip:process.platform!=='win32' || process.env.GITHUB_ACTIONS!=='true' ||
    process.env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi' || process.env.HK_PUBLIC!=='true' ||
    process.env.RUNNER_ENVIRONMENT!=='github-hosted',timeout:35000},async t=>{
    const fs=require('node:fs'),path=require('node:path');
    const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'独立终端 项目 & '));
    const dest=path.join(cwd,'observed.txt');
    // The observation is written before the external console and its launcher
    // release their working directory. Yield to both processes before retrying.
    t.after(async ()=>{
      for (let attempt=0;;attempt++) {
        try { await fs.promises.rm(cwd,{recursive:true,force:true}); return; }
        catch (error) {
          if (attempt>=40 || !['EBUSY','EPERM','ENOTEMPTY'].includes(error.code)) throw error;
          await new Promise(resolve=>setTimeout(resolve,125));
        }
      }
    });
    const command=[
      'try {',
      '$terminal = ![Console]::IsInputRedirected -and ![Console]::IsOutputRedirected -and ![Console]::IsErrorRedirected',
      '$project = (Get-Location).ProviderPath -eq $env:HK_EXPECTED_DIRECTORY',
      '[IO.File]::WriteAllText($env:HK_TERMINAL_OBSERVATION, ([string]$terminal + "," + [string]$project), [Text.UTF8Encoding]::new($false))',
      '} finally { [Environment]::Exit(0) }'
    ].join('\n');
    const job=await runner.startCodeBlockRun({command,mode:'terminal',language:'powershell'},
      {cwd,env:{...process.env,HK_EXPECTED_DIRECTORY:cwd,HK_TERMINAL_OBSERVATION:dest}});
    assert.equal(job.ok,true);
    assert.equal(job.mode,'terminal');
    for (let i=0;i<120 && (!fs.existsSync(dest) || fs.statSync(dest).size===0);i++) {
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.equal(fs.readFileSync(dest,'utf8'),'True,True');
});
