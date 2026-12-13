'use strict';
// Observe only executable paths under a managed installation. No window
// titles, command lines, profile data, foreground changes or termination.
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {guard}=require('../payload/dist/windows-state');

function imageNames(dir) {
  guard(dir);
  const names=new Set(['antigravity']);
  function visit(base) {
    for (const entry of fs.readdirSync(base,{withFileTypes:true})) {
      if (entry.isSymbolicLink()) throw Error('Cannot inspect linked installation');
      if (entry.isDirectory()) visit(path.join(base,entry.name));
      else if (entry.isFile() && /\.exe$/i.test(entry.name)) {
        const name=entry.name.slice(0,-4).toLowerCase();
        if (!name.trim()) throw Error('Unexpected executable name');
        names.add(name);
      }
    }
  }
  if (fs.existsSync(dir)) visit(dir);
  const values=[...names].sort();
  if (JSON.stringify(values).length>12000) throw Error('Too many executable names to inspect');
  return values;
}

function observe(dir,pid=0) {
  if (!Number.isSafeInteger(pid) || pid<0 || pid>0x7fffffff) throw Error('Invalid window owner');
  guard(dir);
  const shell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
  // Window polling only needs the target EXE. Removal, cold replacement and
  // exit checks also require every installed background program to be idle.
  const names=pid ? ['antigravity'] : imageNames(dir);
  const script=[
    "$ErrorActionPreference='Stop'",
    '$names = ConvertFrom-Json -InputObject $env:HK_INSPECT_NAMES',
    '$root = $env:HK_INSPECT_DIR + [IO.Path]::DirectorySeparatorChar',
    '$count = 0',
    '$own = 0',
    'foreach ($name in $names) {',
    '  foreach ($item in [Diagnostics.Process]::GetProcessesByName($name)) {',
    '    try {',
    '      if ($item.HasExited) { continue }',
    '      $file = $item.MainModule.FileName',
    '      if (!$file) { throw "Cannot check executable" }',
    '      if (!$file.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)) { continue }',
    '      $count++',
    '      if ($item.Id -eq [int]$env:HK_INSPECT_PID -and $file -eq $env:HK_INSPECT_EXE -and',
    '          $item.MainWindowHandle -ne 0 -and $item.Responding) { $own = 1 }',
    '    } catch { if (!$item.HasExited) { throw } } finally { $item.Dispose() }',
    '  }',
    '}',
    '[string]$count + "," + [string]$own',
  ].join('\n');
  const result=spawnSync(shell,['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,encoding:'utf8',timeout:15000,
    env:{...process.env,HK_INSPECT_NAMES:JSON.stringify(names),HK_INSPECT_DIR:path.resolve(dir),
      HK_INSPECT_EXE:path.join(dir,'Antigravity.exe'),HK_INSPECT_PID:String(pid)},
  });
  const match=result.status===0 && /^(\d+),([01])$/.exec(result.stdout.trim());
  if (!match) throw Object.assign(Error('Cannot confirm installed process or application window status'),{code:'PROCESS_OBSERVATION'});
  return {count:Number(match[1]),responding:match[2]==='1'};
}
// Every managed version points at the same isolated user data. A failed
// upgrade may have restored the old shortcut while the rejected candidate
// still owns the profile. Include discarded, older and unnamed copies too.
function profileIdle(root,probe=observe) {
  guard(root);
  return !fs.existsSync(root) || probe(root).count===0;
}
function startIfIdle(root,start,probe=observe) {
  if (!profileIdle(root,probe)) throw Error('请先正常退出当前客户端');
  return start();
}
module.exports={observe,imageNames,profileIdle,startIfIdle};
