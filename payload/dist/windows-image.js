'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFile} = require('node:child_process');

const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const extensions=['png','jpg','jpeg','webp','heic','heif','icns','tiff','tif','bmp','gif'];
const maxInput=50*1024*1024;

function extractIcns(input) {
  if (input.length<16 || input.toString('ascii',0,4)!=='icns' || input.readUInt32BE(4)!==input.length) {
    throw Error('无效的 ICNS 图标');
  }
  let largest=0,selected=null;
  for (let offset=8;offset<input.length;) {
    if (input.length-offset<8) throw Error('ICNS 目录不完整');
    const length=input.readUInt32BE(offset+4);
    if (length<8 || offset+length>input.length) throw Error('ICNS 图像大小无效');
    const image=input.subarray(offset+8,offset+length);
    if (image.length>=24 && signature.equals(image.subarray(0,8)) && image.toString('ascii',12,16)==='IHDR') {
      const w=image.readUInt32BE(16),h=image.readUInt32BE(20);
      if (w===h && w>largest && w<=4096) {largest=w;selected=image;}
    }
    offset+=length;
  }
  if (!selected) throw Error('此 ICNS 不含可用的 PNG 图层');
  return selected;
}

// Windows Imaging Component uses only locally registered codecs. Pass bytes
// through pipes so no image path or user content is embedded in a command.
const decodeScript = [
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName PresentationCore',
  '$inputData=[IO.MemoryStream]::new()',
  '[Console]::OpenStandardInput().CopyTo($inputData)',
  '$inputData.Position=0',
  '$decoder=[Windows.Media.Imaging.BitmapDecoder]::Create($inputData,[Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,[Windows.Media.Imaging.BitmapCacheOption]::OnDemand)',
  '$frame=$decoder.Frames[0]',
  '$w=[int]$frame.PixelWidth',
  '$h=[int]$frame.PixelHeight',
  "if ($w -lt 1 -or $h -lt 1 -or ([long]$w * $h) -gt 67108864) { throw 'Invalid dimensions' }",
  '$n=[Math]::Min($w,$h)',
  '$rect=[Windows.Int32Rect]::new([int][Math]::Floor(($w-$n)/2),[int][Math]::Floor(($h-$n)/2),$n,$n)',
  '$square=[Windows.Media.Imaging.CroppedBitmap]::new($frame,$rect)',
  'if ($n -gt 2048) { $square=[Windows.Media.Imaging.TransformedBitmap]::new($square,[Windows.Media.ScaleTransform]::new(2048.0/$n,2048.0/$n)) }',
  '$encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()',
  '$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($square))',
  '$png=[IO.MemoryStream]::new()',
  '$encoder.Save($png)',
  '$writer=[IO.BinaryWriter]::new([Console]::OpenStandardOutput())',
  '$writer.Write($w)',
  '$writer.Write($h)',
  '$writer.Write($png.ToArray())',
  '$writer.Flush()',
].join('; ');
function decodeWic(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length<1 || bytes.length>maxInput) return Promise.reject(Error('无效的图标数据'));
  const exe=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
  return new Promise((resolve,reject)=>{
    const child=execFile(exe,['-NoProfile','-NonInteractive','-STA','-Command',decodeScript],
      {encoding:'buffer',windowsHide:true,shell:false,maxBuffer:32*1024*1024,timeout:20000},(error,out)=>{
        if (error || !Buffer.isBuffer(out) || out.length<32 || !signature.equals(out.subarray(8,16))) {
          reject(Error('无法读取图像，请检查文件或系统是否支持该格式'));
        } else resolve({w:out.readUInt32LE(0),h:out.readUInt32LE(4),png:out.subarray(8)});
      });
    if (!child.stdin) return reject(Error('系统图像解码器不可用'));
    child.stdin.on('error',()=>reject(Error('未能将图片传入系统解码器')));
    child.stdin.end(bytes);
  });
}

function cropBox(width,height) {
  const side=Math.min(width,height);
  return {x:Math.floor((width-side)/2),y:Math.floor((height-side)/2),width:side,height:side};
}
function transparentCorners(bytes,n) {
  if (bytes.length!==n*n*4 || !Number.isInteger(n) || n<1) throw Error('Unexpected bitmap size');
  return [0,n-1,n*(n-1),n*n-1].every(index=>bytes[index*4+3]/255<0.06);
}
function maskGeometry(size) {
  const inset=Math.round(100*size/1024);
  return {size,inset,inner:size-2*inset,radius:Math.round(185*size/1024)};
}
function maskBitmap(source,size) {
  const {inset,inner,radius}=maskGeometry(size);
  if (source.length!==inner*inner*4) throw Error('Unexpected image dimensions');
  const target=Buffer.alloc(size*size*4);
  for (let y=0;y<inner;y++) {
    const src=y*inner*4,dst=((y+inset)*size+inset)*4;
    source.copy(target,dst,src,src+inner*4);
    const dy=Math.max(0,Math.abs(y+0.5-inner/2)-inner/2+radius);
    if (!dy) continue;
    for (let x=0;x<radius;x++) {
      const coverage=Math.max(0,Math.min(1,radius+0.5-Math.hypot(radius-x-0.5,dy)));
      for (const px of [x,inner-x-1]) {
        for (let c=0;c<4;c++) {
          const index=dst+px*4+c;
          target[index]=Math.round(target[index]*coverage);
        }
      }
    }
  }
  return target;
}
function readImage(inputPath) {
  if (typeof inputPath!=='string' || !/^[a-z]:[\\/][^:\0]+$/i.test(inputPath)) throw Error('请使用本地图片文件');
  const ext=path.extname(inputPath).slice(1).toLowerCase();
  if (!extensions.includes(ext)) throw Error('不支持此图片格式');
  const file=path.resolve(inputPath);
  let st;
  try { st=require('./windows-local').inspectLocal(file); }
  catch { throw Error('请直接选择本地图片文件'); }
  if (!st?.isFile() || st.nlink!==1 || !st.size || st.size>maxInput) throw Error('无效的图片文件或超过 50MB');
  const fd=fs.openSync(file,'r');
  try {
    const opened=fs.fstatSync(fd);
    if (opened.dev!==st.dev || opened.ino!==st.ino || opened.size!==st.size || opened.nlink!==1 ||
        !opened.isFile()) throw Error('图片文件已变更，请重新选择');
    const data=Buffer.alloc(st.size);
    let offset=0;
    while (offset<data.length) {
      const n=fs.readSync(fd,data,offset,data.length-offset,offset);
      if (!n) throw Error('图片文件已变更，请重新选择');
      offset+=n;
    }
    const after=fs.fstatSync(fd);
    if (after.size!==opened.size || after.mtimeMs!==opened.mtimeMs) throw Error('图片文件已变更，请重新选择');
    return {ext,data};
  } finally { fs.closeSync(fd); }
}
async function render({inputPath,rawIcon,previewSize=256}) {
  const {ext,data}=readImage(inputPath);
  const {nativeImage}=require('electron');
  const icns=ext==='icns';
  let source,w,h;
  if (icns) source=nativeImage.createFromBuffer(extractIcns(data));
  else if (['png','jpg','jpeg','webp'].includes(ext)) source=nativeImage.createFromBuffer(data);
  if (!source || source.isEmpty()) {
    const decoded=await decodeWic(data);
    w=decoded.w;h=decoded.h;
    source=nativeImage.createFromBuffer(decoded.png);
  }
  if (source.isEmpty()) throw Error('无法读取图片');
  const {width,height}=source.getSize();
  if (!width || !height || width*height>67108864) throw Error('图片尺寸超出限制');
  w=w||width;h=h||height;
  const square=width===height?source:source.crop(cropBox(width,height));
  const transparent=transparentCorners(square.toBitmap(),Math.min(width,height));
  const masked=!icns && !rawIcon && !transparent;
  const n=masked?maskGeometry(1024).inner:1024;
  const resized=square.resize({width:n,height:n,quality:'best'});
  const image=masked ? nativeImage.createFromBitmap(maskBitmap(resized.toBitmap(),1024),{width:1024,height:1024}):resized;
  const size=Math.max(64,Math.min(512,Math.round(Number(previewSize)||256)));
  const preview=image.resize({width:size,height:size,quality:'best'});
  return {image,preview:{ok:true,supported:true,fileName:path.basename(inputPath),w,h,side:Math.min(w,h),
    mode:icns?'icns':'image',masked,hasTransparentCorners:transparent,dataUrl:preview.toDataURL()}};
}
module.exports={render,cropBox,transparentCorners,maskGeometry,maskBitmap,extractIcns,decodeWic,extensions};
