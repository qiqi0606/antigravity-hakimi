'use strict';
// Version discovery uses the upstream Atom / public Git web comparison.
// The branch maintainer promotes the exact manifest from a successful run.
// A missing or stale manifest never authorizes execution of downloaded code.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {defaultHttpRequest}=require('../payload/dist/hakimi-builder');
const {guard}=require('../payload/dist/windows-state');
const {files,linkAssembly,identify,writeManifest}=require('./toolset');
const {digest}=require('../payload/dist/windows-integrity');

const repo='qiqi0606/antigravity-hakimi';
const manifestPath='windows/verified-source.json';
const maxBytes=16*1024*1024;
const packingInputs=Object.freeze([
  'windows/HakimiLink.cs',...(files.includes(linkAssembly)?[linkAssembly]:[]),
  'scripts/pack-hakimi-asar.js','windows/toolset.js','windows/deploy.js','windows/publication.js','windows/removal.js',
  'payload/dist/hakimi-asar-packer.js','payload/dist/asar-engine.js',
  'payload/dist/modular-installer.js','payload/dist/modules-config.js','payload/dist/windows-icon-selection.js',
  'payload/dist/windows-integrity.js','payload/dist/windows-state.js','payload/dist/windows-local.js',
]);
const sha256=data=>createHash('sha256').update(data).digest('hex');
const rawUrl=(revision,file)=>'https://raw.githubusercontent.com/'+repo+'/'+revision+'/'+file;

async function publicBytes(request,revision,file,limit) {
  const url=rawUrl(revision,file);
  const res=await request(url,{headers:{},timeoutMs:30000,maxBytes:limit+1,maxRedirects:0,allowUrlFn:value=>value===url});
  if (res.status!==200 || res.truncated || !Buffer.isBuffer(res.buffer) || !res.buffer.length || res.buffer.length>limit) {
    throw Error(file===manifestPath ? 'Windows 分支尚未确认可用的 CI 构建' : 'Windows 分支文件不完整或不可用');
  }
  return res.buffer;
}

function selectFiles(proof,revision,branch,base=path.resolve(__dirname,'..')) {
  identify(revision,branch);
  if (!proof || proof.schema!==1 || proof.repository!==repo || proof.branch!==branch ||
      proof.workflow!=='windows-parity.yml' || proof.runner!=='windows-2022' || proof.event!=='push' ||
      !Number.isSafeInteger(proof.run) || proof.run<1 || !Number.isSafeInteger(proof.attempt) || proof.attempt<1 ||
      proof.desktopControls!==true || proof.accountRefresh!==true || proof.rendererCurrent!==true || proof.source===revision ||
      !Array.isArray(proof.files) || proof.files.length!==files.length) throw Error('无效的 Windows 构建记录');
  identify(proof.source,branch);
  const rows=[];
  let total=0;
  for (const [i,name] of files.entries()) {
    const file=proof.files[i];
    if (file?.path!==name || !Number.isSafeInteger(file.size) || file.size<1 || file.size>maxBytes ||
        typeof file.sha256!=='string' || !/^[a-f0-9]{64}$/.test(file.sha256)) throw Error('Windows 文件集合不匹配');
    total+=file.size;
    if (total>64*1024*1024) throw Error('Windows 工具包过大');
    if (packingInputs.includes(name) && digest(path.join(base,name))!==file.sha256) {
      throw Error('打包工具已变更，请改用新版经验证的 Windows 构建工具');
    }
    rows.push(file);
  }
  if (!packingInputs.every(name=>files.includes(name))) throw Error('缺少打包组件');
  return rows;
}

async function fetchVerifiedSource(destination,revision,branch,progress=()=>{},request=defaultHttpRequest) {
  identify(revision,branch);
  guard(destination);
  if (fs.existsSync(destination)) throw Error('Expected new source directory');
  progress('source_check');
  const proof=JSON.parse((await publicBytes(request,revision,manifestPath,256*1024)).toString('utf8'));
  const rows=selectFiles(proof,revision,branch);
  fs.mkdirSync(destination);
  let index=0,done=0;
  const total=rows.reduce((n,r)=>n+r.size,0)*2;
  progress('source_download',0,total);
  let failed;
  async function take() {
    while (!failed && index<rows.length) {
      const row=rows[index++];
      try {
        let data;
        // Check both immutable revisions. A subsequent edit on the branch
        // cannot silently reuse an earlier build record for different bytes.
        for (const commit of [proof.source,revision]) {
          // Only the hosted compiler creates the shell helper. Never fetch
          // executable bytes from a source revision. Its reviewed C# input
          // must match in both commits and the installed build as well.
          if (row.path===linkAssembly) {
            const local=path.join(__dirname,'HakimiLink.exe');
            if (require('../payload/dist/windows-state').regular(local)?.size!==row.size) throw Error('安装的快捷方式组件不完整');
            data=fs.readFileSync(local);
          } else data=await publicBytes(request,commit,row.path,row.size);
          if (data.length!==row.size || sha256(data)!==row.sha256) throw Error('Windows 文件与确认的构建不符');
          done+=data.length;
          progress('source_download',done,total);
        }
        const file=path.join(destination,row.path);
        guard(file);
        fs.mkdirSync(path.dirname(file),{recursive:true});
        fs.writeFileSync(file,data,{flag:'wx'});
      } catch (error) {failed=error;}
    }
  }
  await Promise.all(Array.from({length:4},take));
  if (failed) throw failed;
  const manifest=writeManifest(destination,revision,branch);
  if (rows.some(row=>manifest.sha256[row.path]!==row.sha256)) throw Error('暂存工具发生变化');
  return manifest;
}
module.exports={selectFiles,fetchVerifiedSource,packingInputs,repo,manifestPath};

