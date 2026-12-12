'use strict';
// Mandatory baseline suites plus every new test file and every suite linked
// from the feature list. Missing files are explicit non-runs.
const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {suitePlan,exclusions}=require('./ci-policy');
const {caseCoverage}=require('./evidence');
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
  add('layout',['windows/render-smoke.js'],{timeout:340000,kind:'synthetic-layout',requiresBuild:true});
  add('lifecycle',['windows/lifecycle.js'],{timeout:720000,kind:'signed-source-window-attempt',requiresBuild:true});
  return {commands,missing,features,excluded,powershell};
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
module.exports={verificationPlan,commandGate,inventory,required};
