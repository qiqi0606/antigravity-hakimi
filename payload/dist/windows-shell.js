'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {guard,regular} = require('./windows-state');

function select(options={}) {
  const env=options.env || process.env;
  const fsImpl=options.fs || fs;
  const system=path.win32.join(env.SystemRoot || 'C:\\Windows','System32');
  const lang=String(options.language || '').toLowerCase();
  const roots=[env.ProgramW6432,env.ProgramFiles,
    env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA,'Programs')].filter(Boolean);
  const installed=file=>roots.map(root=>path.win32.join(root,file)).find(file=>fsImpl.existsSync(file));
  if (['cmd','bat','dos','batch'].includes(lang)) {
    const flags=['/d','/s',options.external?'/k':'/c'];
    return {kind:'cmd',shell:path.win32.join(system,'cmd.exe'),argsFor:cmd=>[...flags,'"chcp 65001 >nul & '+cmd+'"']};
  }
  if (['sh','bash','zsh'].includes(lang)) {
    const shell=lang==='zsh'?installed('Git/usr/bin/zsh.exe'):installed('Git/bin/bash.exe');
    if (!shell) throw Error(lang==='zsh'?'未找到匹配的 zsh，无法运行此代码块':'未找到 Git Bash，无法运行此代码块');
    const name=lang==='zsh'?'zsh':'bash';
    return {kind:name,shell,argsFor:cmd=>['-lc',options.external ? cmd+'\nexec '+name+' -i' : cmd]};
  }
  const shell=lang==='pwsh'?installed('PowerShell/7/pwsh.exe'):
    path.win32.join(system,'WindowsPowerShell/v1.0/powershell.exe');
  if (!shell) throw Error('未找到 PowerShell 7，无法运行 pwsh 代码块');
  const flags=['-NoLogo','-NoProfile',options.external?'-NoExit':'-NonInteractive'];
  const prologue='[Console]::OutputEncoding = $OutputEncoding = [Text.UTF8Encoding]::new($false);\n';
  return {kind:'powershell',shell,flags,prologue,argsFor:cmd=>[...flags,'-Command',prologue+cmd]};
}

// File-backed forms are needed for multiline batch semantics and for an
// interactive terminal that must keep its own console stdin. Only unlink
// the unchanged, exclusive file in the original private directory.
function temporaryScript(extension,bytes,base=os.tmpdir()) {
  guard(base);
  const folder=fs.mkdtempSync(path.join(base,'hakimi-run-'));
  const file=path.join(folder,'block.'+extension);
  const digest=buf=>crypto.createHash('sha256').update(buf).digest('hex');
  const fingerprint=digest(bytes), length=bytes.length;
  let created=false;
  function cleanup() {
    if (!created) return;
    try {
      guard(folder);
      if (regular(file)?.size===length && digest(fs.readFileSync(file))===fingerprint) {
        fs.unlinkSync(file);
        created=false;
        fs.rmdirSync(folder);
      }
    } catch { /* Preserve modified, moved or locked files. */ }
  }
  try {
    guard(file);
    fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});
    created=true;
    return {file,cleanup};
  } catch (error) {
    try {fs.rmdirSync(folder);} catch {}
    throw error;
  }
}
function prepare(command,cwd,env,options={}) {
  if (command.includes('\0')) throw Error('命令不能包含空字符');
  const spec=select(options);
  const {kind,shell}=spec;
  const args=spec.argsFor(command);
  const result={shell,args,env,shellOptions:{},cleanup:()=>{}};
  // Conservative upper bound on quoting and trailing backslash expansion.
  const wideLength=[shell,...args].reduce((length,arg)=>length+arg.length*2+3,1);
  const external=!!options.external;
  if (kind==='cmd') {
    if (/^[\\/]{2}/.test(cwd)) throw Error('CMD 不支持 UNC 工作目录，请在本地目录运行或选用 PowerShell');
    if (command.split(/\r?\n/).some(line=>line.length>8191)) throw Error('CMD 单行最多支持 8191 个字符');
    result.shellOptions.windowsVerbatimArguments=true;
    if (!/[\r\n]/.test(command) && args.join(' ').length+shell.length<8190 &&
        !/^(bat|batch)$/i.test(options.language||'')) return result;
    const content='@echo off\r\n@chcp 65001 >nul\r\n'+command.replace(/\r?\n/g,'\r\n')+'\r\n';
    const script=temporaryScript('cmd',Buffer.from(content),options.tmpDir);
    result.env={...env,HAKIMI_BATCH_FILE:script.file};
    result.args=['/d','/s',external?'/k':'/c','""%HAKIMI_BATCH_FILE%""'];
    result.cleanup=script.cleanup;
    return result;
  }
  if (wideLength<=32767) return result;
  if (!external) {
    // Do not pass a long code block through CreateProcessW or an environment
    // variable. Read all bytes before invoking user code, including blank lines.
    result.input=Buffer.from(command,'utf8');
    if (kind==='powershell') {
      result.args=[...spec.flags,'-Command',spec.prologue+
        '& ([scriptblock]::Create([IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.Encoding]::UTF8).ReadToEnd()))'];
    } else result.args=['-l','-s'];
    return result;
  }
  if (kind==='powershell') {
    const script=temporaryScript('ps1',Buffer.from('\uFEFF'+spec.prologue+command),options.tmpDir);
    result.args=[...spec.flags,'-File',script.file];
    result.cleanup=script.cleanup;
  } else {
    const script=temporaryScript('sh',Buffer.from(command+'\nexec '+kind+' -i\n'),options.tmpDir);
    result.args=['-l',script.file.replace(/\\/g,'/')];
    result.cleanup=script.cleanup;
  }
  return result;
}
module.exports={select,prepare};
