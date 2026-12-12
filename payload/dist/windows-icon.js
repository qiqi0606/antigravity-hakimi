'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { assertNotOfficialAntigravityApp } = require('./asar-engine');

function toIco(png) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(1,4);
  // Width and height zero denote a 256px frame.
  header.writeUInt16LE(1,10);
  header.writeUInt16LE(32,12);
  header.writeUInt32LE(png.length,14);
  header.writeUInt32LE(22,18);
  return Buffer.concat([header,png]);
}
function managed() {
  const {app,shell} = require('electron');
  const root = path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  const file = path.join(root,'installation.json');
  const link = path.join(app.getPath('desktop'),'哈基米.lnk');
  for (const p of [root,file,link]) {
    assertNotOfficialAntigravityApp(p,'change icon');
    if (fs.lstatSync(p).isSymbolicLink()) throw Error('不支持重定向的图标目标');
  }
  const state = JSON.parse(fs.readFileSync(file,'utf8'));
  const shortcut = shell.readShortcutLink(link);
  if (state.marker !== 'hakimi-windows-x64-v1' || shortcut.description !== state.marker ||
      !/^[a-f0-9-]{36}$/.test(state.active) ||
      path.relative(path.join(root,state.active,'Antigravity.exe'),process.execPath) ||
      path.relative(shortcut.target,process.execPath)) throw Error('请在当前已安装版本中换图标');
  return {root,file,link,state,shortcut};
}
function imageFor(state,root) {
  if (!state.icon) return null;
  if (!/^[a-f0-9]{64}\.ico$/.test(state.icon)) throw Error('无效的图标路径');
  const icon = path.join(root,state.icon);
  if (fs.lstatSync(icon).isSymbolicLink()) throw Error('图标路径无效');
  return require('electron').nativeImage.createFromPath(icon);
}
async function status() {
  try {
    const {root,state} = managed();
    const image = imageFor(state,root) || await require('electron').app.getFileIcon(process.execPath,{size:'large'});
    return { ok:true,supported:true,exists:true,isCustomIcon:!!state.icon,canRestoreDefault:true,currentIconDataUrl:image.toDataURL() };
  } catch(error) { return {ok:false,supported:false,error:error.message}; }
}
function render({inputPath,rawIcon}) {
  if (!/^[A-Za-z]:[\\/].+\.(png|jpe?g)$/i.test(inputPath)) throw Error('请选择本地 PNG 或 JPEG 文件');
  const stat = fs.lstatSync(inputPath);
  if (!stat.isFile() || stat.size > 50*1024*1024) throw Error('无效的图片文件或超过 50MB');
  const {nativeImage} = require('electron');
  const source = nativeImage.createFromBuffer(fs.readFileSync(inputPath));
  if (source.isEmpty()) throw Error('无法读取图片');
  const {width:w,height:h} = source.getSize();
  const size = rawIcon ? 256 : 216;
  const scale = size / Math.max(w,h);
  const width = Math.max(1,Math.round(w*scale)), height = Math.max(1,Math.round(h*scale));
  const data = source.resize({width,height,quality:'best'}).toBitmap();
  const result = Buffer.alloc(256*256*4);
  for (let y=0; y<height; ++y) {
    for (let x=0; x<width; ++x) {
      const dx = Math.max(0, Math.abs(x-(width-1)/2)-width/2+38);
      const dy = Math.max(0, Math.abs(y-(height-1)/2)-height/2+38);
      if (!rawIcon && Math.min(width,height)>76 && dx*dx+dy*dy>38*38) continue;
      const start = (y*width+x)*4;
      const target = (Math.floor((256-height)/2)+y)*256+Math.floor((256-width)/2)+x;
      data.copy(result,target*4,start,start+4);
    }
  }
  const image = nativeImage.createFromBitmap(result,{width:256,height:256});
  return {image,preview:{ok:true,supported:true,fileName:path.basename(inputPath),w,h,mode:rawIcon?'raw':'masked',dataUrl:image.toDataURL()}};
}
async function apply(mode,payload) {
  const {shell,app,BrowserWindow} = require('electron');
  const {state,file,root,link,shortcut} = managed();
  let icon = process.execPath;
  let name = null;
  if (mode === 'custom') {
    const bytes = toIco(render(payload).image.toPNG());
    name = crypto.createHash('sha256').update(bytes).digest('hex')+'.ico';
    icon = path.join(root,name);
    assertNotOfficialAntigravityApp(icon,'write icon');
    if (!fs.existsSync(icon)) fs.writeFileSync(icon,bytes,{flag:'wx'});
    if (fs.lstatSync(icon).isSymbolicLink() || !fs.readFileSync(icon).equals(bytes)) throw Error('图标校验失败');
  }
  const temp = file+'.'+crypto.randomUUID();
  fs.writeFileSync(temp,JSON.stringify({...state,icon:name}),{flag:'wx'});
  if (!shell.writeShortcutLink(link,'update',{icon,iconIndex:0})) throw Error('快捷方式更新失败');
  try { fs.renameSync(temp,file); }
  catch (error) {
    shell.writeShortcutLink(link,'update',{icon:shortcut.icon || process.execPath,iconIndex:shortcut.iconIndex || 0});
    throw error;
  }
  const image = await app.getFileIcon(process.execPath,{size:'large'});
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.setIcon(name ? icon : image);
  }
  return {ok:true,applied:true};
}
function restoreWindow(win) {
  const {root,state} = managed();
  if (state.icon) win.setIcon(imageFor(state,root));
}
module.exports = {toIco,render,apply,status,restoreWindow};
