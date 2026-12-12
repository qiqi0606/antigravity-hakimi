'use strict';
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const {builtinAsar:asar,readAsarHeader} = require('../payload/dist/asar-engine');

function example(t) {
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'哈基米 ASAR '));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const source = path.join(temp,'src');
  const file = path.join(temp,'source.asar');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source,'first'),'abc');
  fs.writeFileSync(path.join(source,'second'),'def');
  fs.writeFileSync(path.join(source,'third'),'ghi');
  fs.writeFileSync(path.join(source,'zero'),'');
  asar.createPackageWithOptions(source,file,{unpack:name=>name==='third'});
  return {temp,file,external:file+'.unpacked'+path.sep+'third',output:path.join(temp,'out')};
}

test('Windows ASAR refuses missing and incomplete unpacked files in both readers', t=>{
  const {file,external,output}=example(t);
  assert.equal(asar.extractFile(file,'third').toString(),'ghi');
  fs.truncateSync(external,1);
  assert.throws(()=>asar.extractFile(file,'third'),/Incomplete/);
  assert.throws(()=>asar.extractAll(file,output),/Incomplete/);
  assert.equal(fs.existsSync(path.join(output,'third')),false);
  fs.unlinkSync(external);
  assert.throws(()=>asar.extractAll(file,output+'2'),/ENOENT/);
});
test('Windows ASAR never pads a truncated packed file with zeros',t=>{
  const {file,output}=example(t);
  assert.equal(asar.extractFile(file,'zero').length,0);
  fs.truncateSync(file,fs.statSync(file).size-1);
  assert.throws(()=>asar.extractFile(file,'second'),/Truncated/);
  assert.throws(()=>asar.extractAll(file,output),/Truncated/);
  assert.equal(fs.existsSync(path.join(output,'second')),false);
});
test('ASAR bounds validation precedes allocation and extraction',t=>{
  const {file,output}=example(t);
  const bytes=fs.readFileSync(file);
  const offset=bytes.indexOf('"offset":"3"');
  assert.ok(offset>0);
  bytes.write('"offset":"9"',offset);
  fs.writeFileSync(file,bytes);
  assert.throws(()=>asar.extractAll(file,output),/Truncated/);
  bytes.writeUInt32LE(0xffffffff,12);
  fs.writeFileSync(file,bytes);
  assert.throws(()=>readAsarHeader(file),/header length/);
});
test('Windows ASAR rejects destination collisions and preserves prior files',{skip:process.platform!=='win32'},t=>{
  const {file,output}=example(t);
  fs.mkdirSync(output);
  fs.writeFileSync(path.join(output,'FIRST'),'earlier');
  assert.throws(()=>asar.extractAll(file,output),/Conflicting/);
  assert.equal(fs.readFileSync(path.join(output,'FIRST'),'utf8'),'earlier');
});
