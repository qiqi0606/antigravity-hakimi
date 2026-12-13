'use strict';
// Only the public fork's hosted Windows runner builds or opens the installer.
// The test receives a complete offline toolset in a new directory, not the
// repository tree. Only our two locally compiled files can be packaged later.
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {digest}=require('../payload/dist/windows-integrity');
const {guard,regular}=require('../payload/dist/windows-state');
const {assemble}=require('./package-tools');
const {identify,manifest}=require('./toolset');
const {imageRecord}=require('./layout-evidence');
const {nativeGate,readNative,executable,deliverables}=require('./native-evidence');

function compileArgs(source,refs,output,list) {
  const libraries=['mscorlib','System','System.Core','System.Xml','System.Xaml','System.Configuration',
    'WindowsBase','PresentationCore','PresentationFramework','UIAutomationTypes','UIAutomationProvider'];
  return [
    '/nologo','/noconfig','/nostdlib+','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
    '/win32manifest:'+path.join(source,'app.manifest'),'/resource:'+path.join(source,'Window.xaml')+',Hakimi.Window.xaml',
    '/resource:'+list+',Hakimi.Files','/out:'+path.join(output,executable),
    ...libraries.map(name=>'/reference:'+path.join(refs,name+'.dll')),
    ...['Bridge.cs','Messages.cs','Program.cs','SetupWindow.cs'].map(file=>path.join(source,file)),
  ];
}
function recordList(tools,manifestHash) {
  const entries=[...Object.entries(tools.sha256),[manifest,manifestHash]];
  if (!entries.some(([key])=>key==='windows/setup.js') || entries.some(([key,hash])=>
      !/^[a-zA-Z0-9_./-]+$/.test(key) || key.split('/').some(k=>!k || k==='.' || k==='..') ||
      !/^[a-f0-9]{64}$/.test(hash))) throw Error('Unexpected native tool input');
  return tools.revision+'\n'+entries.map(([key,hash])=>hash+' '+key).join('\n')+'\n';
}
function build(env) {
  if (process.platform!=='win32' || process.arch!=='x64' || env.GITHUB_ACTIONS!=='true' ||
      env.RUNNER_ENVIRONMENT!=='github-hosted' || env.HK_PUBLIC!=='true' ||
      env.GITHUB_REPOSITORY!=='qiqi0606/antigravity-hakimi') throw Error('Hosted Windows build only');
  const {revision,branch}=identify(env.GITHUB_SHA,env.GITHUB_REF_NAME);
  const base=path.resolve(__dirname,'..');
  const output=path.join(base,'artifacts/native-setup');
  const evidence=path.join(base,'artifacts/verify/ci');
  const source=path.join(__dirname,'installer');
  const packageRoot=path.join(env.RUNNER_TEMP,'哈基米 Windows 工具');
  const observation=path.join(env.RUNNER_TEMP,'setup-observation');
  const fileList=path.join(env.RUNNER_TEMP,'embedded-files.txt');
  const compiler=path.join(env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  const refs=path.join(env['ProgramFiles(x86)'],'Reference Assemblies/Microsoft/Framework/.NETFramework/v4.8');
  for (const dir of [output,evidence,packageRoot,observation,fileList]) guard(dir);
  fs.mkdirSync(output);
  fs.mkdirSync(observation);
  const record={commit:revision,target:'net48-x64',authenticode:false,compilerExit:null,windowExit:null,files:{}};
  const save=()=>fs.writeFileSync(path.join(evidence,'setup.json'),JSON.stringify(record,null,2));
  save();
  const tools=assemble(base,packageRoot,revision,branch);
  record.manifest=digest(path.join(packageRoot,manifest));
  fs.writeFileSync(fileList,recordList(tools,record.manifest),{flag:'wx'});
  const compile=spawnSync(compiler,compileArgs(source,refs,output,fileList),{
    cwd:base,shell:false,windowsHide:true,encoding:'utf8',timeout:60000,stdio:['ignore','pipe','pipe'],
  });
  record.compilerExit=compile.status;
  save();
  if (compile.error || compile.status!==0 || compile.signal) {
    // Preserve source locations and compiler codes, without absolute paths.
    const notes=(String(compile.stdout)+'\n'+String(compile.stderr)).match(
      /(?:[A-Za-z]+\.cs\([0-9,]+\):\s*)?(?:error|warning) CS\d{4}/gi) || [];
    console.error('Framework compiler diagnostics:',notes.slice(0,40).join(', '),compile.error?.code || '');
    throw Error('Native installer compilation failed');
  }
  fs.copyFileSync(path.join(source,'app.config'),path.join(output,executable+'.config'),fs.constants.COPYFILE_EXCL);
  for (const name of deliverables) {
    const binary=path.join(output,name);
    const dest=path.join(packageRoot,name);
    if (!regular(binary)) throw Error('Missing Windows installer output');
    fs.copyFileSync(binary,dest,fs.constants.COPYFILE_EXCL);
    record.files[name]=digest(binary);
    if (digest(dest)!==record.files[name]) throw Error('Installer copy changed');
  }
  save();
  const probe=spawnSync(path.join(packageRoot,executable),['--verify-window'],{
    // This is a WinExe on the isolated runner. Let WPF create its real
    // non-activating window instead of hiding the first ShowWindow call.
    cwd:packageRoot,shell:false,windowsHide:false,timeout:75000,stdio:'ignore',
    env:{...env,HK_SETUP_NODE:process.execPath},
  });
  record.windowExit=probe.status;
  save();
  const steps=path.join(observation,'window.txt'),picture=path.join(observation,'window.png');
  if (regular(steps)) {
    const raw=fs.readFileSync(steps,'utf8');
    record.checks=raw.trimEnd().split(/\r?\n/);
    if (!record.checks.every(s=>/^[a-zA-Z-]{2,40}$/.test(s))) throw Error('Unexpected installer check');
    fs.writeFileSync(path.join(evidence,'setup-checks.txt'),raw,{flag:'wx'});
  }
  if (regular(picture)) {
    const bytes=fs.readFileSync(picture);
    record.screenshot=imageRecord(bytes);
    if (record.screenshot) fs.writeFileSync(path.join(evidence,'setup-window.png'),bytes,{flag:'wx'});
  }
  save();
  if (probe.error || probe.signal || !nativeGate(readNative(evidence),revision)) {
    throw Error('Incomplete Windows setup observations');
  }
  console.log('WPF setup checks recorded:',record.checks.length);
}
if (require.main===module) build(process.env);
module.exports={compileArgs,recordList};
