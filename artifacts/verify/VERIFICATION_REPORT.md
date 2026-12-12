# Windows x64 验收记录
基线为 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe，参考应用 2.40.0。Windows 分支 windows-parity。本页以实际执行结果为准。

| 项 | 状态 | 证据与限制 |
|---|---|---|
| AC-1 | 未通过 | feature_list.json 和 windows/PARITY.md 已索引 118 项，默认值、交互与错误行为仍需逐项比对。 |
| AC-2 | 未运行 | 个人 fork 已核实，Windows GitHub CLI 未授权。没有 CI run、远端执行 SHA、退出码或产物。未在本地编译或测试。 |
| AC-3 | 未运行 | Edge 回环页面为模拟宿主。lifecycle 只验证托管机窗口句柄、响应、退出与同版本切换。真实登录、额度刷新、历史、SSH、跨版本升级、回滚及原安装共存未验证。 |
| AC-4 | 未运行 | 尚无独立评审与复核证据。 |

远端工作流 .github/workflows/windows-parity.yml 在公开个人 fork 运行。windows/verify.ps1 保存 Windows 镜像、架构、提交、Node 与 PowerShell 版本、命令及退出码到 ci/results.md，逐套件保留 TAP 和模拟页面截图。零退出码不能替代依赖平台的用例审计，特别是原测试内直接 return 的情形。

## 明确缺口
- 不修改服务端权限、账号地区和免费层级。Windows 禁用 CLI 修改，保留官方 SSH 引导。原 macOS/Linux 源码保留。
- 账号冷切换依赖 macOS Keychain，Windows 未取得可用官方接口，禁止搬运登录凭据。未复用官方 Electron 配置目录。
- 桌面图标仅覆盖窗口和快捷方式，未改写签名 EXE。分组窗口与 macOS 原生标签不同。路径默认打开仅允许部分文件类型。卸载保留版本目录及用户数据。
- 上游中文、主题、计量、统计、代理、远端聚合等通过打包器复用，待确认真实 Windows ASAR 结构、签名策略、运行布局和接口。仅有源代码不能证明可用。
