'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {shortcut,commitShortcut,digest,guard}=require('../windows/deploy');
const {marker,regular,atomic,journalFile,readState}=require('../payload/dist/windows-state');
const env=process.env;
const hosted=process.platform==='win32' && env.GITHUB_ACTIONS==='true' && env.RUNNER_ENVIRONMENT==='github-hosted' &&
  env.HK_PUBLIC==='true' && env.GITHUB_REPOSITORY==='qiqi0606/antigravity-hakimi';

function powershell(body,extra={}) {
  return spawnSync(path.join(env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',body],
    {windowsHide:true,timeout:30000,encoding:'utf8',env:{...env,...extra}});
}

test('Windows shortcut refuses unrelated desktop entries and cleans its own failed replacement',
  {skip:!hosted},t=>{
    const started=Date.now();
    const elapsed=stage=>console.log('shortcut',stage,Date.now()-started,'ms');
    const result=powershell("[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);[Environment]::GetFolderPath('DesktopDirectory')");
    assert.equal(result.status,0);
    const desktop=result.stdout.trim();
    assert.ok(path.isAbsolute(desktop));
    guard(desktop);
    const link=path.join(desktop,'哈基米.lnk');
    assert.ok(!regular(link),'Requires a fresh runner desktop');
    const staged=()=>fs.readdirSync(desktop).filter(n=>n.startsWith('.hakimi-link-')).sort();
    const before=staged();
    const root=fs.mkdtempSync(path.join(env.RUNNER_TEMP,'入口 空格 '));
    const first={marker,active:randomUUID()},second={marker,active:randomUUID()};
    const inactive={marker,active:null};
    const exe=entry=>path.join(root,entry.active,'Antigravity.exe');
    const sentinel=Buffer.from('unrelated shortcut fixture');
    let fixture=false,managed=false;
    try {
      for (const entry of [first,second]) {
        fs.mkdirSync(path.join(root,entry.active));
        fs.writeFileSync(exe(entry),'synthetic non-executable file');
      }
      fs.writeFileSync(link,sentinel,{flag:'wx'});
      fixture=true;
      atomic(path.join(root,'installation.json'),inactive);
      let checks=0;
      assert.throws(()=>commitShortcut(root,inactive,first,null,{check(){checks++;}}));
      assert.equal(checks,0);
      assert.equal(regular(journalFile(root)),undefined);
      assert.deepEqual(readState(root),inactive);
      assert.throws(()=>shortcut(root,first));
      assert.throws(()=>shortcut(root,inactive));
      assert.deepEqual(fs.readFileSync(link),sentinel);
      elapsed('collision');
      fs.unlinkSync(link);
      fixture=false;
      shortcut(root,first);
      managed=true;
      shortcut(root,first,true);
      // Simulate a successful write which leaves the wrong managed target.
      // Activation has to read the final .lnk, not infer success from Save().
      atomic(path.join(root,'installation.json'),first);
      let candidateRead=false;
      assert.throws(()=>commitShortcut(root,first,second,null,{
        check(){},
        apply:(dir,record,mode)=>{
          if (record.active===second.active && mode===true) candidateRead=true;
          shortcut(dir,record.active===second.active && !mode ? first : record,mode);
        }
      }));
      assert.equal(candidateRead,true);
      assert.deepEqual(readState(root),first);
      assert.equal(regular(journalFile(root)),undefined);
      shortcut(root,first,true);
      elapsed('recovery');
      const original=digest(link);
      const locked=powershell([
        "$ErrorActionPreference='Stop'",
        '$stream=[IO.File]::Open($env:HK_TEST_LINK,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::ReadWrite)',
        'try { & $env:HK_LINK_HELPER; exit $LASTEXITCODE }',
        'finally { $stream.Dispose() }',
      ].join('\n'),{HK_LINK_HELPER:path.resolve(__dirname,'../windows/HakimiLink.exe'),
        HK_TEST_LINK:link,HK_ROOT:root,HK_OWNER:marker,HK_TARGET:exe(second),HK_ICON:exe(second),
        HK_PROFILE:path.join(env.LOCALAPPDATA,'HakimiProfile'),HK_DESKTOP:desktop,HK_MODE:'install'});
      elapsed('locked');
      assert.equal(locked.status,37,'The replacement must fail at the locked file');
      assert.deepEqual(staged(),before);
      assert.equal(digest(link),original);
      shortcut(root,first,true);
      shortcut(root,second);
      shortcut(root,second,true);
      shortcut(root,inactive);
      managed=false;
      shortcut(root,inactive,true);
      elapsed('removed');
      assert.deepEqual(staged(),before);

      // A user deleted A's link. The new link is written and checked, but
      // replacing installation.json fails. Undo must restore its absence.
      const destination=path.join(root,'installation.json');
      const rename=fs.renameSync;
      let interrupted=false;
      const fault=t.mock.method(fs,'renameSync',(from,to)=>{
        if (to===destination) {
          interrupted=true;
          throw Error('simulated state rename failure');
        }
        return rename(from,to);
      });
      managed=true;
      try {
        assert.throws(()=>commitShortcut(root,first,second,null,{check(){}}),/state rename failure/);
      } finally {fault.mock.restore();}
      assert.equal(interrupted,true);
      assert.deepEqual(readState(root),first);
      assert.equal(regular(link),undefined);
      assert.equal(regular(journalFile(root)),undefined);
      assert.deepEqual(staged(),before);
      // A different managed target must not be removed during recovery.
      shortcut(root,first);
      assert.throws(()=>shortcut(root,second,'undo-create'));
      shortcut(root,first,true);
      shortcut(root,inactive);
      managed=false;
      elapsed('absent-rollback');
    } finally {
      if (fixture && regular(link) && fs.readFileSync(link).equals(sentinel)) fs.unlinkSync(link);
      if (managed) shortcut(root,inactive);
      fs.rmSync(root,{recursive:true,force:true});
    }
  });
