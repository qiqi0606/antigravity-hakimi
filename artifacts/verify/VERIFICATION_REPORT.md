# Windows x64 验收记录
基线为 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe，参考应用 2.40.0。Windows 分支 windows-parity。本页以实际执行结果为准。

| 项 | 状态 | 证据与限制 |
|---|---|---|
| AC-1 | 未通过 | feature_list.json 和 windows/PARITY.md 已索引 292 项，含逐条核对要点，默认值、交互与错误行为仍需实测。 |
| AC-2 | 未运行 | 个人 fork 已核实，Windows GitHub CLI 未授权。没有 CI run、远端执行 SHA、退出码或产物。未在本地编译或测试。 |
| AC-3 | 未运行 | Edge 回环页面为模拟宿主。lifecycle 计划观察托管机窗口响应、可用控件、偏好重启、同版本切换与卸载。独立的 upgrade 任务计划执行 2.39.0 → 2.40.0 → 2.39.0。真实登录、额度刷新、历史、SSH、跨版本升级、回滚及原安装共存未验证。 |
| AC-4 | 未通过 | 独立子代理完成 65c3116、a52a09b、b36af8f、7e7bace、bcb27af、ffc7e6e、1608ce9、602e2fc、07f39cb、de26d82、1eb0d9d、ce2d702、9271c16、35637f2、c9142bd、3ab335e、4172125、17f9c39、bba6a5d、fa5a535、43a57c5 二十一轮只读评审，见 [发现与修正记录](REVIEW.md)。已补查 9f10652 对首装的修正。06a97b7 尚未独立复查。尚无运行证据。此前独立进程无法读工作区，自动审批拒绝把未公开差异外发，没有发送。 |

远端工作流 .github/workflows/windows-parity.yml 在公开个人 fork 运行。windows/verify.ps1 保存 Windows 镜像、架构、提交、Node 与 PowerShell 版本、命令及退出码到 ci/results.md，逐套件保留 TAP 和模拟页面截图。零退出码不能替代依赖平台的用例审计，特别是原测试内直接 return 的情形。

## 当前证据
2026-12-13 14:40 UTC 两次 git ls-remote 超时后，通过 GitHub 公开接口只读核对个人 fork 和上游 main，仍均为上述基线，fork 的 parent 为 cli117/antigravity-hakimi，未列出 windows-parity 分支。上次 Windows CLI 设备登录进程已经结束。恢复时 gh auth status 退出码仍为 1，未检测到目标个人账号的 Git 写授权。独立审查器进程结束码 0 只表示生成了阻塞说明。没有测试通过的含义。
当前计数为 274 项开发中、0 项待处理、18 项阻塞、0 项通过。源码入表只代表识别了可复用或修改的位置，套件命令未证明单项覆盖。
新增更新检查同时读取官方 Windows 清单与个人分支提交。官方版本可尝试暂存和退出后切换，切换前增加助手摘要、目标摘要和签名检查，要求新进程在 45 秒内出现可响应窗口并稳定 5 秒。检查仅判断同路径窗口响应，不能证明主界面功能正确。分支更新要求维护者从已成功的同一分支 push 任务核实 windows/verified-source.json。源提交和候选版本的每个允许文件均需匹配其 SHA-256，打包规则不得改变。清单未独立签名，当前没有合格的 Windows 目标。已读取官方公开清单和两份对象元数据。安装包下载、验签与启动尚未执行。

## 最近实现与待验证证据

| 实现提交 | 远端回归入口 | 需要额外确认 |
|---|---|---|
| bd4dab4、6038671 | windows-products、power-save-and-compact-settings | 默认安装检测、三种语言、缺失与版本差异、远端隔离 |
| 568fa1f | windows-doctor | 真实安装签名、应用模块及诊断隐私 |
| 5481e22 | windows-state、windows-deploy | 写锁竞争、断电恢复、受管快捷方式及同名冲突 |
| 9a118e2 | windows-integrity | 运行时和脚本摘要、签名来源、修改后拒绝更新 |
| ec86a26 | windows-switch、power-save-and-compact-settings | 模拟助手握手和状态变更必须辅以真实冷切及跨版本回滚 |
| 73fd20c、b2097ea | windows-ci、windows-evidence | 逐项 TAP、空跑或跳过不计通过、生成文件来源 |
| d794450 | windows-cache、windows/lifecycle.js | 官方签名、缓存重用和失败保留 |
| 7579700、84d93d8 | windows/render-smoke.js、windows/lifecycle.js | 三档模拟页面与真实窗口分开报告，未出现控件不能算通过 |
| 4ed58a0、847bdbd | windows-update、windows-source、windows-feed | 组合更新不兼容、手动强制同步、下载失败和确认后冷切 |
| 41bf1b6 | windows-image、windows-deploy、icon-manager | WIC、ICNS 图层、多尺寸图标和托管快捷方式还原 |
| 276dd0e | windows-meter | 合成数据的上下文、告警、八类错误、速度统计和热力图阈值 |
| 86a1b73、65c3116、6d80a08 | windows-shell | 跨块 UTF-8、ANSI、长脚本、独立控制台启动与工作目录 |
| c74c7e5、c3b2f4d | windows-files、file-context-menu | 已授权 UNC、编辑器跳行和终端启动失败 |
| 10a0272、b700d11、c72192a、cd81818 | windows-integrity、windows-state、windows-switch、windows-asar、windows-deploy | 中断恢复、记录一致性和文件占用 |
| 9e1b0d8、52f931a、9fd1fec、3a0c831 | windows-source、windows-update、hakimi-updater | 哈希、候选失效和原生 Windows 清单。合成压缩包仅覆盖状态机 |
| 1a598ad、0afb407、3a8d8f9、84152cf | windows-preferences、windows-sender | 主视图授权、远端会话重连和过期账号拒绝 |
| 5530d99、a2ce664 | windows-tabs、account-switcher | 标签替换、目录保护。没有可移植账号冷切换证据 |
| c598366、ef5ca51、a52a09b | windows-evidence、windows-ci、windows/lifecycle.js | 核对命名用例、实际窗口挂载、额度偏好重启、独立资料目录 |
| ae739f5、582ce7b、386da36 | windows-publication、windows-deploy | 改名前、写收据、指针切换、冲突隔离、回收及意外中断 |
| b36af8f、4216e33 | windows-shortcut、windows-state | 真实 Windows 快捷方式占用、同名冲突、异常恢复和旧版复核 |
| 54f95ca、d080120、eb0a93a | windows-products、windows-history、file-context-menu | 目录联接、CLI 归档与平台专属路径 |
| e34499f、2044dd9 | windows-sender、windows-tabs | 新旧导航事件、任务撤销、晚到输出和本地来源 |
| 5b95af7、e51ea17、640f02b | windows-deploy、windows-publication | 官方路径、旧记录、未封存目录与成功切换后的版本保留 |
| 33de0d8、ba6b097 | windows-history、windows-feed | 统计文件隔离、简化清单复取和完整包校验 |
| 5135064、0d48549 | windows-fork、Edge 与可见性记录 | [14 个宿主分支核对项](../../windows/FORK_ACCEPTANCE.md) 均未实测 |
| 2613f3a | windows-ssh-pack、windows-sender | 引导字节保持、会话跟踪和 Linux 远端交互 |
| dd1d3f3 | windows-icon-selection | 拖放与选择的文档绑定、预览后改动和窗口实际图标 |
| ab6ea3f、22c3e86 | windows-sender、windows-tabs | 复用主视图、导航和多来源歧义 |
| 6079d1b、6dfa2ff | windows-cache、windows-update、windows-integrity | 显式离线、自动重取、来源 ASAR 和目录摘要 |
| 7b25db0 | macos-window-reopen | 受管目录内的窗口关闭和后台常驻 |
| 3513725 | windows-state、windows-switch、windows-publication | 三版本恢复与启动后中断重试 |
| 5f70c90、4822281 | windows-evidence、windows-ci、windows-source | 两次启动与原始动作、完整套件、逐个用例 |
| 5aefc5f、5ff5365 | windows-deploy、windows-publication | 后台进程、占用保护、部分删除与未知内容保留 |
| 1a6b736、d9ce411 | windows-fork、windows-evidence、windows-source、render-smoke | 三个缩放下普通页及分支菜单的六张模拟图和控件命中，另需真实会话分支证据 |
| 678d5e9、014c86a、da27ed4 | windows-state、windows-publication | 双日志与损坏目标、可逆移除互斥、回收写入失败 |
| 123b0b1 | windows-sender、windows-tabs | 取消导航后隐藏标签恢复、旧任务失效与主框架变化 |
| 1efd0b4 | windows-history、quota-cycle | 镜像记录去重，只读桌面来源、历史账号归属与周期汇总 |
| 86aca4f | windows-deploy、asar-and-pruning、codesign | 仅 macOS 用例不计，临时目录联接与非 macOS 进程断言 |
| f1fc39c | windows-ci、windows-evidence | 原始 TAP、桌面及 PowerShell 与报告相符，跨倍率 PNG 不复用 |
| d18d5e0 | windows-evidence、render-smoke、lifecycle | 模拟各档布局，真实两次打开 Token 面板、确认可见热力图分页并关闭 |
| d77a638、d2a9fd0 | windows-profile、windows-evidence、windows-source、lifecycle | 独立日志与崩溃目录，五个阶段及 runner 外层默认目录检查 |
| 158a9b4 | windows-history、ssh-remote | SSH 共享两套本机目录时，排除已同步和新增调用，缓存更新一致 |
| 03b3d38、26d1e77 | quota-cycle、windows-history | 短会话、带时间的加载、空会话首轮、两种入账顺序、保留真实时间 |
| 073311e、85c27e0 | windows-history、windows-preferences | 实时来源与账号、未识别账号、页面变化、SSH 共享来源、跨会话和过期配对 |
| 7e57f99 | windows-history | 更正用量、匿名分叉、混入损坏行和重复扫描 |
| 7dea1c1 | windows-evidence、lifecycle | 额度开关不可用时重启仍操作 Token，两个窗口与偏好证据分开核对 |
| 31e9f55 | windows-evidence、render-smoke | 模拟额度控件命中、偏好、恢复与三种语言 |
| e0ebb20、c90321a | windows-history | 同输出不同输入和缓存，实际解析的模型和档位差异 |
| 200285a | windows-history | 同调用 ID 在两个主机及共享目录中的入账顺序与迟到确认 |
| faf3e5f | windows-history | 明确 ID 的跨日修正、旧档中断、冷读和 CLI 及未分配来源保留 |
| 29e936e、5f18f29 | model-quota、Edge 模拟 | 输入法、AltGr、系统关窗、标签键冲突、录制与取消、缩放后可见范围 |
| 899953f、5afaea5 | windows-history | 同日已知贡献修订、旧档余量、部分日志缺失、跨日冷读 |
| c1830b2、7a848c2 | windows-history | 匿名模型档位、宿主显示名和 SSH 多别名同源去重 |
| 15a2368 | quota-cycle | 缓存单独变化、确认失败再试和路由切换隔离 |
| c78e7db、f635aaa | quota-cycle、windows-preferences | 归档中转、失联再登录、初次归属保留和无效编号隔离 |
| 5cc5b4a | model-quota | 旧 Alt+F4 的动作与预设，Windows 忽略，macOS 仍接受 |
| cd65a31、b904d69 | windows-history | 原始 ID、配置别名和标签回退，三条 SSH 记录的六种顺序 |
| de26d82、c9341c9 | model-quota、quota-cycle、windows-preferences | 异步表单切换、旧响应、非空历史中的仅计划刷新、语言和统计来源切换 |
| 13931bb | windows-evidence、Edge 模拟 | 默认关闭、左下角直达、告警、复制、权重、手填及单人校准、重置确认与关闭 |
| a121ca9、eb19917 | windows-state、windows-shortcut、windows-image | 部署和应用内图标修改写后复读，资料参数丢失时保留日志 |
| 7e00e62、52490ef | windows-evidence、Edge 模拟 | 六种共享核算状态、真实比例及重置后禁用校准 |
| 9148a20、d43c41f、ce2d702 | windows-ssh-pack、windows-source | 离线源额外条目、发布清单和渲染产物条件 |
| ef21cd5、8292227 | windows-setup、windows-switch | 安装来源、选择时的状态摘要、维护操作、提交后未观察到启动的提示 |
| b11cd5e、e1a6f47、c9f1d28 | windows-deploy、windows-setup | 跨版本占用、启动结果、首次恢复、旧版回收 |
| 0f73375、6df533d | windows-evidence、lifecycle | 在线、诊断、缓存、回滚、卸载的进程协议及两次受管启动 |
| 35637f2、928ebf5 | windows-source、native-setup | WPF 窗口、四种来源、忙碌保护、截图、程序及配置摘要与交付字节 |
| 861590a、c92097e、3ab335e、2d08883、f00705e | windows-evidence、windows-source、lifecycle | 正式安装器通过缓存来源启动客户端。核对安装器摘要、机器默认运行时、安装回执、客户端响应、快捷方式和正常退出后清理 |
| 0ab1398、4172125、5d14f49、17f9c39 | model-quota、quota-cycle、windows-sender | 周期校准表单归属，登录、切页及 SSH 乱序返回，失败时可见页面的有限重试 |
| bce6bd9 | windows-evidence、render-smoke | 另加三张模拟会话图，核对页面四次轮询的上下文、速率、缓存、额度及历史，必须观察网络故障及恢复 |
| eddbad9、3d66230、bf978c1、01b96e9 | model-quota、render-smoke | 页面可见性和 SSH 重试、过期额度提示、可见顶栏和溢出菜单 |
| 4a0cd91、bba6a5d | windows-feed、upgrade | 两个固定官方来源、切换助手、窗口响应、回滚和卸载。只取得公开元数据 |
| 8103017、fa5a535 | windows-update、windows-evidence、windows-ci、upgrade | 文件占用时拒绝旧指针，核对原目录、额外版本、回执、资料标记及原始日志 |
| 9f10652 | windows-state、windows-setup | 首装和重装明确空槽及激活操作校验，已独立静态复核 |
| 51072b1 | windows-ci | 单次生成和提前上传，校验同一运行、同一尝试、日志和渲染器摘要。未执行 |
| 8fe1e46、06a97b7 | power-save-and-compact-settings | 模拟 Electron 句柄丢失、查询失败、释放失败及界面读数。无设备休眠证据 |
| 43a57c5 | network-settings | 子进程模拟受管代理重启、混合大小写还原、未知会话拒绝。尚未执行 |

cross-version.json 和 upgrade-profile.json 计划记录三个未登录窗口、两个版本和隔离目录的变化，仍无远端实测。详见[跨版本验收](../../windows/README.md#跨版本验收)。

install-click.json 计划独立记录从图形界面调用缓存安装到卸载的结果，不能代替首次在线安装、实际鼠标键盘、跨版更新或登录后的数据验证。以上入口均未在远端执行。不得把提交、候选入口或文本审查视为成功的测试结果。

## 明确缺口
- README 第 34 行声明输入与输出速率。payload/dist/meter-core.js 第 505 至 524 行的计算没有独立输入耗时，先保留 METER-7 阻塞，待实机核对。
- 1b26fc1 仅增加离线模拟约定三行注释。未实现该场景，无开关或自动改写，更不作为验收结果。
- 不修改服务端权限、账号地区和免费层级。Windows 禁用 CLI 修改，保留官方 SSH 引导。原 macOS/Linux 源码保留。
- SSH-7 未实现。[官方 SSH 条件](https://antigravity.google/docs/ssh/) 仅列 Linux x64 和 arm64 远端，没有找到获准的已有 Mac 桌面附着接口。阶段性本地接入不代表已连接。
- 账号冷切换依赖 macOS Keychain，Windows 未取得可用官方接口，禁止搬运登录凭据。未复用官方 Electron 配置目录。
- 桌面图标仅覆盖窗口和快捷方式，未改写签名 EXE。分组窗口与 macOS 原生标签不同。路径默认打开仅允许部分文件类型。卸载保留版本目录及用户数据。可另行移除未修改的非活动版本。
- 上游中文、主题、计量、统计、代理、远端聚合等通过打包器复用，待确认真实 Windows ASAR 结构、签名策略、运行布局和接口。仅有源代码不能证明可用。
