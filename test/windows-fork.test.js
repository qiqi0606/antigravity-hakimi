'use strict';
// Localization contracts only. No RPC, conversation, project or worktree is created.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createI18nEngine}=require('../payload/dist/i18n/i18n-runtime');
const dict=require('../payload/dist/i18n/zh-CN.json');
const {translate}=createI18nEngine(dict);
function checkLabels(labels) {
  for (const [source,expected] of Object.entries(labels)) {
    assert.equal(translate(source),expected,source);
  }
}
test('Windows native fork entry points and return to parent use the host dictionary',()=>{
  checkLabels({
    'Fork':'派生','Fork Conversation':'派生分支会话','Fork conversation':'派生分支会话',
    'More actions':'更多操作','More options':'更多选项','Forked from':'派生自',
    'Forked from Parent 42':'派生自 Parent 42',
    'Close split view and go to forked conversation':'关闭分栏视图并前往派生会话',
    'Continue as a new conversation':'作为新会话继续',
  });
});
test('Windows folder, workspace and worktree destinations remain distinct',()=>{
  checkLabels({
    'Fork conversation in this folder':'在此文件夹中分叉会话',
    'Fork in Current Folder':'在当前文件夹中派生',
    'Fork in Current Workspace':'在当前工作区中派生',
    'Fork in New Git Worktree':'在新的 Git Worktree 中派生',
    'Fork in New Workspace':'在新工作区中派生',
    'Fork in Shared Workspace':'在共享工作区中派生',
    'Create fork in current workspace':'在当前工作区中创建分支副本',
    'Create fork in shared workspace':'在共享工作区中创建分支副本',
    'Create fork in new workspace':'在全新工作区中创建分支副本',
  });
});
test('Windows fork warning, progress and failure are translated independently',()=>{
  checkLabels({
    'Fork warning':'分支警告',
    'Fork Environment Notice':'分支派生环境提示',
    'Creating Fork...':'正在创建分支派生...',
    'Creating the forked conversation...':'正在创建分叉会话...',
    'Creating workspace for the forked conversation...':'正在为派生会话创建工作区...',
    'Creating worktree for the forked conversation...':'正在为派生会话创建 Worktree...',
    'Creating git worktree for the forked conversation...':'正在为派生会话创建 Git Worktree...',
    'Failed to fork conversation':'派生分支会话失败',
  });
});
