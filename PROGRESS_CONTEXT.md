# Windows x64 移植
按 main 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe 与 Antigravity 2.40.0 对照全功能、默认值、交互、异常与数据语义。保留历史和 package.json 中的 MIT 声明，不分发 Google 文件。
恢复时先读 AGENTS.md，git status -sb，git branch -vv，git log -10 --oneline，feature_list.json 和本文件。环境用 [Environment]::OSVersion、$env:PROCESSOR_ARCHITECTURE、git --version，gh auth status *> $null 后只看退出码。核实 gh api repos/{owner}/{repo} --jq .parent.full_name 和 git rev-parse upstream/main。只写个人 fork 独立分支，不发 PR 或 Release。
禁止本地编译测试、操作官方安装、读凭据、抢焦点、动鼠标或微信。仅在免费个人 fork Windows Actions 执行回归。AC-1 逐项源码与行为，AC-2 记录远端 SHA、环境、命令、退出码与跳过项，AC-3 专用环境真实窗口与数据、升级回滚卸载，AC-4 独立复核。每项记录尝试与证据，三次失败转阻塞。不得用模拟代替实测。
初始状态为独立分支，无 fork 授权。按模块复用 renderer 和 payload。地区及等级限制无授权绕过接口。

## 2026-12-12 进度
完整历史已核实，origin 为 https://github.com/qiqi0606/antigravity-hakimi ，GitHub parent 为 cli117/antigravity-hakimi，双方 main 均为基线。upstream 本地推送已禁用。Windows CLI 登录状态退出码 1，无远端分支和 CI 结果。目录同级 Hakimi-tools-01a26a79/bin/gh.exe 为校验过 SHA-256 的便携工具。严禁记录登录材料。
已分项提交路径/终端、官方路径保护、独立版本部署、快捷方式、窗口标签、图标、官方源、CI 和模拟/真实窗口用例。详见 windows/README.md、windows/PARITY.md、artifacts/verify/VERIFICATION_REPORT.md。真实应用尚未运行。后续继续双源升级、清理和恢复，授权后仅推送 origin 独立分支并核实 Actions。

## 后续实现与阻塞
261 项清单取代初版。已加入双源检查、受控暂存、退出屏障、早退回退、独立资料目录、ASAR 执行位保留和受管版本移除。账号冷切换和服务权限相关项明确阻塞。未实际运行构建、测试或应用，不得把已提交代码计为通过。三次 GitHub CLI 状态均为 1，等待 Windows 个人授权状态变化。独立只读审查因沙箱不可用未读到差异，后备传输被自动审批拒绝，不传输未公开源码。详见 artifacts/verify/REVIEW.md。上游和个人 main 再次核对均未变。
恢复后核对远端分支重名、个人身份与仓库写权限、公开免费 runner 和 workflow 权限。显式推送 HEAD 到 origin 独立分支，禁止强推和向 upstream 推送。CI 失败先读逐项 TAP，不绕过平台差异。审查窗口实际响应、服务端权限及自动更新完整性。
