'use strict';

// Serialized into the Windows isolated preload. Keep this self-contained.
// No renderer-supplied path or legacy File.path fallback can grant access.
function windowsIconBridge(electron,win) {
  const invoke=(action,data)=>electron.ipcRenderer.invoke('context-meter:hakimi-icon-'+action,data);
  let pending=null;
  let drop=null;
  win.addEventListener('drop',event=>{
    drop=null;
    if (!event.isTrusted) return;
    const nodes=event.composedPath();
    const zone=nodes.find(node=>node?.id==='hakimi-icon-dropzone');
    if (!zone || zone.getRootNode()?.host?.id!=='ag-context-meter') return;
    const file=event.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      const path=electron.webUtils.getPathForFile(file);
      if (!path) return;
      const entry={path};
      drop=entry;
      win.setTimeout(()=>{ if (drop===entry) drop=null; },0);
    } catch {}
  },true);
  return {
    getFilePathForDrop() {
      if (!drop) return '';
      const {path}=drop;
      drop=null;
      pending=invoke('drop',path).catch(()=>null);
      return path;
    },
    pickHakimiIconFile() {
      pending=null;
      return invoke('pick');
    },
    async previewHakimiIcon(payload) {
      if (pending) {
        const selected=pending;
        const result=await selected;
        if (!result?.ok || pending!==selected) return {ok:false,error:'请重新拖入本地图片'};
      }
      return invoke('preview',payload);
    },
    applyHakimiIcon:payload=>invoke('apply',payload),
    restoreHakimiIcon:()=>invoke('restore'),
    clearHakimiIconSelection() {
      drop=null;
      pending=null;
      return invoke('clear').catch(()=>null);
    },
  };
}

function createSelections() {
  const rows=new WeakMap();
  const pending=new WeakMap();
  const stale=()=>Error('请在当前窗口重新选择并预览图标');
  function clear(owner) {
    rows.delete(owner);
    pending.delete(owner);
  }
  function select(owner,inputPath,current) {
    if (!current() || typeof inputPath!=='string' || !/^[a-zA-Z]:[\\/][^:\0]+$/.test(inputPath)) throw stale();
    clear(owner);
    rows.set(owner,{inputPath,current});
    return {ok:true};
  }
  async function pick(owner,current,chooser) {
    if (!current()) throw stale();
    const token={};
    pending.set(owner,token);
    try {
      const result=await chooser();
      if (!current() || pending.get(owner)!==token) throw stale();
      // Canceling the system picker leaves the previously previewed icon alone.
      if (result?.ok && !result.canceled) select(owner,result.filePath,current);
      return result;
    } finally {
      if (pending.get(owner)===token) pending.delete(owner);
    }
  }
  function selected(owner,payload) {
    const row=rows.get(owner);
    if (!row || !row.current() || payload?.inputPath!==row.inputPath) throw stale();
    return row;
  }
  async function preview(owner,payload,render) {
    const row=selected(owner,payload);
    const rawIcon=payload.rawIcon===true;
    const request={rawIcon};
    row.request=request;
    const result=await render({inputPath:row.inputPath,rawIcon});
    if (rows.get(owner)!==row || row.request!==request || !row.current()) throw stale();
    if (result?.preview?.ok && result.image) request.image=result.image;
    return result.preview;
  }
  function prepared(owner,payload) {
    const row=selected(owner,payload);
    const request=row.request;
    if (!request?.image || request.rawIcon!==(payload.rawIcon===true)) throw stale();
    const current=()=>rows.get(owner)===row && row.request===request && row.current();
    return {image:request.image,current};
  }
  return {clear,select,pick,preview,prepared};
}

module.exports={windowsIconBridge,createSelections,selections:createSelections()};
