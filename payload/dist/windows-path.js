'use strict';

// These functions are lexical only. No filesystem lookup is allowed until the
// target share, if any, is known to belong to the active workspace.
const path=require('node:path').win32;
const {fileURLToPath}=require('node:url');
const reserved=/^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])(?:\s*\.|$)/i;
const drive=/^[a-z]:\\/i;
const invalid=/[\x00-\x1f\x7f<>"|?*]/;
const sep=value=>String(value||'').replace(/\//g,'\\');
function network(value) {
  const text=String(value||'').trim();
  if (/^file:\/\//i.test(text)) {
    try {
      const url=new URL(text);
      return !!url.hostname && !/^(localhost|127\.0\.0\.1)$/i.test(url.hostname) ||
        /^[\\/]{2}/.test(url.pathname);
    } catch {return true;}
  }
  return /^[\\/]{2}/.test(text);
}
function fromFileUrl(url) {
  const parsed=new URL(url);
  if (parsed.protocol!=='file:') throw Error('Invalid URI');
  if (parsed.hostname==='127.0.0.1') parsed.hostname='';
  return fileURLToPath(parsed,{windows:true});
}
function valid(value) {
  const s=sep(value);
  if (!s || s.length>32766 || invalid.test(s) || /^\\(?!\\)/.test(s) || /^\\\\[?.]\\/.test(s)) return false;
  if (s.startsWith('\\\\') && !/^\\\\[^\\]+\\[^\\]+/.test(s)) return false;
  const bare=s.replace(drive,'');
  if (bare.includes(':')) return false;
  const parts=bare.split('\\');
  return parts.every(part=>part==='.' || part==='..' || (!reserved.test(part) && !/[ .]$/.test(part)));
}
function expand(value,home) {
  const raw=sep(value);
  if (raw==='~' || raw.startsWith('~\\')) {
    if (!valid(home) || !path.isAbsolute(home)) return '';
    return path.join(home,raw.slice(1));
  }
  return raw;
}
function target(value,cwd,home) {
  const raw=sep(value);
  const file=expand(raw,home);
  if (!valid(raw) || !valid(file)) return '';
  const base=valid(cwd) && path.isAbsolute(cwd) ? path.normalize(cwd) : '';
  if (!path.isAbsolute(file) && !base) return '';
  const full=path.isAbsolute(file) ? path.normalize(file) : path.resolve(base,file);
  if (!valid(full)) return '';
  if (network(full)) {
    if (!network(base)) return '';
    const relative=path.relative(base,full);
    if (path.isAbsolute(relative) || /^\.\.(?:\\|$)/.test(relative)) return '';
  }
  return full;
}
function directory(value,home,allowNetwork) {
  let raw=String(value||'').trim();
  try { if (/^file:\/\//i.test(raw)) raw=fromFileUrl(raw); } catch {return '';}
  if (!valid(raw)) return '';
  const file=expand(raw,home);
  if (!valid(file) || !path.isAbsolute(file) || (network(file) && !allowNetwork)) return '';
  return path.normalize(file);
}
module.exports={network,fromFileUrl,target,directory,valid};
