'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const records = require('./windows-state');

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
  if (!records.regular(link)) throw Error('找不到受管快捷方式');
  const state = records.readState(root);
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
  if (!records.regular(icon) || !validIcon(icon,state.icon)) throw Error('图标文件已更改');
  const image = require('electron').nativeImage.createFromPath(icon);
  if (image.isEmpty()) throw Error('无法读取图标');
  return image;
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
function validIcon(file,name) {
  const st = records.regular(file);
  return st && st.size <= 4194304 && crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')+'.ico'===name;
}
async function apply(mode,payload) {
  if (mode!=='custom' && mode!=='restore') throw Error('无效的图标操作');
  const {shell,app,BrowserWindow} = require('electron');
  const {root} = managed();
  const image = mode==='custom' ? render(payload).image : await app.getFileIcon(process.execPath,{size:'large'});
  records.withLock(root,()=>{
    const {state,link} = managed();
    function change(base,record) {
      if (record.active!==state.active) throw Error('请先恢复未完成的安装');
      const icon = record.icon ? path.join(base,record.icon) : process.execPath;
      if (record.icon && !validIcon(icon,record.icon)) throw Error('图标校验失败');
      if (!shell.writeShortcutLink(link,'update',{icon,iconIndex:0})) throw Error('快捷方式更新失败');
    }
    records.recover(root,change);
    let name = null;
    if (mode==='custom') {
      const bytes = toIco(image.toPNG());
      name = crypto.createHash('sha256').update(bytes).digest('hex')+'.ico';
      const icon = path.join(root,name);
      if (!records.regular(icon)) fs.writeFileSync(icon,bytes,{flag:'wx',flush:true});
    }
    records.commit(root,state,{...state,icon:name},change);
  });
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.setIcon(image);
  }
  return {ok:true,applied:true};
}
function restoreWindow(win) {
  const {root,state} = managed();
  if (state.icon) win.setIcon(imageFor(state,root));
}
module.exports = {toIco,render,apply,status,restoreWindow};
