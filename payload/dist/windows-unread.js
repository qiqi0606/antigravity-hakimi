'use strict';

// Hosted by the managed Windows main process. Only a digest of a confirmed
// account, transport, parent and side question, and its completion time, are
// kept. The renderer cannot pick a profile, account, host, path or file name.
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {guard,regular,readJson,atomic}=require('./windows-state');
const digest=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const identifier=value=>typeof value==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const epoch=value=>Number.isSafeInteger(value) && value>0;
const marker='hakimi-windows-side-unread-v1';
const maxEntries=4096;

function owner(data,host) {
  if (!data || data.loading || (host!==null && (typeof host!=='string' || !host.trim()))) return null;
  const plan=Object.hasOwn(data,'planStatus') ? data.planStatus : data.rawPlanStatus;
  const raw=Object.hasOwn(data,'rawPlanStatus') ? data.rawPlanStatus : plan;
  const label=item=>typeof item?.email==='string' && !item.isArchiveFallback && !item.isUnavailable &&
    (!item.status || item.status==='identified') ? item.email.trim().toLowerCase() : '';
  const account=label(plan);
  if (!account || account!==label(raw)) return null;
  return digest([marker,host,account]);
}

function fileStore(env=process.env) {
  if (!env.LOCALAPPDATA || !env.AG_METER_STATE_DIR) throw Error('Missing managed profile');
  const folder=path.join(fs.realpathSync(env.LOCALAPPDATA),'HakimiProfile','meter');
  if (path.relative(folder,env.AG_METER_STATE_DIR)) throw Error('Unexpected profile');
  guard(folder);
  const file=path.join(folder,'side-unread-v1.json');
  return {
    read() {
      if (!regular(file)) return {};
      const stored=readJson(file);
      const rows=stored?.entries;
      if (stored?.marker!==marker || !rows || Array.isArray(rows) || typeof rows!=='object' ||
          Object.keys(rows).length>maxEntries || Object.entries(rows).some(([k,v])=>!/^[a-f0-9]{64}$/.test(k) || !epoch(v))) {
        throw Error('Invalid unread record');
      }
      return rows;
    },
    write(entries) {
      atomic(file,{marker,entries});
    }
  };
}

function createUnread(store=()=>fileStore(),clock=Date.now) {
  const current=new WeakMap(),pending=new WeakMap();
  let version=0;
  // Bind only after the same current document has returned an identified
  // history. A newer request supersedes an older response even on the same URL.
  function observe(sender,host,valid) {
    const ticket={};
    pending.set(sender,ticket);
    return data=>{
      if (!data || pending.get(sender)!==ticket || !valid()) return 0;
      if (data.loading || (!Object.hasOwn(data,'planStatus') && !Object.hasOwn(data,'rawPlanStatus') &&
          !data.isAccountSwitched && !data.forceReset)) return 0;
      const scope=owner(data,host);
      const prior=current.get(sender);
      if (!scope) {current.delete(sender);return 0;}
      if (prior?.scope===scope && prior.valid() && !data.forceReset && !data.isAccountSwitched) return prior.revision;
      current.set(sender,{scope,revision:++version,valid});
      return version;
    };
  }
  function apply(sender,request) {
    try {
      const context=current.get(sender);
      if (!context || !context.valid() || request?.revision!==context.revision ||
          !['read','write'].includes(request.action) || !Array.isArray(request.items) ||
          !request.items.length || request.items.length>128) return {ok:false};
      const time=clock();
      const keys=[];
      for (const item of request.items) {
        if (!identifier(item?.parent) || !identifier(item?.side) || item.parent===item.side) return {ok:false};
        if (request.action==='write' && (!epoch(item.at) || item.at>time+60000 || typeof item.read!=='boolean')) {
          return {ok:false};
        }
        keys.push(digest([context.scope,item.parent,item.side]));
      }
      const storage=store(),entries=storage.read();
      if (request.action==='read') return {ok:true,times:keys.map(key=>entries[key] || 0)};
      const merged={...entries};
      for (const [i,key] of keys.entries()) {
        const item=request.items[i];
        if (item.read) {
          // An older window may have read a previous completion. It must
          // not consume a more recent reply to the same question.
          if (merged[key]===item.at) delete merged[key];
        } else if (!merged[key] || item.at>merged[key]) merged[key]=item.at;
      }
      if (Object.keys(merged).length>maxEntries || !context.valid() || current.get(sender)!==context) return {ok:false};
      storage.write(merged);
      return {ok:true};
    } catch { return {ok:false}; }
  }
  return {observe,apply};
}

module.exports={...createUnread(),createUnread,fileStore};
