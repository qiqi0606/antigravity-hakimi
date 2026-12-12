# Windows 对照表

276 项。提交标识实现位置，未运行的命令和未核对的行为不计通过。逐项依赖、受阻原因和待执行命令见 [清单](../feature_list.json)。同一套件的通过不能自动证明各项功能。

| ID | 行为 | 基线 | Windows 入口 | 核对要点 | 状态 | 证据 |
|---|---|---|---|---|---|---|
|APP-1|离线来源|build-hakimi.sh|windows/deploy.js|核对基线的入口、默认值、数据与异常|in_progress|源码 911ef01，未运行验收|
|APP-2|独立安装|build-hakimi.sh|windows/deploy.js|核对基线的入口、默认值、数据与异常|in_progress|源码 911ef01，未运行验收|
|APP-3|桌面入口|build-hakimi.sh|windows/desktop.ps1|受管快捷方式的目标、工作目录、图标和独立用户目录一致|in_progress|源码 5481e22，未运行验收|
|APP-4|启动|build-hakimi.sh|windows/lifecycle.js + payload/dist/windows-profile.js|主窗口可响应，资料与官方隔离|in_progress|源码 911ef01，未运行验收|
|APP-5|退出|build-hakimi.sh|windows/lifecycle.js + payload/dist/windows-profile.js|正常关闭后同版本进程归零|in_progress|源码 911ef01，未运行验收|
|APP-6|恢复|build-hakimi.sh|windows/lifecycle.js + payload/dist/windows-profile.js|重启后恢复上次窗口及设置，登录及历史另验|in_progress|源码 911ef01，未运行验收|
|APP-7|版本|payload/dist/modules-config.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|按语义版本区分官方领先、相同、受管领先及缺失，排除 IDE|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|APP-8|健康诊断|scripts/doctor.js|windows/doctor.js|区分缺失、损坏、缺模块与签名错误，跳过的检查不算通过|in_progress|源码 568fa1f / 9a118e2，未运行验收|
|APP-9|卸载|build-hakimi.sh|windows/deploy.js + windows/desktop.ps1|解除激活后桌面入口移除，资料、官方安装和其他快捷方式不变|in_progress|源码 5481e22，未运行验收|
|APP-10|用户数据隔离|build-hakimi.sh|payload/dist/windows-profile.js|核对基线的入口、默认值、数据与异常|in_progress|源码 911ef01，未运行验收|
|APP-11|DPI 与焦点|build-hakimi.sh|src/renderer/topbar-layout.js + payload/dist/windows-tabs.js|在多种缩放比例下检查按钮、交互、位置和焦点，不以模拟截图代替真实窗口|in_progress|源码 911ef01，未运行验收|
|TAB-1|默认关闭|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-2|仅 SSH 合并|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-3|全部合并|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-4|运行时切换标签栏常驻|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-5|全屏切换|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|ICON-1|预览|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 0a1bf12，未运行验收|
|ICON-2|换图标|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 5481e22，未运行验收|
|ICON-3|还原图标|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 5481e22，未运行验收|
|POWER-1|防休眠|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|POWER-2|显示器保持唤醒默认关闭|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|POWER-3|节能|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|METER-1|2.40 回环挂载|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|源码 2498da3，未运行验收|
|METER-2|上下文容量|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-3|压缩|src/renderer/main.js|src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-4|缓存命中|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-5|阈值告警|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-6|失败分类|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-7|输入速率|payload/dist/meter-core.js|src/renderer/speed-panel.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-8|输出速率|payload/dist/meter-core.js|src/renderer/speed-panel.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|DATA-1|Token 明细|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-2|累计|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-3|来源|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-4|模型|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-5|档位|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-6|订阅|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-7|配额池|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-8|归档|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-9|远程聚合|payload/dist/meter-ssh.js|payload/dist/meter-collector.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|HEAT-1|日|src/renderer/heatmap.js|src/renderer/heatmap.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|HEAT-2|周|src/renderer/heatmap.js|src/renderer/heatmap.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|HEAT-3|月|src/renderer/heatmap.js|src/renderer/heatmap.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|HEAT-4|年|src/renderer/heatmap.js|src/renderer/heatmap.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|HEAT-5|累计热力图|src/renderer/heatmap.js|src/renderer/heatmap.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CARD-1|左下额度挂载|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-2|5h|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-3|周|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-4|折叠圆环|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-5|已用与剩余|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-6|手动刷新|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-7|轮次结束刷新冷却 10 分钟|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-8|Effort 步进|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-9|上下模型快捷键|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-10|档位快捷键|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-11|直达预设|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-12|清空快捷键默认空|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CYCLE-1|本机占比默认关闭|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-2|周期归档|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-3|校准|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-4|告警|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-5|复制|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-6|重置|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-7|账号隔离|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-8|同账号 SSH 去重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-9|未知账号拒绝|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|MODEL-1|显隐持久化|src/renderer/model-visibility.js|src/renderer/model-visibility.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|MODEL-2|当前模型锁定|src/renderer/model-visibility.js|src/renderer/model-visibility.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|MODEL-3|全部恢复|src/renderer/model-visibility.js|src/renderer/model-visibility.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|MODEL-4|分组排序与分隔线|src/renderer/model-visibility.js|src/renderer/model-visibility.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|FORK-1|对话分支|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|顶栏与侧栏对话分支保留原对话|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-2|消息分支|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|定位到指定已完成回复，派生内容不包含后续轮次|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|SIDE-1|未读标记|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-2|已读清除|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|UI-1|默认中文|src/renderer/i18n.js|src/renderer/i18n.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6038671，未运行验收|
|UI-2|英文切换|src/renderer/settings-panel.js|src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6038671，未运行验收|
|UI-3|单波浪线 Markdown|payload/dist/modular-installer.js|payload/dist/modular-installer.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6038671，未运行验收|
|UI-4|主题|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6038671，未运行验收|
|UI-5|顶层弹窗|src/renderer/topbar-layout.js|src/renderer/topbar-layout.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6038671，未运行验收|
|RUN-1|代码块运行|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-2|实时输出|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-3|中止进程树|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-4|独立终端|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-5|项目目录|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-6|超时与输出限制|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|FILE-1|盘符与行列|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-2|UNC 信任边界|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-3|右键定位|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-4|默认打开|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-5|编辑器跳行|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-6|复制文件对象|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-7|终端目录|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|NET-1|代理默认关闭|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|NET-2|保存重启|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|NET-3|恢复环境|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|NET-4|SSH 会话隔离|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SSH-1|远端来源|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-2|远端刷新|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-3|远端关闭|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-4|远端禁用本地操作|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|AUTH-1|官方登录|官方宿主 + build-hakimi.sh|payload/dist/windows-profile.js + 官方登录界面|仅由用户在官方登录界面操作，程序不收集登录材料|in_progress|源码 450fe4c，未运行验收|
|AUTH-2|历史会话|官方宿主 + build-hakimi.sh|payload/dist/windows-profile.js + 官方登录界面|获授权后比较历史列表、只读打开和重启持久性，禁止复制账号数据库|in_progress|源码 450fe4c，未运行验收|
|AUTH-3|账号管理|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-4|冷切换|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-5|失败恢复|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|UPDATE-1|官方源|payload/dist/hakimi-updater.js|payload/dist/windows-update.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-2|哈基米源|payload/dist/hakimi-updater.js|payload/dist/windows-update.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-3|兼容性|payload/dist/hakimi-updater.js|payload/dist/hakimi-updater.js + payload/dist/windows-update.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-4|进度|payload/dist/hakimi-updater.js|payload/dist/hakimi-updater.js + payload/dist/windows-update.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-5|提示|payload/dist/hakimi-updater.js|payload/dist/hakimi-updater.js + payload/dist/windows-update.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-6|校验|payload/dist/hakimi-updater.js|payload/dist/windows-integrity.js + payload/dist/windows-feed.js|拒绝摘要、签名、运行时或工具变更，当前激活版本保持不变|in_progress|源码 9a118e2，未运行验收|
|UPDATE-7|冷替换|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js|仅在正常退出后激活新版本|in_progress|源码 ec86a26，未运行验收|
|UPDATE-8|故障恢复|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js|启动失败恢复上一版本，仍占用资料目录时不再启动|in_progress|源码 ec86a26，未运行验收|
|UPDATE-9|回滚|payload/dist/hakimi-updater.js|windows/deploy.js + windows/switch.js|同版本复制仅验证指针切换，跨版本需独立证据|in_progress|源码 ec86a26，未运行验收|
|ACCESS-1|桌面地区限制|README.md / scripts / unlock|Windows 禁止应用服务限制修改|核对基线的入口、默认值、数据与异常|blocked|源码 6e0d301，未运行验收|
|ACCESS-2|Free-tier 限制|README.md / scripts / unlock|Windows 禁止应用服务限制修改|核对基线的入口、默认值、数据与异常|blocked|源码 6e0d301，未运行验收|
|ACCESS-3|CLI 服务限制修改|README.md / scripts / unlock|Windows 禁止应用服务限制修改|核对基线的入口、默认值、数据与异常|blocked|源码 6e0d301，未运行验收|
|ACCESS-4|VS Code 服务限制修改|README.md / scripts / unlock|Windows 禁止应用服务限制修改|核对基线的入口、默认值、数据与异常|blocked|源码 6e0d301，未运行验收|
|ACCESS-5|SSH 远端地区限制|README.md / scripts / unlock|Windows 禁止应用服务限制修改|核对基线的入口、默认值、数据与异常|blocked|源码 6e0d301，未运行验收|
|ERR-1|上下文溢出|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|ERR-2|额度耗尽|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|ERR-3|频率限制|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|ERR-4|主动取消|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|ERR-5|身份验证|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|ERR-6|服务不可用|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|ERR-7|网络故障|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|ERR-8|未知错误|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|PREF-1|归档按钮默认显示与持久化|src/renderer/conversation-actions.js|src/renderer/conversation-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|PREF-2|置顶按钮默认显示与持久化|src/renderer/conversation-actions.js|src/renderer/conversation-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-1|浅色主题|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-2|深色主题|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-3|跟随宿主|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-4|面板背景|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-5|已用圆环颜色|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-6|圆环轨道色|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-7|上下文文字色|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-8|速度文字色|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-9|缓存文字色|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-10|Token 总量色|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-11|Token 强调色|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-12|单独还原|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-13|全部还原|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-14|复制 HEX|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-15|复制 RGB|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-16|复制 HSL|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-17|热力图等级 0–4|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-18|热力图低高端点|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-19|热力图预设|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|THEME-20|重置等级|src/renderer/colors.js|src/renderer/colors.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-3|仅主会话蓝点|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-4|仅旁路紫环|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-5|同时完成同心环|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-6|主运行中旁路完成|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-7|旁路运行中旋转环|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-8|悬浮直达|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-9|折叠 AuxPane 提示|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-10|窗口聚焦且对应标签可见才清除|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|SIDE-11|长任务保持与空闲释放|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|MODEL-5|隐藏模型跳过快捷轮换|src/renderer/model-visibility.js|src/renderer/model-visibility.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|MODEL-6|隐藏模型保留直达预设|src/renderer/model-visibility.js|src/renderer/model-visibility.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|MODEL-7|自动折叠空组与重复分隔线|src/renderer/model-visibility.js|src/renderer/model-visibility.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CARD-13|默认展开 5h|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-14|默认显示已用|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-15|默认不最小化|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-16|单环回退|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-17|手动最小化记忆|src/renderer/model-quota.js|src/renderer/model-quota.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-18|关闭快捷键弹层 Escape|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-19|effortUp|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-20|effortDown|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-21|effortCycle|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-22|modelNext|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-23|modelPrev|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-24|快捷键冲突|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CARD-25|移除直达预设|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|CYCLE-10|排除 5h|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-11|自然到期|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-12|resetTime 跳变超过 10 分钟|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-13|回满反弹至少 10%|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-14|默认告警 50%|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-15|手填校准|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-16|单人校准|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-17|重置权重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-18|保存权重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-19|本机与 SSH 跨账号排除|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|CYCLE-20|本机与 SSH 同源一对一去重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-10|桌面输入输出缓存|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-11|CLI 输入输出缓存|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-12|SSH 输入输出缓存|payload/dist/meter-ssh.js|payload/dist/meter-collector.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-13|来源全部|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-14|输出速度中位数|payload/dist/meter-core.js|src/renderer/speed-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-15|Ultra 5x 与 20x 区分|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-16|Prompt 配额池|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-17|Flow 配额池|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|DATA-18|归档元数据 60 秒缓存|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 450fe4c，未运行验收|
|METER-9|HTTP localhost 主框架|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|源码 2498da3，未运行验收|
|METER-10|HTTPS 回环主框架|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|源码 2498da3，未运行验收|
|METER-11|非回环拒绝|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|源码 2498da3，未运行验收|
|METER-12|窗口控制区 DPI 留白|src/renderer/topbar-layout.js|src/renderer/topbar-layout.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-13|冷启动缓存提示|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-14|多轮缓存失效告警|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-15|四维缓存速览|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|METER-16|压缩异常处理|src/renderer/main.js|src/renderer/main.js|核对基线的入口、默认值、数据与异常|in_progress|源码 2498da3，未运行验收|
|FILE-8|中文空格 file URI|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-9|工作区相对路径|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-10|用户主目录|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-11|删除后定位父目录|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-12|复制路径|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-13|危险默认打开拦截|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-14|排除网页、图片和编辑器|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|FILE-15|远端禁用本地动作|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|核对基线的入口、默认值、数据与异常|in_progress|源码 bb3d005，未运行验收|
|RUN-7|工作区缓存 15 秒|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-8|每窗并发上限 8|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-9|命令上限 64 KiB|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-10|输出上限 256 KiB|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-11|超时 10 分钟|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-12|关闭窗口清理|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-13|跨窗口停止拒绝|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-14|外部终端重启分流|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-15|ANSI 清理|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|RUN-16|远端禁用运行|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|核对基线的入口、默认值、数据与异常|in_progress|源码 f577a62，未运行验收|
|UPDATE-10|初始 12 秒与每小时检查|payload/dist/hakimi-updater.js|payload/dist/hakimi-updater.js + payload/dist/windows-update.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-11|仅官方更新提示偏好|payload/dist/hakimi-updater.js|payload/dist/hakimi-updater.js + payload/dist/windows-update.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-12|复制不兼容诊断|payload/dist/hakimi-updater.js|payload/dist/hakimi-updater.js + payload/dist/windows-update.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-13|手动检查|payload/dist/hakimi-updater.js|payload/dist/hakimi-updater.js + payload/dist/windows-update.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-14|强制同步|payload/dist/hakimi-updater.js|未实现或缺少接口确认|核对基线的入口、默认值、数据与异常|pending|源码 ffcb90c，未运行验收|
|UPDATE-15|单槽缓存|payload/dist/hakimi-updater.js|payload/dist/windows-update.js|核对基线的入口、默认值、数据与异常|in_progress|源码 ffcb90c，未运行验收|
|UPDATE-16|校验失败保留旧版|payload/dist/hakimi-updater.js|payload/dist/windows-integrity.js + payload/dist/windows-feed.js|拒绝摘要、签名、运行时或工具变更，当前激活版本保持不变|in_progress|源码 9a118e2，未运行验收|
|UPDATE-17|占用时不强杀|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js|等待上限 90 秒，超时保留应用|in_progress|源码 ec86a26，未运行验收|
|UPDATE-18|启动后过早退出恢复|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js|启动早退后回滚，记录原因|in_progress|源码 ec86a26，未运行验收|
|TAB-6|Ctrl+Tab|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-7|Ctrl+Shift+Tab|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-8|拖出拆分|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-9|单标签关闭|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-10|关闭 SSH 断连|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|TAB-11|标签栏默认常驻|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 b678303，未运行验收|
|ICON-4|拖入图片|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 0a1bf12，未运行验收|
|ICON-5|文件选择|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 0a1bf12，未运行验收|
|ICON-6|圆角留白|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 0a1bf12，未运行验收|
|ICON-7|原图模式|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 0a1bf12，未运行验收|
|ICON-8|取消选择|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js + src/renderer/settings-panel.js|核对基线的入口、默认值、数据与异常|in_progress|源码 0a1bf12，未运行验收|
|ICON-9|WebP 与 HEIC|payload/dist/hakimi-icon-manager.js|未实现或缺少接口确认|核对基线的入口、默认值、数据与异常|pending|源码 0a1bf12，未运行验收|
|ICON-10|ICNS 来源|payload/dist/hakimi-icon-manager.js|未实现或缺少接口确认|核对基线的入口、默认值、数据与异常|pending|源码 0a1bf12，未运行验收|
|AUTH-6|保存当前账号|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-7|新增账号|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-8|取消新增|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-9|刷新|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-10|改名|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-11|删除|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-12|远端账号切换|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|AUTH-13|跨账号错配保护|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对基线的入口、默认值、数据与异常|blocked|源码 450fe4c，未运行验收|
|SSH-5|Linux x64 连接|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-6|Linux arm64 连接|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-7|Darwin 已有会话附着|payload/dist/meter-ssh.js|未实现或缺少接口确认|核对基线的入口、默认值、数据与异常|pending|源码 6e0d301，未运行验收|
|SSH-8|独立 SOCKS 会话|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-9|远端中文|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-10|远端计量器|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|SSH-11|断开后清理|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对基线的入口、默认值、数据与异常|in_progress|源码 6e0d301，未运行验收|
|FORK-3|当前文件夹|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|当前文件夹分支复用原目录|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-4|当前工作区|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|仅在宿主支持的工作区布局中检查该项|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-5|新工作区|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|新工作区派生独立，未配置时核对宿主禁用行为|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-6|新 Git Worktree|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|Git 项目专用分支创建和工作树隔离|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-7|共享工作区|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|同一工作区分支不会覆盖原会话|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|APP-12|比较官方与受管版本|payload/dist/modules-config.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|按语义版本区分官方领先、相同、受管领先及缺失，排除 IDE|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|APP-13|保留未知文件与移除旧版本|build-hakimi.sh|windows/deploy.js + windows/desktop.ps1|只移除非活动且未修改的受管版本，遇到新增文件或占用时保留|in_progress|源码 5481e22，未运行验收|
|APP-14|拒绝覆盖同名桌面入口|build-hakimi.sh|windows/desktop.ps1|保留同名第三方快捷方式，激活失败后安装记录不变|in_progress|源码 5481e22，未运行验收|
|APP-15|只读诊断隐藏个人目录|scripts/doctor.js|windows/doctor.js|导出结果不含用户目录、窗口标题或账号|in_progress|源码 568fa1f / 9a118e2，未运行验收|
|APP-16|中文、空格与长目录|build-hakimi.sh|windows/deploy.js + payload/dist/meter-file-actions.js|带空格、中文和超过 260 字符的受管路径需分别实测|in_progress|源码 911ef01 / bb3d005，未运行验收|
|UPDATE-19|先验证再请求退出|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js|新旧两版校验完成后才发送退出请求|in_progress|源码 ec86a26，未运行验收|
|UPDATE-20|启动无响应保护|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js|45 秒内主窗口连续响应 5 秒，仍有进程时不强制退出|in_progress|源码 ec86a26，未运行验收|
|UPDATE-21|跨进程写入互斥|payload/dist/hakimi-upgrade-helper.js|payload/dist/windows-state.js + windows/deploy.js|同一安装下仅允许一个写入者，未知文件保留|in_progress|源码 5481e22，未运行验收|
|UPDATE-22|恢复中断的快捷方式切换|payload/dist/hakimi-upgrade-helper.js|payload/dist/windows-state.js + windows/deploy.js|恢复按已提交的安装记录重建快捷方式，冲突时停止|in_progress|源码 5481e22，未运行验收|
|UPDATE-23|跨重启展示恢复结果|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js|仅对相关版本显示有限原因码和恢复建议|in_progress|源码 ec86a26，未运行验收|
|UPDATE-24|本地运行时及更新助手摘要|payload/dist/hakimi-builder.js|payload/dist/windows-integrity.js + payload/dist/windows-feed.js|拒绝摘要、签名、运行时或工具变更，当前激活版本保持不变|in_progress|源码 9a118e2，未运行验收|
|COMPANION-1|检测 agy CLI 安装|payload/dist/meter-main.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|仅检测默认位置，不执行找到的程序|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|COMPANION-2|检测 VS Code 正式版及 Insiders 扩展|scripts/vscode-unlock.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|按实际扩展 ID 和版本区分编辑器，缺失、无效均不冒充可用|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|COMPANION-3|打开官方安装说明|src/renderer/settings-panel.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|只能打开白名单中的两条官方文档链接|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|COMPANION-4|远端窗口不暴露本机工具入口|payload/dist/meter-main.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|SSH 页不扫描本机工具、不打开本机链接|in_progress|源码 bd4dab4 / 6038671，未运行验收|
