'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const records = require('./windows-state');

const {render} = require('./windows-image');
const frameSizes = Object.freeze([16,20,24,32,40,48,64,96,128,256]);

function encodeIco(frames) {
  if (!Array.isArray(frames) || !frames.length || frames.length>256) throw Error('Invalid ICO frame count');
  const header = Buffer.alloc(6 + frames.length*16);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(frames.length,4);
  const seen = new Set();
  let offset = header.length;
  for (const [i,{size,png}] of frames.entries()) {
    if (!Number.isInteger(size) || size<1 || size>256 || seen.has(size) ||
        !Buffer.isBuffer(png) || !png.length || offset+png.length>4194304) throw Error('Invalid ICO frame');
    seen.add(size);
    const at = 6+16*i;
    header[at] = header[at+1] = size===256 ? 0 : size;
    header.writeUInt16LE(1,at+4);
    header.writeUInt16LE(32,at+6);
    header.writeUInt32LE(png.length,at+8);
    header.writeUInt32LE(offset,at+12);
    offset += png.length;
  }
  return Buffer.concat([header,...frames.map(frame=>frame.png)]);
}
function toIco(png) {
  return encodeIco([{size:256,png}]);
}
function iconBytes(image) {
  return encodeIco(frameSizes.map(size=>({
    size,png:image.resize({width:size,height:size,quality:'best'}).toPNG(),
  })));
}
function inspectShortcut({shell,link,root,state,exe,profile},allowed=[state.icon]) {
  const same=(left,right)=>typeof left==='string' && path.isAbsolute(left) && !path.relative(left,right);
  if (!records.regular(link)) throw Error('找不到受管快捷方式');
  if (state.marker!==records.marker || !records.uuid.test(state.active) ||
      !same(exe,path.join(root,state.active,'Antigravity.exe'))) throw Error('请在当前已安装版本中换图标');
  const item=shell.readShortcutLink(link);
  if (item.description!==state.marker || !same(item.target,exe) || !same(item.cwd,path.dirname(exe)) ||
      item.args!=='--user-data-dir="'+profile+'"' || (item.iconIndex ?? 0)!==0 ||
      !allowed.some(name=>same(item.icon,name ? path.join(root,name) : exe))) {
    throw Error('桌面快捷方式与当前安装不一致，请先检查安装状态');
  }
  return item;
}
function managed() {
  const {app,shell}=require('electron');
  const root=path.join(process.env.LOCALAPPDATA,'HakimiDesktop');
  const profile=path.join(process.env.LOCALAPPDATA,'HakimiProfile');
  records.guard(profile);
  if (records.regular(records.journalFile(root))) throw Error('请先恢复未完成的安装');
  const context={root,profile,link:path.join(app.getPath('desktop'),'哈基米.lnk'),shell,
    state:records.readState(root),exe:process.execPath};
  inspectShortcut(context);
  return context;
}
// An icon-only transaction cannot repair a version switch. Leave pre-existing
// activation journals to deployment recovery with its full build verification.
function commitIcon(context,name) {
  const {root,link,state,shell,exe}=context;
  if (records.regular(records.journalFile(root))) throw Error('请先恢复未完成的安装');
  inspectShortcut(context);
  const after={...state,icon:name};
  return records.commit(root,state,after,(base,record)=>{
    if (record.active!==state.active) throw Error('请先恢复未完成的安装');
    const icon=record.icon ? path.join(base,record.icon) : exe;
    if (record.icon && !validIcon(icon,record.icon)) throw Error('图标校验失败');
    const current=inspectShortcut(context,record===after ? [state.icon] : [state.icon,name]);
    if (path.relative(current.icon,icon) && !shell.writeShortcutLink(link,'update',{icon,iconIndex:0})) {
      throw Error('快捷方式更新失败');
    }
    inspectShortcut(context,[record.icon]);
  });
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
function validIcon(file,name) {
  const st = records.regular(file);
  return st && st.size <= 4194304 && crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')+'.ico'===name;
}
async function apply(mode,selection) {
  if (mode!=='custom' && mode!=='restore') throw Error('无效的图标操作');
  const {app,BrowserWindow} = require('electron');
  const {root} = managed();
  // Use the exact pixels approved in this document, even if the source file changed.
  if (!selection?.current?.()) throw Error('图标选择已失效');
  const image = mode==='custom' ? selection.image : await app.getFileIcon(process.execPath,{size:'large'});
  if (!image || image.isEmpty() || !selection.current()) throw Error('请重新预览图标');
  records.withLock(root,()=>{
    records.checkSwitch(root);
    const context = managed();
    let name = null;
    if (mode==='custom') {
      const bytes = iconBytes(image);
      name = crypto.createHash('sha256').update(bytes).digest('hex')+'.ico';
      const icon = path.join(root,name);
      if (!records.regular(icon)) fs.writeFileSync(icon,bytes,{flag:'wx',flush:true});
    }
    commitIcon(context,name);
  });
  const windows = new Set(BrowserWindow?.getAllWindows?.() || []);
  try { for (const win of require('./utils').getHubWindows()) windows.add(win); } catch {}
  for (const win of windows) {
    // A closing window must not turn a committed shortcut into a failed swap.
    try { if (!win.isDestroyed?.()) win.setIcon?.(image); } catch {}
  }
  return {ok:true,supported:true,applied:true};
}
function restoreWindow(win) {
  const {root,state} = managed();
  if (state.icon) win.setIcon(imageFor(state,root));
}
module.exports = {inspectShortcut,commitIcon,toIco,encodeIco,iconBytes,frameSizes,render,apply,status,restoreWindow};
