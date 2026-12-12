'use strict';
const fs = require('node:fs');
const path = require('node:path').win32;

// Never execute a discovery command or resolve an application from the opened
// project. Only well-known executables in local installation directories.
function localPath(file,directory=false) {
  if (!/^[a-z]:\\/i.test(file)) return false;
  let item=path.parse(file).root;
  try {
    for (const part of file.slice(item.length).split('\\')) {
      item=path.join(item,part);
      const stat=fs.lstatSync(item);
      if (stat.isSymbolicLink() || (item===file && !directory ? !stat.isFile() : !stat.isDirectory())) return false;
    }
    return true;
  } catch {return false;}
}
const editors = [
  ['vscode','Microsoft VS Code/Code.exe'],
  ['vscode-insiders','Microsoft VS Code Insiders/Code - Insiders.exe'],
  ['cursor','Cursor/Cursor.exe'],
  ['windsurf','Windsurf/Windsurf.exe'],
  ['trae','Trae/Trae.exe'],
  ['zed','Zed/zed.exe'],
  ['sublime','Sublime Text/subl.exe','Sublime Text 3/subl.exe'],
  ['android-studio','Android/Android Studio/bin/studio64.exe']
];
const jetbrains = [
  ['idea','IntelliJ IDEA','idea64.exe'],['pycharm','PyCharm','pycharm64.exe'],
  ['webstorm','WebStorm','webstorm64.exe'],['goland','GoLand','goland64.exe'],
  ['clion','CLion','clion64.exe'],['rider','Rider','rider64.exe'],
  ['phpstorm','PhpStorm','phpstorm64.exe'],['datagrip','DataGrip','datagrip64.exe']
];

function discover(options,catalog) {
  const env=options.env || process.env;
  const local=p=>typeof p==='string' && /^[a-z]:[\\/]/i.test(p);
  const roots=[...new Set([local(env.LOCALAPPDATA) && path.join(env.LOCALAPPDATA,'Programs'),
    env.ProgramW6432,env.ProgramFiles,env['ProgramFiles(x86)']].filter(local))];
  const system=local(env.SystemRoot) ? path.join(env.SystemRoot,'System32') : null;
  const items=[];
  const exists=options.exists && options.exists!==fs.existsSync ? options.exists : localPath;
  const match=(id,paths,extra={})=>{
    let command;
    try { command=paths.find(file=>local(file) && exists(file)); } catch {return;}
    if (!command) return;
    const known=catalog.find(spec=>spec.id===id);
    const kind=extra.kind || known?.kind || 'editor';
    const style=extra.style || known?.style;
    items.push({id,command,kind,style,label:extra.label || known?.label || id,
      icon:known?.icon || (kind==='terminal'?'terminal':'editor'),
      supportsLineJump:kind==='editor' && ['vscode','zed','sublime','jetbrains'].includes(style)});
  };
  const candidates=names=>roots.flatMap(root=>names.map(name=>path.join(root,name)));
  for (const [id,...paths] of editors) match(id,candidates(paths));
  const directories=[];
  for (const root of [...roots.map(p=>path.join(p,'JetBrains')),...roots]) {
    try {
      if ((!options.readdir || options.readdir===fs.readdirSync) && !localPath(root,true)) continue;
      const entries=(options.readdir || fs.readdirSync)(root,{withFileTypes:true});
      const names=entries.filter(d=>typeof d==='string' || d.isDirectory() && !d.isSymbolicLink())
        .map(d=>typeof d==='string'?d:d.name).filter(n=>!/[\\/:]/.test(n));
      names.sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
      for (const name of names) directories.push({root,name});
    } catch {}
  }
  for (const [id,prefix,exe] of jetbrains) {
    const choices=directories.filter(({name})=>name===prefix || name.startsWith(prefix+' ') || name.startsWith(prefix+'-'));
    match(id,choices.map(({root,name})=>path.join(root,name,'bin',exe)));
  }
  if (system) {
    match('notepad',[path.join(system,'notepad.exe')],{label:'Notepad',style:'plain'});
    match('powershell',[path.join(system,'WindowsPowerShell/v1.0/powershell.exe')],
      {label:'Windows PowerShell',style:'windows-terminal',kind:'terminal'});
  }
  match('pwsh',candidates(['PowerShell/7/pwsh.exe']),{label:'PowerShell 7',style:'windows-terminal',kind:'terminal'});
  match('wezterm',candidates(['WezTerm/wezterm-gui.exe']),{style:'windows-wezterm',kind:'terminal'});
  match('alacritty',candidates(['Alacritty/alacritty.exe']),{style:'windows-alacritty',kind:'terminal'});
  return items;
}

function confirmSpawn(child,result,failureStatus) {
  return new Promise(resolve=>{
    const fail=()=>resolve({ok:false,status:failureStatus,error:'无法启动所选应用，请确认安装位置和访问权限'});
    if (!child?.once) return fail();
    child.once('error',fail);
    child.once('spawn',()=>{
      child.unref?.();
      resolve(result);
    });
  });
}
module.exports={discover,confirmSpawn};
