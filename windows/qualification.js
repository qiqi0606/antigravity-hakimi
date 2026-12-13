'use strict';
// Mandatory baseline suites plus every new test file and every suite linked
// from the feature list. Missing files are explicit non-runs.
const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {suitePlan,exclusions,tapResult}=require('./ci-policy');
const {createHash}=require('node:crypto');
const {caseCoverage,tapCases}=require('./evidence');
const required=Object.freeze([
  "account-switcher",
  "arm64-patches",
  "asar-and-pruning",
  "cli-linux-elf",
  "cli-region-unlock",
  "code-block-runner",
  "codesign",
  "conversation-actions",
  "file-context-menu",
  "hakimi-updater",
  "icon-manager",
  "macos-window-reopen",
  "model-quota",
  "model-visibility",
  "network-settings",
  "power-save-and-compact-settings",
  "quota-cycle",
  "side-question-unread",
  "ssh-remote",
  "top-layer-popovers",
  "vscode-antigravity-region-unlock",
  "window-tabs",
  "windows-asar",
  "windows-cache",
  "windows-ci",
  "windows-deploy",
  "windows-doctor",
  "windows-evidence",
  "windows-feed",
  "windows-files",
  "windows-fork",
  "windows-history",
  "windows-icon-selection",
  "windows-image",
  "windows-integrity",
  "windows-meter",
  "windows-preferences",
  "windows-products",
  "windows-profile",
  "windows-publication",
  "windows-sender",
  "windows-setup",
  "windows-shell",
  "windows-shortcut",
  "windows-source",
  "windows-ssh-pack",
  "windows-state",
  "windows-switch",
  "windows-tabs",
  "windows-update"
]);

function inventory(files,features) {
  const actual=new Set(files.filter(name=>name.endsWith('.test.js')).map(name=>name.slice(0,-8)));
  const expected=new Set([...required,...Object.keys(exclusions),...actual]);
  for (const item of features) {
    for (const hit of item.verify_cmd.matchAll(/(?:^|\s)test\/([\w.-]+)\.test\.js(?=\s|$)/g)) expected.add(hit[1]);
  }
  return [...expected].sort().map(id=>({id,missing:!actual.has(id)}));
}

function verificationPlan(base) {
  const read=name=>fs.readFileSync(path.join(base,name),'utf8');
  const list=dir=>fs.readdirSync(path.join(base,dir)).sort();
  const features=JSON.parse(read('feature_list.json'));
  const windows=list('windows');
  const powershell=windows.filter(n=>n.endsWith('.ps1'));
  const commands=[],excluded=[],missing=[];
  const add=(id,args,options={})=>commands.push({id,args,kind:'tool',...options});
  add('renderer',['scripts/build-renderer.js']);
  add('sync',['scripts/sync-python-patchers.js','--check']);
  for (const file of windows.filter(n=>n.endsWith('.js'))) add('syntax-'+file,['--check','windows/'+file]);
  for (const file of list('payload/dist').filter(name=>/^windows-.*\.js$/.test(name))) {
    add('syntax-payload-'+file,['--check','payload/dist/'+file]);
  }
  add('doctor-empty',['scripts/doctor.js','--json','--allow-missing']);
  for (const item of inventory(list('test'),features)) {
    const {id}=item;
    const file='test/'+id+'.test.js';
    if (item.missing) {
      missing.push(id);
      add(id,['--test',file],{kind:'regression',reason:'missing_test_file'});
      continue;
    }
    try {
      const plan=suitePlan(id,read(file));
      excluded.push(...plan.excluded.map(row=>({...row,file})));
      add(id,plan.args,{kind:'regression',plan,requiresBuild:true});
    } catch (error) {
      add(id,['--test',file],{kind:'regression',reason:error.message});
    }
  }
  add('native-setup',['windows/build-setup.js'],{timeout:165000,kind:'native-setup',requiresBuild:true});
  add('layout',['windows/render-smoke.js'],{timeout:490000,kind:'synthetic-layout',requiresBuild:true});
  add('lifecycle',['windows/lifecycle.js'],{timeout:1200000,kind:'signed-source-window-attempt',requiresBuild:true});
  add('upgrade',['windows/upgrade-journey.js'],{timeout:1050000,kind:'signed-source-upgrade',requiresBuild:true});
  // Read both inputs independently of the CI record. The compiler only runs
  // on Windows. Tools are sealed after the renderer step by writeManifest.
  let shortcutBuild;
  if (process.platform==='win32') {
    const file=require('./toolset').linkAssembly;
    const sha=name=>createHash('sha256').update(fs.readFileSync(path.join(base,name))).digest('hex');
    shortcutBuild={file,source:sha('windows/HakimiLink.cs'),sha256:sha(file),exit:0};
  }
  return {commands,missing,features,excluded,powershell,shortcutBuild};
}

function commandGate(plan,report) {
  const issues=[];
  const commands=report?.commands;
  if (plan.missing.length || !isDeepStrictEqual(report?.missingSuites,[])) issues.push('missingSuites');
  if (report?.rendererBuilt!==true) issues.push('rendererBuild');
  if (!isDeepStrictEqual(report?.excluded,plan.excluded)) issues.push('exclusions');
  const syntax=report?.powershellSyntax;
  if (!Array.isArray(syntax) || !syntax.length ||
      !syntax.every(c=>c?.ok===true && Array.isArray(c.errors) && !c.errors.length) ||
      !isDeepStrictEqual(syntax.map(c=>c.script).sort(),plan.powershell)) issues.push('powershell');
  if (!Array.isArray(commands) || commands.length!==plan.commands.length) issues.push('commandCount');
  for (const [index,expected] of plan.commands.entries()) {
    const command=commands?.[index];
    if (expected.reason || command?.id!==expected.id || command.kind!==expected.kind ||
        command.executable!=='node' || !isDeepStrictEqual(command.args,expected.args) ||
        command.status!=='ok' || command.exit!==0 || command.error || command.signal) {
      issues.push(expected.id);
      continue;
    }
    if (expected.kind==='signed-source-upgrade') {
      const {observedAt,runnerChecks}=require('./profile-observation');
      if (!observedAt(report.upgradeDefaults,runnerChecks)) issues.push('upgradeProfile');
      if (!require('./upgrade-evidence').upgradeGate(report.upgrade,report.commit)) issues.push('crossVersion');
    }
    if (expected.kind==='signed-source-window-attempt') {
      const {observedAt,runnerChecks}=require('./profile-observation');
      if (!observedAt(report.runnerDefaults,runnerChecks)) issues.push('runnerProfile');
      if (!require('./native-evidence').sameInstaller(report.desktop,report.nativeSetup,report.commit)) {
        issues.push('installerIdentity');
      }
    }
    if (expected.kind==='native-setup' && !require('./native-evidence').nativeGate(report.nativeSetup,report.commit)) {
      issues.push('nativeInstaller');
    }
    if (expected.kind==='synthetic-layout' && !require('./layout-evidence').layoutGate(report.layout)) {
      issues.push('syntheticScreenshots');
    }
    if (expected.kind!=='regression') continue;
    const {tap,cases}=command;
    const coverage=Array.isArray(cases) && cases.every(c=>c && typeof c.title==='string')
      ? caseCoverage(expected.plan,cases) : null;
    if (tap?.complete!==true || tap.pass!==expected.plan.minimum || tap.tests!==tap.pass ||
        !['skipped','todo','fail','cancelled'].every(k=>tap[k]===0) ||
        !coverage?.complete || !isDeepStrictEqual(coverage,command.coverage)) issues.push(expected.id);
  }
  return {complete:issues.length===0,issues};
}
// Reopen the artifacts independently from the in-memory command summary.
// Only known plan identifiers select files, never paths from a report.
function rawEvidence(plan,report,folder) {
  const issues=[];
  const check=(name,fn)=>{
    try { if (fn()) return; } catch {}
    issues.push(name);
  };
  const read=name=>fs.readFileSync(path.join(folder,name));
  const json=name=>JSON.parse(read(name).toString('utf8'));
  check('powershell.json',()=>isDeepStrictEqual(json('powershell.json'),report.powershellSyntax));
  if (plan.shortcutBuild) check('shortcut-build.json',()=>
    isDeepStrictEqual(json('shortcut-build.json'),plan.shortcutBuild));
  check('lifecycle.json',()=>!!report.desktop && isDeepStrictEqual(json('lifecycle.json'),report.desktop));
  for (const [index,task] of plan.commands.entries()) {
    const row=report.commands[index];
    if (task.kind==='signed-source-upgrade') {
      check('upgrade-profile.json',()=>{
        const {observedAt,runnerChecks}=require('./profile-observation');
        return observedAt(report.upgradeDefaults,runnerChecks) &&
          isDeepStrictEqual(json('upgrade-profile.json'),report.upgradeDefaults);
      });
      check('cross-version.json',()=>require('./upgrade-evidence').upgradeGate(report.upgrade,report.commit) &&
        isDeepStrictEqual(json('cross-version.json'),report.upgrade));
    }
    if (task.kind==='signed-source-window-attempt') check('runner-profile.json',()=>
      isDeepStrictEqual(json('runner-profile.json'),report.runnerDefaults));
    if (task.kind==='signed-source-window-attempt') check('install-click.json',()=>
      require('./native-evidence').sameInstaller(report.desktop,report.nativeSetup,report.commit) &&
      isDeepStrictEqual(json('install-click.json'),report.desktop.installClick));
    if (task.kind==='native-setup') check('setup-window',()=>{
      const {readNative,nativeGate}=require('./native-evidence');
      const observed=readNative(folder);
      return nativeGate(observed,report.commit) && isDeepStrictEqual(observed,report.nativeSetup);
    });
    if (task.kind==='synthetic-layout') check('screenshots',()=>{
      const {readLayout,layoutGate}=require('./layout-evidence');
      const observed=readLayout(folder);
      return layoutGate(observed) && isDeepStrictEqual(observed,report.layout);
    });
    check(task.id,()=>{
      if (!/^[a-zA-Z0-9_.-]+$/.test(task.id) || row?.id!==task.id || row.status==='not_run') return false;
      const bytes=read(task.id+'.txt');
      if (createHash('sha256').update(bytes).digest('hex')!==row.logSha256) return false;
      if (task.kind!=='regression') return true;
      const text=bytes.toString('utf8'),cases=tapCases(text);
      const coverage=caseCoverage(task.plan,cases);
      const tap=tapResult(text,task.plan.minimum);
      if (!coverage.complete) tap.complete=false;
      return isDeepStrictEqual(cases,row.cases) && isDeepStrictEqual(coverage,row.coverage) &&
        isDeepStrictEqual(tap,row.tap);
    });
  }
  return {complete:!issues.length,issues};
}
module.exports={verificationPlan,commandGate,rawEvidence,inventory,required};
