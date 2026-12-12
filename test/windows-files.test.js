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

test('Windows paths reject ambiguous drive-relative targets, device names and conflicting alternate streams',()=>{
  const opts={platform:'win32',cwd:'C:\\工作区',homeDir:'D:\\用户'};
  for (const raw of ['C:notes.md','C:\\dir\\AUX.txt','C:\\x\\COM¹.log','C:\\foo.\\bar.md',
    'C:\\name.txt:12#L13','C:\\name.txt::$DATA','\\\\?\\C:\\unsafe.txt','\\ambiguous.txt',
    'file:///C:/folder%2fdoc.md','file:///C:/%ee%9b','file://server/share/doc.md']) {
    assert.equal(files.parseFileTarget(raw,opts).ok,false,raw);
  }
  assert.equal(files.parseFileTarget('~\\中文 空格\\a.txt',opts).localPath,'D:\\用户\\中文 空格\\a.txt');
  assert.equal(files.parseFileTarget('package.json:12:4',opts).localPath,'C:\\工作区\\package.json');
  assert.equal(files.parseFileTarget('src\\part#name.md',opts).localPath,'C:\\工作区\\src\\part#name.md');
  const long='C:\\'+('长路径 目录\\'.repeat(155))+'README.md';
  assert.equal(files.parseFileTarget(long,opts).localPath,long);
});
test('UNC file links stay within the same RPC-confirmed workspace',()=>{
  const opts={platform:'win32',cwd:'\\\\server\\share\\工作区'};
  const inside=files.parseFileTarget('file://server/share/工作区/a%20b.md#L3C4',opts);
  assert.equal(inside.localPath,opts.cwd+'\\a b.md');
  assert.deepEqual([inside.line,inside.column],[3,4]);
  for (const raw of ['file://host/share/工作区/a.md','file://server/share/工作区2/a.md',
    'file://server/share/工作区/%2E%2E/a.md','..\\outside.txt','\\\\server\\other\\工作区\\a.md']) {
    assert.equal(files.parseFileTarget(raw,opts).ok,false,raw);
  }
});
test('remote cwd hints cannot trigger a network lookup without host workspace metadata',
  {skip:process.platform!=='win32'},async()=>{
    const runner=require('../payload/dist/meter-shell-runner');
    runner.clearCachesForTest();
    const seen=[];
    const options={homeDir:'C:\\home',cascadeId:'eeeeeeee-1111-2222-3333-444444444444',
      cwd:'\\\\server\\share\\untrusted',workspaceUriHint:'file://server/share/untrusted',
      fs:{statSync(file){seen.push(file);return {isDirectory:()=>true};}}};
    const first=await runner.resolveConversationCwd(options);
    assert.equal(first.cwd,'C:\\home');
    assert.deepEqual(seen,['C:\\home']);
    const callRpc=async()=>({trajectorySummaries:{[options.cascadeId]:{workspaces:[
      {workspaceFolderAbsoluteUri:'file://server/share/chosen'}]}}});
    const actual=await runner.resolveConversationCwd({...options,callRpc});
    assert.equal(actual.cwd,'\\\\server\\share\\chosen');
    assert.equal(actual.cwdSource,'workspace');
    runner.clearCachesForTest();
  });

test('Windows file actions discover installed editors and terminals without exposing commands',()=>{
  const env={LOCALAPPDATA:'C:\\Local',SystemRoot:'C:\\Windows',ProgramFiles:'C:\\Program Files'};
  const exists=file=>!file.includes('Cursor') && !file.includes('Alacritty');
  const readdir=dir=>dir.endsWith('\\JetBrains')?['IntelliJ IDEA 2025.1','IntelliJ IDEA 2025.10','unrelated']:[];
  const list=files.discoverOpenWithApps({platform:'win32',env,exists,readdir});
  const ids=list.map(x=>x.id);
  assert.equal(ids.length,new Set(ids).size);
  for (const key of ['vscode','vscode-insiders','idea','zed','sublime','notepad','powershell','pwsh','wezterm']) {
    assert.ok(ids.includes(key),key);
  }
  assert.equal(ids.includes('cursor'),false);
  assert.equal(ids.includes('alacritty'),false);
  assert.match(list.find(row=>row.id==='idea').command,/2025\.10\\bin\\idea64.exe$/);
  assert.ok(files.toPublicAppList(list).every(item=>!('command' in item)));
});
test('Windows sends path anchors as distinct arguments and reports asynchronous editor and Explorer failures',
  {skip:process.platform!=='win32'},async()=>{
    const {EventEmitter}=require('node:events');
    const env={ProgramFiles:'C:\\Program Files',SystemRoot:'C:\\Windows',Node_Options:'discard'};
    let last;
    const spawnProcess=(file,args,opts)=>{
      const proc=new EventEmitter();
      last={file,args,opts};
      process.nextTick(()=>proc.emit('spawn'));
      return proc;
    };
    const options={env,exists:()=>true,readdir:()=>['IntelliJ IDEA 2026.1'],
      fs:{statSync:()=>({isDirectory:()=>false})},spawnProcess};
    const folder='C:\\项目 目录 & 例子';
    const file=folder+'\\src (ok).txt';
    for (const [id,args] of [
      ['vscode',['-g',file+':7:3']],
      ['idea',['--line','7','--column','3',file]],
      ['sublime',[file+':7:3']],
      ['zed',[file+':7:3']],
      ['notepad',[file]],
      ['wezterm',['start','--cwd',folder]],
      ['alacritty',['--working-directory',folder]]
    ]) {
      const res=await files.openFileWithApp(file+':7:3',id,options);
      assert.equal(res.ok,true,id);
      assert.deepEqual(last.args,args);
      assert.equal(last.opts.shell,false);
      assert.equal(last.opts.env.Node_Options,undefined);
      assert.equal(res.command,undefined);
    }
    const failed={...options,spawnProcess(){
      const proc=new EventEmitter();
      process.nextTick(()=>proc.emit('error',new Error('synthetic private path')));
      return proc;
    }};
    for (const id of ['vscode','finder']) {
      const res=await files.openFileWithApp(file,id,failed);
      assert.equal(res.ok,false);
      assert.equal(res.status,id==='vscode'?'open_failed':'reveal_failed');
      assert.ok(!JSON.stringify(res).includes('private path'));
    }
  });
