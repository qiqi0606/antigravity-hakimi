# 哈基米 Windows x64 开发分支
未通过验收。不要在日常机器运行未验证的构建。按任务约定，构建和验证仅在经授权的免费个人 fork Windows Actions 中执行。

## 入口
工作流调用 windows/verify.ps1，先从 src/renderer 生成 meter-renderer.js，再运行回归。源码检出时的生成文件仍为上游版本。需要 Node.js 22.4+、Windows PowerShell、7-Zip x64。Windows 远端测试另用 Python 3.12 构造合成 ZIP 与 tar.gz。CI 成功产物 windows-build-tools 包含构建工具，不含 Google 客户端。

以下命令说明隔离环境中的流程，均从已生成渲染层的工具根目录运行。

- 在线准备使用 `node windows/official.js`。从官方清单下载到 LocalAppData 下的 HakimiDownloads，核对 SHA-512 和签名并解包，输出版本 ID。不会运行官方安装器。已验证的包在暂存完成后写入单槽缓存，旧包遭修改或被占用时保留原文件。`node windows/official.js --cached` 明确仅用本地缓存，`node windows/official.js --local` 只读使用默认安装位置的官方客户端。
- 离线准备使用 `node windows/deploy.js stage "D:\Trusted Source\Antigravity"`。仅接受可信、获授权的完整 x64 程序目录。签名仅证明 EXE 来源，无法证明外置 ASAR 或 DLL 未遭改动。不要传入个人资料目录。
- 安装使用 `node windows/deploy.js activate <版本ID>`，或使用 `node windows/deploy.js install "D:\Trusted Source\Antigravity"` 一次执行离线准备和激活。双击桌面“哈基米”快捷方式启动。程序版本在 LocalAppData 的 HakimiDesktop，Electron 参数指向 HakimiProfile。内置服务是否遵守独立资料目录尚待核对。
- 诊断使用 `node scripts/doctor.js` 或 `node windows/deploy.js doctor`，只读检查签名、目录和 ASAR 摘要、版本、模块入口、同路径进程与配套工具。可用 `node scripts/doctor.js --json --allow-missing` 查看安装前状况，或 `--from <官方程序目录>` 比较指定来源。缺少支持的模块或安装异常均不能证明实际渲染正常。运行时异常请先正常退出，使用 `node windows/deploy.js rollback` 切回上一次激活的版本。首次安装没有上一个版本。遇到文件占用不强杀进程。诊断发现切换中断时，正常退出后用 `node windows/deploy.js recover`，按已写入的安装记录修复快捷方式。安装、更新和换图标共用写锁，遇到冲突请等待当前操作结束。
- 配置页可拖入或选择本地图片，居中裁剪，透明角或原图模式保留轮廓。HEIC 等格式取决于已安装的系统解码器，ICNS 仅支持内含方形 PNG 图层的文件。确认后更新窗口和桌面快捷方式的多尺寸图标，保留官方 EXE。也可使用 `node windows/deploy.js icon "D:\Images\app.ico"`，还原使用 `node windows/deploy.js icon default`。
- `node windows/deploy.js uninstall` 解除激活并移除受管快捷方式，保留版本和数据以便回滚。确认不再需要该版本后，在完全退出应用的情况下使用 `node windows/deploy.js remove-version <版本ID>`。只有非活动且目录摘要一致的版本可删除，任何额外文件均会导致拒绝。不会清除配置、账号或下载缓存。

## 暂存与异常恢复

版本完成打包后，先记下暂存操作及原始摘要。收据完整落盘后才改名，并在校验签名、文件树和工具记录后更新候选指针。执行 `node windows/deploy.js recover` 时，未完成的准备最多恢复到暂存状态，不会自行切换到新版。连续自动更新时，待新版窗口稳定启动后，再核实原回滚版本的来源、标识、引用、完整性和进程占用。仅回收明确被取代的后台副本。手工来源、当前版和上一版、含额外文件、链接或正在占用的目录保留。复制中断且无完整收据的目录仅做诊断。

移除前在受管目录内封存版本清单。若移动中断或遇占用，文件完整且原状态没有被其他操作替换时，恢复原来的暂存和回滚入口。移除不完整时，剩余文件留在同卷隔离目录。先正常退出进程再运行 `node windows/deploy.js recover`，查看 `removals` 中的 removed、restored 和 retained。仅处理与原清单相同的剩余内容，新增、改写或有链接的目录继续保留。请勿手动改写移除记录或把隔离目录当作可启动版本。

如果诊断给出暂存记录 ID，且常规恢复明确遇到损坏或冲突，关闭客户端后使用 `node windows/deploy.js isolate-stage <记录ID>`。只移开对应的暂存操作记录，候选目录、收据与当前版本均原样保留。不要从未知内容重建签名或收据。之后重新诊断再决定重试、回滚或解除激活。识别不了的记录不能自动修复。

[官方资料目录说明](https://antigravity.google/docs/agent-settings/) 列出桌面数据的默认位置。统计只读查看当前用户的 `.gemini/antigravity`、`.gemini/antigravity-cli` 和独立资料目录内 conversations 中的会话文件元数据及 brain 内的 transcript.jsonl 用量。按调用标识或同来源的相对路径和步骤去重。未确定归属的用量仍进入总量，不归入当前账号的周期占比。统计模块不跟随联接或符号链接，不在旧目录回写，不将正文放入用量归档。归档和偏好只写入独立的 HakimiProfile/antigravity-data。尚未证明官方后端会把会话写入此目录。

## 远端证据

工具与证据分开上传。commands.json 记录环境、命令、耗时、退出码、TAP 和不适用项。feature-evidence.json 只索引相关命令。fixture-*.png 与同名 JSON 来自三个缩放比例的 Edge 模拟页面。每个倍率各记录普通页和展开的分支菜单，复核原图摘要和按钮命中。窄屏检查通过实际可见的“更多统计指标”入口打开 Token 面板，只有圆环时单独记录。生成来源记录前再次核对每份命令日志、PowerShell 解析结果、生命周期和六张截图。模拟程序点击不能证明真实鼠标、键盘或会话服务可用。lifecycle.json 使用独立桌面客户端，检查窗口响应、正常关闭和重新打开、复用缓存、同版本重装、回滚和卸载。Windows UI Automation 仅按已知控件名查找并调用当前测试进程的面板与额度按钮，不拍摄登录界面。未观测到的交互、授权数据、跨版本和真实官方安装共存均需单独验收。CI 排除项仅按已审计的完整用例名匹配，单独记录原因。要求套件中的其余名称与 TAP 逐条相符，不能用通过总数抵消漏跑或重名。

## 窗口和账号

只接受宿主创建流程登记的聊天窗口。主视图、主框架、会话和服务地址需相符。SSH 需要主机登记和当前会话来源一致，断开时不回退读取本机历史，重新连接按宿主信息确认新端口。标签只在当前聚焦窗口执行切换，SSH 与本机之间不共享对话标题。配置 IPC 仅传递允许的界面项。周期操作若发现账号已经变化，需刷新后再操作。Windows 账号凭据管理及冷切换仍不可用。

## 更新边界
官方源通过签名与摘要验证后使用当前工具暂存。显式离线缓存校验失败会停止。自动准备可重新取得当前目标的完整官方包。仅更新哈基米时，复用的本机来源必须与原目录和 ASAR 摘要一致。应用内确认后，独立进程最多等待 90 秒正常退出，再切换快捷方式并启动。新进程需在 45 秒内出现可响应的主窗口并连续响应 5 秒，异常时尝试恢复切换前的当前版和原回滚目标。新进程仍占用资料目录时只切换快捷方式，请正常退出后再打开。不强杀进程。上次未完成的切换会在配置页提示。打开新版本前应保留旧版以便回退。
哈基米来源为构建记录中的个人 fork Windows 分支。版本检查沿用上游 Atom、公开 Git 引用和有大小限制的双向比较，不调用 GitHub REST API。自动检查只处理确定领先的分支。候选提交里的 `windows/verified-source.json` 需由维护者从同一公开分支的成功 push 任务中取回并核对，绑定源提交、作业编号、尝试次数、渲染层与实际窗口检查，以及每个允许打包文件的路径、大小和 SHA-256。未取得成功证据前不生成占位清单。托管机若停在登录页，单独记录安装和窗口响应，缺失的控件不能通过。

下载器只读取个人 fork 的固定提交文件，分别核对已确认源提交与候选提交的内容。清单过期、文件缺失、下载失败、打包程序或注入规则发生变化时停止自动更新。兼容时只使用当前已安装的受管工具暂存，新代码在用户确认切换前不运行。清单由维护者确认，未采用独立数字签名，信任边界包括个人分支及其维护者、GitHub、CI 和当前用户控制的安装根目录。整个根目录可被同一用户进程改写时，本地摘要不能单独保证真实性。

构建时另在版本目录外写入独立记录，绑定提交、版本、工具与完整文件树。激活、回滚及恢复快捷方式时重新核对该记录与原 EXE 签名。缺少记录的版本不能直接激活，不应基于未知内容自行补写。更新助手还要复核构建时的 Node 路径及摘要。

官方和哈基米同时有更新时优先组合准备。新版结构不兼容时可回到原官方版本并单独准备哈基米。失败的版本组合会记录，手动同步可以重试。Windows 分支落后于本机或分叉时自动检查会保护本机提交，手动同步仍受来源校验约束。没有旧版的匹配缓存或本机官方副本时，单独更新哈基米可能需要等待官方兼容版本。

CI 工具根目录包含 windows/toolset.json，记录提交、分支和所需文件的 SHA-256。不要直接用源码检出替代这个产物。若当前提交尚未包含最新渲染层，工作流可以生成供验收的工具，自动更新的一致性检查会跳过。需要由维护者取得 CI 生成的 meter-renderer.js，按原字节纳入分支并再次通过 CI，禁止手改该生成文件。

## 参考仓核对
下表为只读源码参考，均未运行或复制发布包。前三个仓库的 package.json 均声明 MIT 和 1.0.0，未据此推定 Google 程序文件可分发。

| 仓库 | 提交 | 观察 |
|---|---|---|
| tootal/antigravity-hakimi | 4a590c2c6e9c35fd1b27cdda134af5abf64f0872 | 独立目录构建 |
| zerofancy/antigravity-hakimi | 7bb12b2088ed603f65d21023d8cf7e8569660cc8 | x64 Windows 清单与两阶段解包 |
| zhangga/antigravity-hakimi | ac5bf607055f794212216f04578073101da7142a | Windows 文件占用限制 |
| LittleQxy/antigravity-hakimi-windows | f7d00850c0e8a30ac9f098b931ddcebb459cb512 | 未核实可用许可，未引入代码 |

## 会话分支与 SSH

对话、已完成回复和 Side Question 的分支使用宿主原生入口。见[实机核对说明](FORK_ACCEPTANCE.md)。界面汉化和模拟菜单结果不代表新会话已创建。

Windows 使用宿主原有 SSH 引导。[官方主机要求](https://antigravity.google/docs/ssh/) 列出 Linux x64 和 arm64，未支持连接已有 Mac 桌面。诊断显示本地跟踪模块及引导标记，未测试远端登录、连通性或额度。

## 本机代码块

Windows PowerShell 用于 PowerShell 与通用终端代码块。标为 pwsh 的代码需要 PowerShell 7，bash 与 sh 使用已安装的 Git Bash。不会将找不到的解释器静默改成另一种语言。CMD 拒绝 UNC 工作目录及超过 8191 字符的单行。内嵌运行的长 PowerShell 或 Bash 代码从标准输入读取，其他程序的参数仍受各自 Windows 限制。

需要批处理文件或超长外部脚本时，在本次运行的独立临时目录写入所选代码，遵循系统脚本执行策略。进程结束时只清理未修改的脚本，异常退出、宿主比独立终端先退出或文件占用时可能保留。请勿从聊天中运行含凭据或未经检查的命令。SSH 窗口不在本机运行代码块。
