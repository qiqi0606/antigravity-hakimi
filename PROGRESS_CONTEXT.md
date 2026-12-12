# Windows x64 移植
按 main 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe 与 Antigravity 2.40.0 对照全功能、默认值、交互、异常与数据语义。保留历史和 package.json 中的 MIT 声明，不分发 Google 文件。
恢复时先读 AGENTS.md，git status -sb，git branch -vv，git log -10 --oneline，feature_list.json 和本文件。环境用 [Environment]::OSVersion、$env:PROCESSOR_ARCHITECTURE、git --version，gh auth status *> $null 后只看退出码。核实 gh api repos/{owner}/{repo} --jq .parent.full_name 和 git rev-parse upstream/main。只写个人 fork 独立分支，不发 PR 或 Release。
禁止本地编译测试、操作官方安装、读凭据、抢焦点、动鼠标或微信。仅在免费个人 fork Windows Actions 执行回归。AC-1 逐项源码与行为，AC-2 记录远端 SHA、环境、命令、退出码与跳过项，AC-3 专用环境真实窗口与数据、升级回滚卸载，AC-4 独立复核。每项记录尝试与证据，三次失败转阻塞。不得用模拟代替实测。
初始状态为独立分支，无 fork 授权。按模块复用 renderer 和 payload。地区及等级限制无授权绕过接口。
