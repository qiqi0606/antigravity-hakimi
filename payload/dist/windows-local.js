'use strict';

// Managed data and installed applications must resolve locally. Check each
// ancestor before inspecting its child, including for a not-yet-created leaf.
// Network project files use the separate workspace-aware windows-path policy.
const fs=require('node:fs');
const paths=require('node:path');
function inspectLocal(file,{io=fs,path=paths}={}) {
  if (typeof file!=='string' || !path.isAbsolute(file) ||
      (path.sep==='\\' && !/^[a-z]:[\\/]/i.test(file))) throw Error('Expected an absolute local path');
  const full=path.normalize(file);
  let item=path.parse(full).root;
  const parts=full.slice(item.length).split(path.sep).filter(Boolean);
  if (!parts.length) return io.lstatSync(item);
  let stat;
  for (const [index,part] of parts.entries()) {
    item=path.join(item,part);
    stat=io.lstatSync(item,{throwIfNoEntry:false});
    if (!stat) return null;
    if (stat.isSymbolicLink()) throw Error('Linked installation path rejected');
    if (index<parts.length-1 && !stat.isDirectory()) throw Error('Expected a directory');
  }
  return stat;
}
function localFile(file) {
  try {
    const stat=inspectLocal(file);
    return !!stat?.isFile() && stat.nlink===1;
  } catch { return false; }
}
function localDirectory(dir) {
  try { return !!inspectLocal(dir)?.isDirectory(); } catch { return false; }
}
module.exports={inspectLocal,localFile,localDirectory};
