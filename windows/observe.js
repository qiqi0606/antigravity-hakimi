'use strict';
// Observe only our own executable path. No window titles, command lines,
// profile data, user input, foreground changes, or process termination.
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const {guard} = require('../payload/dist/windows-state');

function observe(dir,pid=0) {
  if (!Number.isSafeInteger(pid) || pid<0) throw Error('Invalid window owner');
  guard(dir);
  const shell = path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
  const script = [
    "$ErrorActionPreference='Stop'",
    '$items=@(Get-Process -Name Antigravity -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:HK_INSPECT_EXE })',
    '$own=@($items | Where-Object { $_.Id -eq [int]$env:HK_INSPECT_PID -and $_.MainWindowHandle -ne 0 -and $_.Responding })',
    '[string]$items.Count + "," + [string]$own.Count',
  ].join('; ');
  const result = spawnSync(shell,['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,encoding:'utf8',timeout:10000,
    env:{...process.env,HK_INSPECT_EXE:path.join(dir,'Antigravity.exe'),HK_INSPECT_PID:String(pid)},
  });
  const match = result.status===0 && /^(\d+),([01])$/.exec(result.stdout.trim());
  if (!match) throw Error('Cannot confirm application window status');
  return {count:Number(match[1]),responding:match[2]==='1'};
}
module.exports = {observe};
