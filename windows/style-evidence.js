'use strict';
// Exact comparison of screenshots from the same Windows browser build. The
// positive control is the upstream renderer, not a prior Windows screenshot.
const {isDeepStrictEqual:equal}=require('node:util');
const {inflateSync}=require('node:zlib');
const {imageRecord}=require('./layout-evidence');
const pin='450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe';
const assets={
  'meter-renderer.js':'b4eff6eef5a9abc4e60f11a8cbe76de0eca656bf',
  'meter-core.js':'7f9cbbbac03b3f0e4d553e09d1a8451b43638c23',
  'i18n/i18n-runtime.js':'985ce8b92dbf16226c107084b5034194ac55eeff',
  'i18n/zh-CN.json':'bb031b2d3fbc4bfc333e6685969cb03a2312d02e',
};
const matrix=[1,1.5,2].flatMap(scale=>['dark','light'].flatMap(theme=>
  ['context','history','remaining','minimized','shortcuts','speed','settings','palette','auto']
    .map(scene=>({scene,scale,theme,base:scene+'-'+theme+'-'+scale}))));
function expectedParts(scene) {
  const names=['badge','badge-pct-val','badge-speed','badge-cache','badge-tokens','token-amount'];
  if (scene==='minimized') names.push('model-quota-dot');
  else for (const id of ['progress','5h-progress','progress-fill','5h-progress-fill','display-mode','minimize','shortcuts-btn']) names.push('model-quota-'+id);
  if (scene==='platform') names.push('tab-nav','tab-0','tab-1','tab-2','close-window','new-window',
    'model-quota-accounts-btn','accounts-popover','acc-current-email','acc-btn-refresh','acc-btn-close');
  else if (scene==='shortcuts') names.push('model-shortcuts-popover','ms-close');
  else if (scene==='history') names.push('panel-tokens','close-tokens','t-total-val','t-total-sub','h-tab-daily');
  else if (scene!=='remaining' && scene!=='minimized') {
    names.push('panel','close','tab-ctx-session','tab-ctx-speed','tab-ctx-settings');
    if (scene==='context' || scene==='auto') names.push('speed-val','cache-val','key-used','key-limit','key-remaining');
    if (scene==='settings') names.push('btn-collapse-hakimi-upgrade');
    if (scene==='palette') names.push('swatch-ringUsed');
  }
  return names;
}
const platformSteps=['tab-strip','title-space','reverse-palette','meter-palette','long-title',
  'english-actions','chinese-actions','keyboard-focus','ctrl-tab','pointer-tab','picker-open','picker-preview',
  'picker-commit','picker-reset','no-automatic-read',
  'current-account','status-only','manual-read','theme-write-order'];
function validMeasurement(sample,{scene,theme,scale}) {
  const m=sample?.metrics, image=sample?.image;
  const captured=sample?.exit===0 || (sample?.exit===undefined && sample?.captured===true &&
    [0,1,2,3].includes(sample.index) && Number.isFinite(sample.elapsedMs));
  if (!captured || m?.ready!==true || m.scene!==scene || m.theme!==theme || m.scale!==scale ||
      !equal(m.viewport,[1440,960]) || !image || image.width!==1440*scale || image.height!==960*scale ||
      !/^[0-9a-f]{64}$/.test(image.sha256) || !m.parts) return false;
  if (scene==='platform' && (!equal(m.controls,platformSteps) ||
      ![m.navColor,m.accountColor].every(color=>typeof color==='string' && /^rgba?\(/.test(color) &&
        color!=='rgba(0, 0, 0, 0)'))) return false;
  if (scene==='auto' && (!Array.isArray(m.themeColors) || m.themeColors.length!==2 ||
      m.themeColors[0]===m.themeColors[1] || m.themeColors.some(c=>!/^rgb\(/.test(c)))) return false;
  const ids=expectedParts(scene);
  return Object.keys(m.parts).length===ids.length && ids.every(id=>{
    const {rect,css}=m.parts[id]||{};
    return Array.isArray(rect) && rect.length===4 && rect.every(Number.isFinite) && rect[0]>=-.01 && rect[1]>=-.01 &&
      rect[2]>0 && rect[3]>0 && rect[0]+rect[2]<=1440.01 && rect[1]+rect[3]<=960.01 &&
      Array.isArray(css) && css.length===16 && css.every(v=>typeof v==='string');
  });
}
// Chromium captures are non-interlaced 8-bit RGB or RGBA. Decode only in memory
// and only when the encoded PNG differs, to locate a change without masking it.
function pixels(bytes) {
  const meta=imageRecord(bytes);
  if (!meta || !meta.width || !meta.height || meta.width>2880 || meta.height>1920 ||
      bytes[24]!==8 || ![2,6].includes(bytes[25]) || bytes[26] || bytes[27] || bytes[28]) throw Error('Unsupported Chromium PNG');
  const channels=bytes[25]===2?3:4;
  const chunks=[];
  for (let i=8;i<bytes.length;) {
    const n=bytes.readUInt32BE(i);
    if (i+12+n>bytes.length) throw Error('Invalid capture chunk');
    if (bytes.toString('ascii',i+4,i+8)==='IDAT') chunks.push(bytes.subarray(i+8,i+8+n));
    i+=n+12;
  }
  const stride=channels*meta.width,size=(stride+1)*meta.height;
  const raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:size});
  if (raw.length!==size) throw Error('Invalid capture length');
  const dest=Buffer.alloc(stride*meta.height);
  for (let row=0,pos=0,j=0;row<meta.height;row++) {
    const f=raw[pos++];
    if (f>4) throw Error('Invalid PNG filter');
    for (let i=0;i<stride;i++,j++) {
      const left=i>=channels?dest[j-channels]:0;
      const above=row?dest[j-stride]:0;
      const corner=row && i>=channels?dest[j-stride-channels]:0;
      let v=0;
      if (f===1) v=left;
      if (f===2) v=above;
      if (f===3) v=(left+above)>>1;
      if (f===4) {
        const p=left+above-corner;
        const a=Math.abs(p-left),b=Math.abs(p-above),c=Math.abs(p-corner);
        v=a<=b && a<=c ? left : b<=c ? above : corner;
      }
      dest[j]=raw[pos++]+v;
    }
  }
  return {width:meta.width,height:meta.height,channels,dest};
}
function difference(one,two,detail) {
  if (one.equals(two) && imageRecord(one)) return {changed:0,bounds:null};
  const a=pixels(one),b=pixels(two);
  if (a.width!==b.width || a.height!==b.height || a.channels!==b.channels) throw Error('Inconsistent PNG format');
  let changed=0,x0=a.width,y0=a.height,x1=-1,y1=-1;
  for (let i=0,n=0;i<a.dest.length;i+=a.channels,n++) {
    if (a.dest[i]===b.dest[i] && a.dest[i+1]===b.dest[i+1] && a.dest[i+2]===b.dest[i+2] &&
        (a.channels===3 || a.dest[i+3]===b.dest[i+3])) continue;
    changed++;
    const x=n%a.width,y=Math.floor(n/a.width);
    if (detail) {
      let delta=0;
      for (let j=0;j<a.channels;j++) delta=Math.max(delta,Math.abs(a.dest[i+j]-b.dest[i+j]));
      detail.maxChannel=Math.max(detail.maxChannel||0,delta);
      if (detail.examples.length<8) detail.examples.push([x,y,delta]);
    }
    x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  }
  return {changed,bounds:changed?[x0,y0,x1,y1]:null};
}
// Keep the full image delta. The only allowed textual divergence is the
// real Windows CLI / VS Code entry instead of unsupported regional controls.
// Require the measured text bounds, style and exact labels on both sides.
function labelDifference(item,first,second,delta) {
  if (!['settings','palette'].includes(item.scene) || !delta?.changed || !delta.bounds ||
      first?.text!=='⌨️ agy CLI 地区解锁' || second?.text!=='⌨️ agy CLI / VS Code' ||
      !Array.isArray(first.css) || first.css.length!==6 || !equal(first.css,second.css)) return false;
  const boxes=[first.rect,second.rect];
  if (!boxes.every(r=>Array.isArray(r) && r.length===4 && r.every(Number.isFinite) &&
      r[0]>=0 && r[1]>=0 && r[2]<=1440 && r[3]<=960 && r[0]<r[2] && r[1]<r[3] &&
      r[2]-r[0]<=180 && r[3]-r[1]<=26)) return false;
  if (first.rect[0]!==second.rect[0] || first.rect[1]!==second.rect[1] || first.rect[3]!==second.rect[3]) return false;
  const [x,y,right,bottom]=delta.bounds;
  return x>=Math.floor(first.rect[0]*item.scale)-1 && y>=Math.floor(first.rect[1]*item.scale)-1 &&
    right<=Math.ceil(Math.max(first.rect[2],second.rect[2])*item.scale)+1 &&
    bottom<=Math.ceil(first.rect[3]*item.scale)+1;
}
function compare(item,upstream,windows,a,b) {
  const valid=[upstream,windows].every(v=>validMeasurement(v,item)) &&
    equal(imageRecord(a),upstream.image) && equal(imageRecord(b),windows.image);
  const parts=expectedParts(item.scene).filter(name=>!equal(upstream?.metrics?.parts?.[name],windows?.metrics?.parts?.[name]));
  const detail={examples:[],maxChannel:0};
  const delta=valid?difference(a,b,detail):null;
  if (delta?.changed) delta.detail=detail;
  if (!equal(upstream?.metrics?.themeColors,windows?.metrics?.themeColors)) parts.push('auto-theme');
  const platformLabel=valid && !parts.length && labelDifference(item,upstream.metrics.cli,windows.metrics.cli,delta);
  return {...item,valid,delta,parts,platformLabel,passed:valid && delta.changed===0 && !parts.length};
}
module.exports={pin,assets,matrix,platformSteps,expectedParts,validMeasurement,difference,labelDifference,compare};

// The initial measurement and all three later observations are fixed in
// advance. A later match never cancels an initial mismatch.
function fixedSeries(item,one,two) {
  if (![one,two].every(side=>Array.isArray(side?.series) && side.series.length===4 &&
    side.series.every(({sample},i)=>sample?.index===i && sample.captured===true &&
      Number.isFinite(sample.elapsedMs) && (i===0 || sample.elapsedMs>side.series[i-1].sample.elapsedMs)))) {
    throw Error('Incomplete frame series');
  }
  const inspect=(a,b)=>{
    const result=compare(item,a.sample,b.sample,a.bytes,b.bytes);
    return {valid:result.valid,parts:result.parts,delta:result.delta,passed:result.passed,label:result.platformLabel,
      sha256:[a.sample.image?.sha256,b.sample.image?.sha256]};
  };
  const observations=one.series.map((a,i)=>inspect(a,two.series[i]));
  const continuity=side=>side.series.slice(1).map((row,i)=>inspect(side.series[i],row));
  const upstream=continuity(one),windows=continuity(two);
  const unchanging=rows=>rows.every(row=>row.passed);
  const exact=unchanging(observations) && unchanging(upstream) && unchanging(windows);
  const labels=observations.every(row=>row.label) && unchanging(upstream) && unchanging(windows);
  return {observations,upstream,windows,exact,labels,
    stable:unchanging(observations.slice(1)) && unchanging(upstream.slice(1)) && unchanging(windows.slice(1))};
}
module.exports.fixedSeries=fixedSeries;
