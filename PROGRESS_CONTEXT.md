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

## 2026-12-12 第二阶段

详见 windows/TASK.md 及 windows/ENVIRONMENT.md。基线和分支保持不变，窗口、安装、权限和数据同样受原始约束。清单增至 276 项，当前 249 开发中、11 待处理、16 阻塞、0 通过。更新了依赖、基线和候选命令，按文件映射不足以证明每条用例。
- bd4dab4 与 6038671 加入桌面版本比较、配套工具检测和三语提示。CLI 及编辑器工具检测独立于服务权限，不启用地区或订阅限制修改。
- 568fa1f 加入 Windows 只读诊断，5481e22 将安装、激活和图标写入共用写锁及恢复记录，9a118e2 将助手与运行时摘要写入独立副本。
- ec86a26 改为校验完成后通知退出，守候窗口持续响应，记录异常并尝试回退。有残留进程时不启动第二份。尚未在远端运行任何用例。
- 下一步细化 CI 的套件结果、早退与真实窗口证据，完善官方源缓存和 Windows 分支更新、图标格式、终端与交互。个人 fork 登录和独立评审仍受前述阻塞。

## 2026-12-12 第三阶段

清单现为 285 项，260 开发中、8 待处理、17 阻塞、0 通过。加入速度面板 9 个条目，逐条写明核对要点。README 第 34 行列出输入速率，meter-core 的速度计算仅给出输入数、首字时间、总输出与流式速度。METER-7 待核实独立时间来源，不以推测代替。
- 73fd20c、b2097ea 记录隔离环境、命令、各项 TAP 结果及未执行清单，固定渲染层行尾。即使后续检查失败，已生成且与仓库不一致的渲染层也只作为证据保留。首次取回前核对 run SHA 与生成文件 SHA-256，只提交 CI 生成字节，再跑一次确认分支版本相符。
- d794450 增加已验签缓存来源。4ed58a0、847bdbd 加入个人分支来源校验、双源计划、失败版本对记忆、手动同步与进度，尚无成功的目标 CI 提交可实测。
- 7579700 加入三档 Edge 缩放比例的模拟挂载、额度与热力图操作。84d93d8 增加真实窗口交互探测及重启检查。两者不共享通过结论。276dd0e 加入上下文、缓存与失败诊断等核心样本。
- 41bf1b6 增加多尺寸桌面图标、预览与遮罩，系统编解码器支持取决于机器。1b26fc1 仅按要求在 windows/ci-policy.js 第 7 至 9 行写入三行未实现的离线约定，没有开关或行为变更。
- 浏览器登录已确认，Windows CLI 授权待完成，没有推送及远端回归。按 ENVIRONMENT.md 核对状态。后续处理长命令、编码、文件菜单、标签生命周期及真实窗口证据。
