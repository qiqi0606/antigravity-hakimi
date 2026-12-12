'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const pixels = require('../payload/dist/windows-image');
const icon = require('../payload/dist/windows-icon');
const manager = require('../payload/dist/hakimi-icon-manager');

test('Windows dialog matches baseline image types and handles cancellation',async()=>{
  let options;
  const electronOverride={dialog:{showOpenDialog:async input=>{options=input;return {canceled:true};}}};
  const result=await manager.pickIconFileDialog(null,{platform:'win32',electronOverride});
  assert.equal(result.canceled,true);
  assert.deepEqual(options.filters[0].extensions,pixels.extensions);
  assert.deepEqual(options.filters[0].extensions,manager.SUPPORTED_ICON_EXTENSIONS);
});
test('Windows preview reports failure without reading remote shares or alternate streams',async()=>{
  for (const inputPath of [String.raw`\\server\share\file.png`,String.raw`C:\a.txt:other.png`, '']) {
    const result=await manager.previewCustomIcon({inputPath},{platform:'win32'});
    assert.equal(result.ok,false);
    assert.equal(result.supported,true);
    assert.match(result.error,/本地图片/);
  }
});
test('Windows icon crop, padding and alpha threshold match the baseline',()=>{
  assert.deepEqual(pixels.cropBox(9,4),{x:2,y:0,width:4,height:4});
  assert.deepEqual(pixels.cropBox(4,7),{x:0,y:1,width:4,height:4});
  assert.deepEqual(pixels.maskGeometry(1024),{size:1024,inner:824,inset:100,radius:185});
  const bitmap=Buffer.alloc(36,15);
  bitmap[4*4+3]=255;
  assert.ok(pixels.transparentCorners(bitmap,3));
  for (const index of [0,2,6,8]) {
    bitmap[index*4+3]=16;
    assert.equal(pixels.transparentCorners(bitmap,3),false);
    bitmap[index*4+3]=15;
  }
  const {inner,inset}=pixels.maskGeometry(256);
  const frame=pixels.maskBitmap(Buffer.alloc(inner*inner*4,255),256);
  const alpha=(x,y)=>frame[(y*256+x)*4+3];
  assert.equal(alpha(128,128),255);
  assert.equal(alpha(128,inset-1),0);
  assert.equal(alpha(128,inset),255);
  assert.equal(alpha(inset,inset),0);
  assert.equal(alpha(255-inset,255-inset),0);
  assert.throws(()=>pixels.maskBitmap(Buffer.alloc(0),256));
});
test('ICO frames cover multiple Explorer and taskbar scales with distinct offsets',()=>{
  const result=icon.iconBytes({resize({width,height,quality}){
    assert.equal(width,height);
    assert.equal(quality,'best');
    return {toPNG:()=>Buffer.alloc(width,width%256)};
  }});
  assert.equal(result.readUInt16LE(4),icon.frameSizes.length);
  let offset=6+16*icon.frameSizes.length;
  for (const [i,size] of icon.frameSizes.entries()) {
    const p=6+16*i;
    assert.equal(result[p],size%256);
    assert.equal(result[p+1],size%256);
    assert.equal(result.readUInt16LE(p+4),1);
    assert.equal(result.readUInt16LE(p+6),32);
    assert.equal(result.readUInt32LE(p+8),size);
    assert.equal(result.readUInt32LE(p+12),offset);
    assert.deepEqual(result.subarray(offset,offset+size),Buffer.alloc(size,size%256));
    offset+=size;
  }
  assert.equal(result.length,offset);
  assert.throws(()=>icon.encodeIco([]));
  const frame={size:16,png:Buffer.alloc(3)};
  assert.throws(()=>icon.encodeIco([frame,frame]));
  assert.throws(()=>icon.encodeIco([{...frame,size:257}]));
});
test('ICNS directory selects the largest embedded square PNG and bounds every entry',()=>{
  const chunk=size=>{
    const buf=Buffer.alloc(32);
    buf.write('ic10');
    buf.writeUInt32BE(buf.length,4);
    Buffer.from([137,80,78,71,13,10,26,10]).copy(buf,8);
    buf.write('IHDR',20);
    buf.writeUInt32BE(size,24);
    buf.writeUInt32BE(size,28);
    return buf;
  };
  const large=chunk(1024);
  const data=Buffer.concat([Buffer.alloc(8),chunk(128),large,chunk(256)]);
  data.write('icns');
  data.writeUInt32BE(data.length,4);
  assert.deepEqual(pixels.extractIcns(data),large.subarray(8));
  assert.throws(()=>pixels.extractIcns(data.subarray(0,20)));
  data.writeUInt32BE(0,12);
  assert.throws(()=>pixels.extractIcns(data));
  data.writeUInt32BE(0xffffffff,12);
  assert.throws(()=>pixels.extractIcns(data));
});
test('Windows Imaging Component decodes a real two-pixel BMP and rejects corrupt input',
  {skip:process.platform!=='win32'},async()=>{
    // BITMAPINFOHEADER with two BGR pixels and two padding bytes.
    const bmp=Buffer.alloc(62);
    bmp.write('BM');
    bmp.writeUInt32LE(62,2);
    bmp.writeUInt32LE(54,10);
    bmp.writeUInt32LE(40,14);
    bmp.writeInt32LE(2,18);
    bmp.writeInt32LE(1,22);
    bmp.writeUInt16LE(1,26);
    bmp.writeUInt16LE(24,28);
    bmp.writeUInt32LE(8,34);
    bmp[54]=255;bmp[59]=255;
    const {w,h,png}=await pixels.decodeWic(bmp);
    assert.equal(w,2);
    assert.equal(h,1);
    assert.equal(png.readUInt32BE(16),1);
    assert.equal(png.readUInt32BE(20),1);
    await assert.rejects(pixels.decodeWic(Buffer.from([0,1,2])));
  });


function iconTransaction(t) {
  const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
  const records=require('../payload/dist/windows-state');
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'图标 状态 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const link=path.join(root,'test.lnk');
  fs.writeFileSync(link,'mock');
  const profile=path.join(root,'专用 用户');
  const state={marker:records.marker,active:crypto.randomUUID(),previous:null};
  records.atomic(path.join(root,'installation.json'),state);
  const exe=path.join(root,state.active,'Antigravity.exe');
  const item={target:exe,cwd:path.dirname(exe),args:'--user-data-dir="'+profile+'"',
    description:state.marker,icon:exe,iconIndex:0};
  const writes=[];
  const shell={readShortcutLink:()=>({...item}),writeShortcutLink:(file,op,values)=>{
    assert.equal(file,link);
    assert.equal(op,'update');
    writes.push(values);
    Object.assign(item,values);
    return true;
  }};
  const bytes=Buffer.from('inert pixels');
  const name=crypto.createHash('sha256').update(bytes).digest('hex')+'.ico';
  const custom=path.join(root,name);
  fs.writeFileSync(custom,bytes);
  const context={root,link,state,exe,profile,shell};
  const read=()=>records.readState(root);
  const journal=records.journalFile(root);
  const change=(file=name)=>records.withLock(root,()=>icon.commitIcon({...context,state:read()},file));
  return {item,context,change,name,custom,writes,read,journal,fs};
}
test('icon writes confirm the full managed shortcut, preserve foreign links and leave activation recovery alone',t=>{
  const tx=iconTransaction(t);
  for (const [key,value] of Object.entries({description:'foreign',cwd:'',args:'',target:'',icon:'',iconIndex:3})) {
    const old=tx.item[key];
    tx.item[key]=value;
    assert.throws(()=>tx.change(),/快捷方式/);
    tx.item[key]=old;
  }
  assert.equal(tx.writes.length,0);
  tx.fs.writeFileSync(tx.journal,'untouched');
  assert.throws(()=>tx.change(),/恢复/);
  assert.equal(tx.fs.readFileSync(tx.journal,'utf8'),'untouched');
  assert.deepEqual(tx.read(),tx.context.state);
  assert.equal(tx.writes.length,0);
});
test('icon commit and restore verify the observed icon even if the shell reported success',t=>{
  const tx=iconTransaction(t);
  const write=tx.context.shell.writeShortcutLink;
  tx.context.shell.writeShortcutLink=()=>true;
  assert.throws(()=>tx.change(),/快捷方式/);
  assert.deepEqual(tx.read(),tx.context.state);
  assert.equal(tx.fs.existsSync(tx.journal),false);
  tx.context.shell.writeShortcutLink=write;
  tx.change();
  assert.equal(tx.read().icon,tx.name);
  assert.equal(tx.item.icon,tx.custom);
  tx.change(null);
  assert.equal(tx.read().icon,null);
  assert.equal(tx.item.icon,tx.context.exe);
  assert.equal(tx.writes.length,2);
});
test('icon readback detects lost profile arguments and retains a journal if repair would change ownership',t=>{
  const tx=iconTransaction(t);
  const write=tx.context.shell.writeShortcutLink;
  tx.context.shell.writeShortcutLink=(...args)=>{
    write(...args);
    tx.item.args='';
    return true;
  };
  assert.throws(()=>tx.change(),/快捷方式/);
  assert.equal(tx.writes.length,1);
  assert.deepEqual(tx.read(),tx.context.state);
  assert.equal(tx.fs.existsSync(tx.journal),true);
});
