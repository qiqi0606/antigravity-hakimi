# Windows x64 验收记录
基线为 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe，参考应用 2.40.0。Windows 分支 windows-parity。本页以实际执行结果为准。

| 项 | 状态 | 证据与限制 |
|---|---|---|
| AC-1 | 未通过 | feature_list.json 和 windows/PARITY.md 已索引 276 项，默认值、交互与错误行为仍需逐项比对。 |
| AC-2 | 未运行 | 个人 fork 已核实，Windows GitHub CLI 未授权。没有 CI run、远端执行 SHA、退出码或产物。未在本地编译或测试。 |
| AC-3 | 未运行 | Edge 回环页面为模拟宿主。lifecycle 只验证托管机窗口句柄、响应、退出与同版本切换。真实登录、额度刷新、历史、SSH、跨版本升级、回滚及原安装共存未验证。 |
| AC-4 | 阻塞 | gpt-6.3-astra ultra 独立评审无法读取工作区，见 REVIEW.md。自动审批拒绝了把未公开完整差异通过标准输入发送给外部模型的后备操作，没有发送。 |

远端工作流 .github/workflows/windows-parity.yml 在公开个人 fork 运行。windows/verify.ps1 保存 Windows 镜像、架构、提交、Node 与 PowerShell 版本、命令及退出码到 ci/results.md，逐套件保留 TAP 和模拟页面截图。零退出码不能替代依赖平台的用例审计，特别是原测试内直接 return 的情形。

## 当前证据
上游 main 和个人 fork main 复查均为上述基线。没有发现远端 windows-parity 分支。Windows 已三次确认未登录 GitHub，退出码 1。独立审查器进程结束码 0 只表示生成了阻塞说明。没有测试通过的含义。
当前计数为 249 项开发中、11 项待处理、16 项阻塞、0 项通过。源码入表只代表识别了可复用或修改的位置，套件命令未证明单项覆盖。
新增更新检查同时读取官方 Windows 清单与个人分支提交。官方版本可尝试暂存和退出后切换，切换前增加助手摘要、目标摘要和签名检查，要求新进程在 45 秒内出现可响应窗口并稳定 5 秒。检查仅判断同路径窗口响应，不能证明主界面功能正确。哈基米分支更新仍须取得通过 CI 的工具，未实现完全自动替换和强制同步。版本清单和下载服务未实测。

## 最近实现与待验证证据

| 实现提交 | 远端回归入口 | 需要额外确认 |
|---|---|---|
| bd4dab4、6038671 | windows-products、power-save-and-compact-settings | 默认安装检测、三种语言、缺失与版本差异、远端隔离 |
| 568fa1f | windows-doctor | 真实安装签名、应用模块及诊断隐私 |
| 5481e22 | windows-state、windows-deploy | 写锁竞争、断电恢复、受管快捷方式及同名冲突 |
| 9a118e2 | windows-integrity | 运行时和脚本摘要、签名来源、修改后拒绝更新 |
| ec86a26 | windows-switch、power-save-and-compact-settings | 模拟助手握手和状态变更必须辅以真实冷切及跨版本回滚 |

以上入口均未在远端执行。不得把提交、候选入口或文本审查视为成功的测试结果。

## 明确缺口
- 不修改服务端权限、账号地区和免费层级。Windows 禁用 CLI 修改，保留官方 SSH 引导。原 macOS/Linux 源码保留。
- 账号冷切换依赖 macOS Keychain，Windows 未取得可用官方接口，禁止搬运登录凭据。未复用官方 Electron 配置目录。
- 桌面图标仅覆盖窗口和快捷方式，未改写签名 EXE。分组窗口与 macOS 原生标签不同。路径默认打开仅允许部分文件类型。卸载保留版本目录及用户数据。可另行移除未修改的非活动版本。
- 上游中文、主题、计量、统计、代理、远端聚合等通过打包器复用，待确认真实 Windows ASAR 结构、签名策略、运行布局和接口。仅有源代码不能证明可用。
