# Windows x64 验收记录
基线为 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe，参考应用 2.40.0。Windows 分支 windows-parity。本页以实际执行结果为准。

| 项 | 状态 | 证据与限制 |
|---|---|---|
| AC-1 | 未通过 | feature_list.json 和 windows/PARITY.md 已索引 293 项，含逐条核对要点，默认值、交互与错误行为仍需实测。 |
| AC-2 | 未通过 | 已在个人公开 fork 的 Windows Actions 运行。失败、未运行和跳过均无通过记录。未在本地编译或测试。 |
| AC-3 | 未通过 | 已实测 2.40.0 两次启动、正常退出、在线与缓存安装、同版和跨版回滚、卸载。第十三轮已验证图形安装和受管目录隔离。真实账户、实机共存、SSH 与配套客户端交互仍不完整。 |
| AC-4 | 未通过 | 第三十六轮独立评审截至 63908e6，后续修正仍需复核。见 [发现与修正记录](REVIEW.md)。此前独立进程无法读工作区，自动审批拒绝把未公开差异外发，没有发送。 |

## 原版与 Windows 画面对照

对照在个人 fork 免费 Windows 托管机上的独立浏览器目录进行。旧版使用 Edge 的单次截图。49147145567 使用与 Playwright 固定版本匹配的 Chromium 160.0.8195.19 连续截图。两个页面各自加载原版或 Windows 的渲染脚本、计量器逻辑和本地化文件。输入为公开的固定模拟值，窗口内容区 1440 × 960 CSS 像素，浅色与深色各覆盖 100%、150%、200%。对比原始 PNG 全图，同时检查组件矩形、16 项样式、百分比与实际进度条宽度。这些截图没有连接个人账号，也不是 macOS 实录。

| 运行 | 完全匹配 | 另列的 CLI 文字差异 | 未通过 |
|---|---|---|---|
| [49141282874](previews/49141282874/comparison.md) | 30 / 54 | 12，仅根据范围分类 | 12，其中 150% 快捷键弹出层宽差 0.67 CSS 像素 |
| [49142450796](previews/49142450796/comparison.md) | 38 / 54 | 12，另用相同标题复现全部 12 组整图零差异 | 4，均已保留原图和像素数 |
| [49144046502](previews/49144046502/comparison.md) | 36 / 54 | 12，同文案复测一致 | 6，首次不同 1 至 50 像素。复拍结果另列，不覆盖第一次 |
| [49147145567](previews/49147145567/comparison.md) | 42 / 54 | 12，全部同文案对照也连续匹配 | 0，原始标题差异没有算成完全一致 |

| 49142450796 的画面 | 上游 | Windows | 测量 |
|---|---|---|---|
| 深色会话 | [原图](previews/49142450796/context-dark-1-upstream.png) | [原图](previews/49142450796/context-dark-1-windows.png) | 0 个不同像素 |
| 浅色用量 | [原图](previews/49142450796/history-light-1-upstream.png) | [原图](previews/49142450796/history-light-1-windows.png) | 0 个不同像素 |
| 150% 快捷键 | [原图](previews/49142450796/shortcuts-dark-1.5-upstream.png) | [原图](previews/49142450796/shortcuts-dark-1.5-windows.png) | 0 个不同像素 |
| 剩余额度 | [原图](previews/49142450796/remaining-dark-1-upstream.png) | [原图](previews/49142450796/remaining-dark-1-windows.png) | 44 个不同像素 |

[Windows 专属场景第一版](previews/49142867317/platform.json) 通过每组 15 步的六个模拟场景。[人工核图](previews/49142867317/platform-light-1-windows.png) 仍见隐藏计数占位，400ff74 已纠正，并补充实际显示框检查。没有把账号状态查询认定为真实账号切换。

[49143448967](previews/49143448967/platform.json) 以 a78a2b5 补测 Windows 专属控件，在浅色和深色各三种缩放下通过 19 步模拟。核对隐藏区的实际布局框、键盘焦点、语言、只读刷新、连续拖动只提交一次、单个色块复位。重看[浅色](previews/49143448967/platform-light-1-windows.png)和[深色](previews/49143448967/platform-dark-1-windows.png)原图，空白徽章与 0 已消失。

## 四次连续截图

[49147145567](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49147145567) 检查 39bd183873c874f3b929fb9517456100741e0eef。首次测量及其后三次分别比较，每个版本还要逐对比较相邻画面。测量在页面就绪后开始，不代表启动首帧。保留[逐次结果与摘要](previews/49147145567/comparison.json)和 [480 张原始截图](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49147145567/artifacts/16689889692)。后者受 Actions 保存期限限制。

| 模拟页面 | 上游 | Windows | 四次结果 |
|---|---|---|---|
| 深色当前会话 | [上游图](previews/49147145567/context-dark-1-upstream.png) | [Windows 图](previews/49147145567/context-dark-1-windows.png) | 每次 0 不同像素 |
| 浅色用量 | [上游图](previews/49147145567/history-light-1-upstream.png) | [Windows 图](previews/49147145567/history-light-1-windows.png) | 每次 0 不同像素 |
| 深色速度 | [上游图](previews/49147145567/speed-dark-1-upstream.png) | [Windows 图](previews/49147145567/speed-dark-1-windows.png) | 每次 0 不同像素 |
| 浅色剩余 | [上游图](previews/49147145567/remaining-light-1-upstream.png) | [Windows 图](previews/49147145567/remaining-light-1-windows.png) | 每次 0 不同像素 |
| 150% 快捷键 | [上游图](previews/49147145567/shortcuts-dark-1.5-upstream.png) | [Windows 图](previews/49147145567/shortcuts-dark-1.5-windows.png) | 每次 0 不同像素 |
| 浅色配置 | [上游图](previews/49147145567/settings-light-1-upstream.png) | [Windows 图](previews/49147145567/settings-light-1-windows.png) | 每次 492 个不同像素，仅标题 |
| 浅色调色 | [上游图](previews/49147145567/palette-light-1-upstream.png) | [Windows 图](previews/49147145567/palette-light-1-windows.png) | 每次 492 个不同像素，仅标题 |

离线配置页未接入客户端服务，截图中部分卡片显示读取中或读取失败。Windows 的 agy CLI / VS Code 入口只提供配套能力，保留服务限制。12 个原始标题差异全部保留。此前 [49146924998](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49146924998) 在启动 Edge 测量前退出，未计入有效测量。独立的 Windows 界面与模拟交互仍在 Edge 运行。

## 真实客户端的主题和重启

[49145852317](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49145852317) 对应 63908e6e7c6eb5d193b8d807f7bb1cee3b8ad70b。见[命令、退出码与两次窗口记录](runs/49145852317-1.json)。

- 适用 TAP 440 项通过，另有 44 项未执行。安装窗口 19 项通过，115 条命令中 114 条退出 0。未登录的 `lifecycle` 退出 1，缺额度、已用默认值及额度切换后重启数据。
- 真实 2.40.0 首次窗口从会话页经速度和配置再回到会话，最后选中速度。重新启动时确认速度选中，再还原会话。浅色和蓝色预设也在重启时恢复。两次退出后分别核对受管配置。签名 2.39.0、2.40.0、2.39.0 三次启动均响应并正常关闭，卸载保留资料校验标记。
- 画面对照工具在初始化时未能取得截图。该步骤在 115 条命令之外，整体工作流失败，未上传验收包。


[49144046502](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49144046502) 对应 f317dd4bad242461d6cb98082e58b47387b9477f。见[详细记录](runs/49144046502-1.json)。438 项适用回归通过，44 项未运行。115 条命令中 113 条退出 0，另两条退出 1。此轮没有产物。

- 2.40.0 实际窗口中，首次选择蓝色热力图预设和浅色主题。退出并重新打开后两者保持，随后切回紫色预设，主题先选深色再恢复跟随，两次退出均核对受管配置。测试通过辅助功能树阅读界面，未获取用户资料。
- `lifecycle` 未确认实时额度卡、默认显示已用和手改后重启保持。公开环境未登录。安装窗口及同版本回滚通过。
- `upgrade` 在跨版本回滚阶段失败。已确认 2.39.0 升级到 2.40.0，两次窗口均响应且正常退出。回退的快捷方式和诊断已指向 2.39.0，未取得该次窗口响应、退出或后续移除的证明。未把故障归因于未登录。

[49142450796](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49142450796) 对应 67959c664de0bc069d5ca6c75273e2d057cfa8ae。查看[命令、环境与窗口记录](runs/49142450796-1.json)。Windows Server 2022 x64 镜像 win22 20261207.389.1 使用 Node v22.23.5、PowerShell 7.6.10。运行结论为失败，未上传安装包。

- 437 项适用 TAP 通过，失败、取消、跳过均为 0。另有 44 项未执行。安装窗口 19 项已通过，114 条命令中 113 条退出 0。
- 在 2.40.0 的未登录窗口中，主题朗读名称由跟随宿主切至浅色，退出后受管配置为浅色。再次启动依然显示浅色，切到深色再恢复跟随，退出后再次核对配置。记录没有读取账号、端口号或真实用户画面。
- 受管资料中使用合成用量，累计卡从 12,345 更新为 35,801，重启保持。跨版本检查按 2.39.0、2.40.0、2.39.0 顺序执行，升级命令退出 0。
- 四组离线画面仍有不同像素，详见上表。登录页没有额度卡，无法完成默认已用和额度偏好重启检查。lifecycle 退出 1，原始证据完整，完整验收没有通过。

## 可复核的 Windows 构建

[49139560881](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49139560881) 在提交 7b0d71b723105147f044e4e7b4d8304b4b8a0d5c 首次将构建和未登录验收从账号验收中分开。环境为 Windows Server 2022 x64，镜像 win22 20261207.389.1，Node v22.23.5 和 PowerShell 7.6.10。任务本身成功。[命令和退出码](runs/49139560881-1.json) 仍标明完整验收为 false。

- 429 项适用 TAP 回归通过，无失败、跳过或取消。另有 44 项未运行，不计为通过。完整 110 条命令中有 109 条退出 0。node windows/lifecycle.js 退出 1，保留三项未观测值。原始日志核对成功。
- 图形安装器编译与窗口实测退出码均为 0。19 项安装器检查包含隔离提示。已操作默认在线来源、切换至缓存、安装、启动及状态刷新。[原始安装器截图](previews/49139560881/setup-window.png) 来自远端 Windows。
- 在 2.40.0 的两个未登录窗口中，已实测上下文、速度和配置切换，日、周、月、年、累计再返回日视图。另一份受管资料只加载合成的 12,345 Tokens。追加记录后实际累计卡变成 35,801 Tokens，重启后仍显示 35,801。没有使用真实聊天内容。
- [顶栏和额度卡模拟页](previews/49139560881/fixture-1.png) 与 [会话详情模拟页](previews/49139560881/fixture-session-1.png) 为 Edge 页面，不能证明真实账号额度可读。两个已安装窗口均显示 Google 登录入口，未能验证额度卡、默认已用、偏好跨重启保留。未将用户登录材料送入公开 CI。
- 官方签名来源从 2.39.0 升至 2.40.0，再回滚至 2.39.0。三个版本阶段均核对可响应窗口、退出、原始来源和资料保留。默认资料路径没有写入。未测试既有用户资料与官方安装共存。
- [隔离验收包 16686988877](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49139560881/artifacts/16686988877) 有效期七天，840922 字节，SHA-256 为 `883e4714f2698bc55d3f7df6ccbabb1bfa953d9d914ed035ca3d110ac8f8acc2`。只含自有工具及来源文件，未签名。没有 Google 客户端、正式工具包或可推广的更新清单。

### 较早的构建与证据

| 运行 | 提交 | 实际边界 |
|---|---|---|
| [49136336010](runs/49136336010-1.json) | fd8194f | 首次生成临时隔离包。426 项适用回归通过，账户未验收，旧工作流标记失败。 |
| [49137129238](runs/49137129238-1.json) | f26504e | 427 项适用回归通过。加入合成历史刷新与版本诊断，旧判定仍记录登录缺项。 |
| [49137524871](runs/49137524871-1.json) | 2ff7f4e | 427 项适用回归通过。用累计卡分组限制数字匹配。生成文件有差异，后续提交 3d9d22d 已同步。 |
| [49139382870](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49139382870) | eeaaadb | 仅生成渲染器，未运行桌面用例。0a8d565 同步生成结果。 |
| [49140610789](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49140610789) | 1f3bf78 | 仅生成包含窗口标签和账号交接修正的渲染器，d91944c 同步。 |

## 先前记录

基线和公开 fork 的 parent 已通过 GitHub 核实，Windows GitHub CLI 已授权。分支 [windows-parity](https://github.com/qiqi0606/antigravity-hakimi/tree/windows-parity) 仅维护在个人仓库。292 项中 275 项开发中，17 项受阻，0 项通过。命令成功不等于对应的行为已经验收。

[首轮 49129869238](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49129869238/attempts/1) 在 2c34330a606aa3fb71cff8bf15042505fd4c18b4 运行。windows-2022，win22 20261207.389.1，Windows_NT 10.0.20348 x64，Node v22.23.5，PowerShell 7.6.10。97 条命令成功，11 条退出码 1。失败项为 hakimi-updater、icon-manager、windows-deploy、windows-evidence、windows-publication、windows-shell、windows-shortcut、windows-state、layout、lifecycle 和 upgrade。原始记录 [16683060864](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49129869238/artifacts/16683060864) 含 commands.json 中各命令参数、退出码、TAP、结果摘要及截图。WPF 安装器编译和窗口检查退出码均为 0，未签名。官方客户端安装在 online 返回 integrity，跨版验证止于 download-2.39.0。九张模拟截图不能证明真实应用已启动。

渲染器命令 node scripts/build-renderer.js 在首轮及 [第二轮 49130564574](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49130564574/attempts/1) 均退出 0。原样接收 ad60e7a、aa44a30，分别核对 SHA-256 512a5c7e63191001411be93b5724546788572c38d9d2e4fae3c9bb85efb58785、8dbe82d95a2c3c8686138e6f375e9af790b3f990b5380eba0710cfede5144830。生成物仅供分支同步，不能作为已验收的工具包。

第二轮 fba1bddb9aaf473a7c171f56c8412d86077f4c89 同镜像，102 条成功，6 条退出码 1。[16683580142](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49130564574/artifacts/16683580142) 记录 hakimi-updater、icon-manager、windows-shell、windows-shortcut、lifecycle、upgrade 失败。Edge 模拟布局通过，安装停止在 signature，跨版停止在 download-2.39.0。未声明已启动客户端。

[首轮命令记录](runs/49129869238-1.json) 和 [第二轮命令记录](runs/49130564574-1.json) 按实际证据保留每条命令、退出码、原始日志摘要、回归计数与排除项。首轮 420 例，401 通过、16 失败、3 取消。第二轮 421 例，415 通过、6 失败。均有 44 项排除，其中 17 项依赖 macOS 原生资源、3 项为其他平台操作、24 项涉及未启用的服务限制修改或远端账号替换。排除项无 Windows 通过记录。

分支更新只接受同一分支通过验证的 push 任务产生的 windows/verified-source.json 和对应文件摘要。当前没有已验证的目标。清单未独立签名。

### 真实 Windows 窗口和安装

[第三轮 49131055092](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49131055092/attempts/1) 使用 4c8d73bbbb73bef030af55e0117ed86a924b7a65。[第四轮 49131470382](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49131470382/attempts/1) 使用 a794cebfbf7123fb3118c720ad7835689b75baf3。详见 [第三轮命令和窗口记录](runs/49131055092-1.json)、[第四轮命令和窗口记录](runs/49131470382-1.json) 和 [未签名 WPF 安装器窗口](previews/49131470382/setup-window.png)。

- 两轮均有 105 条命令成功，windows-shortcut、lifecycle 和 upgrade 退出 1。420 个测试用例通过，独立快捷方式用例 90 秒时取消。真实流程对受管快捷方式执行了安装、校验、回滚和移除。
- Google 签名、2.40.0 下载与缓存核对、诊断、首次窗口响应、正常关闭、缓存重装、同版本回滚、卸载、保留个人资料、移除两个版本均有实际记录。首次启动使用辅助功能标志。窗口内可见顶栏计量和 Token 按钮，未确认面板和额度切换。未执行真实登录或额度刷新。
- 两次跨版运行都验证了 Google 签名的 2.39.0 和 2.40.0，更新助手返回 ready，切换前后客户端均有响应，退出码 0，原件复核一致。隔离环境的默认 .gemini/antigravity 目录由无变为有，未继续跨版回滚。没有接触开发电脑的原始资料。
- 9ffc1fd 在客户端进程隔离 home，7ad9f66 将 Unicode 快捷方式组件移至托管机一次编译。以上记录早于这两项修正。

### 快捷方式和历史回归

[第五轮 49132270765](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49132270765/attempts/1) 使用 133d3c32e79ad8247a1d75ddb93f3380a52aa62f。[命令与窗口](runs/49132270765-1.json) 记录 419 例通过、1 例失败、1 例取消。windows-history 遇到时间戳和长度均未变化的历史文件更正，windows-shortcut 超时，lifecycle 和 upgrade 的默认目录观察失败。真实窗口可见 Google 登录入口，未执行登录。5fc4064 调整历史缓存失效。

[第七轮分段记录](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49134597421/artifacts/16684627720) 对应 2cf312d7eb7759d0bf5ed67dbe423e63c138ae7c。106 条前置命令均退出 0。423 个适用用例通过，0 失败、取消、跳过和待办，原先排除项不计入。Unicode 快捷方式用例耗时 1780 毫秒，WPF 18 个检查及 Edge 三组场景各三档缩放均通过。分段记录没有客户端与跨版结论。

### 隔离和真实跨版本回滚

[第六轮 49133554099](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49133554099/attempts/1) 对应 11543b7e61b52218ac5926d38f8e8984c3d3a27e，106 条命令成功，windows-shortcut 和 lifecycle 退出 1。[完整命令和窗口记录](runs/49133554099-1.json) 含 422 个通过用例和 1 个取消用例。

[第七轮 49134597421](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49134597421/attempts/1) 对应 2cf312d7eb7759d0bf5ed67dbe423e63c138ae7c，107 条命令成功，lifecycle 退出 1。[完整命令和窗口记录](runs/49134597421-1.json) 包含 423 个通过用例。窗口观察程序退出 1，未得到安装点击的有效记录。登录前两次看到计量器和 Token 按钮，均未打开面板。未观察到额度卡。

- 两轮均在全新的 Windows Server 2022 托管机验证 Google 签名和两个来源摘要。node windows/upgrade-journey.js 退出 0，2.39.0 首次安装、冷升级至 2.40.0、回滚至 2.39.0 均有响应窗口且正常退出。卸载后不留受管版本，保留合成资料。四个节点均复核两个来源原样保留。
- 两次真实 2.40.0 启动、卸载前后及外层 runner 的常用客户端目录检查均符合预期。第七轮诊断 16 项正常、3 项警告。空环境不能证明已有官方安装、账号和历史会话完全不受影响。未登录、未发起模型请求、未验证真实额度刷新。

### 真实安装器和弹层

[第八轮 49135504459](https://github.com/qiqi0606/antigravity-hakimi/actions/runs/49135504459/attempts/1) 对应 a9728ca8140b0863babdc5c2636d74ca03a11772。[命令与窗口记录](runs/49135504459-1.json) 中，适用回归 424 例通过，107 条命令成功，仅 lifecycle 退出 1。跨版回滚再次成功。未登录的 2.40.0 真实窗口打开并关闭上下文面板，Token 面板两次打开、热力图可见并可关闭。未看到额度卡或额度圆点。安装器正常启动、未安装状态与默认选项正确。在展开来源列表后匹配到多个同名项，观察程序拒绝选择，未点击安装。此轮未验证真实安装点击。

### Edge 离线界面观察

[会话计量器和额度卡](previews/49130564574/fixture-session-1.png) · [默认界面](previews/49130564574/fixture-1.png) · [紧凑菜单](previews/49130564574/fixture-menu-1.png)

以上为 49130564574 的原始 100% 比例截图，使用合成页面和虚拟用量。dashboard 和 menu 两个场景均实测小时、周、已用和剩余、折叠、三种语言、主题、快捷键冲突、日周月年和累计视图、占比校准与重置。session 场景提供冷启动、低缓存、网络故障与恢复等合成读数。另两种比例的原件和逐条布尔值保留在同次运行的证据制品。截图不证明登录服务、真实余额或生产端刷新。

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
| 51072b1 | windows-ci | 第七轮 windows-ci 9 例通过，另见真实流程的分段与完整记录 |
| 8fe1e46、06a97b7 | power-save-and-compact-settings | 模拟 Electron 句柄丢失、查询失败、释放失败及界面读数。无设备休眠证据 |
| 43a57c5 | network-settings | 第七轮 network-settings 13 例通过，含受管代理、环境还原及会话拒绝。真实代理线路未测 |

cross-version.json 和 upgrade-profile.json 已在第六和第七轮记录三个未登录窗口、两个版本和隔离目录的变化。详见[跨版本验收](../../windows/README.md#跨版本验收)。

install-click.json 单独记录图形界面调用缓存安装到卸载的结果。第六和第七轮未取得安装器交互的有效记录。不得把提交、候选入口或文本审查视为成功的测试结果。

## 明确缺口
- 上游 450fe4c 的 README 第 34 行声明输入与输出速率。payload/dist/meter-core.js 第 505 至 524 行的计算没有独立输入耗时，先保留 METER-7 阻塞，待实机核对。
- 1b26fc1 仅增加离线模拟约定三行注释。未实现该场景，无开关或自动改写，更不作为验收结果。
- 不修改服务端权限、账号地区和免费层级。Windows 禁用 CLI 修改，保留官方 SSH 引导。原 macOS/Linux 源码保留。
- SSH-7 未实现。[官方 SSH 条件](https://antigravity.google/docs/ssh/) 仅列 Linux x64 和 arm64 远端，没有找到获准的已有 Mac 桌面附着接口。阶段性本地接入不代表已连接。
- 账号冷切换依赖 macOS Keychain，Windows 未取得可用官方接口，禁止搬运登录凭据。未复用官方 Electron 配置目录。
- 桌面图标仅覆盖窗口和快捷方式，未改写签名 EXE。分组窗口与 macOS 原生标签不同。路径默认打开仅允许部分文件类型。卸载保留版本目录及用户数据。可另行移除未修改的非活动版本。
- 受管客户端的 ASAR、原始程序签名和未登录窗口已有实测。中文、主题、统计、代理、远端聚合与登录后交互仍需进一步验证。
