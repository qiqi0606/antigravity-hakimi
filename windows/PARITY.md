# Windows 对照表

所有项目均未通过验收。提交只标识源码，命令是待执行的套件入口，覆盖范围须另行核实。

| ID | 行为 | 基线 | Windows 入口 | 状态 | 证据 |
|---|---|---|---|---|---|
|APP-1|离线来源|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-2|独立安装|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-3|桌面入口|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-4|启动|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-5|退出|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-6|恢复|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-7|版本|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-8|健康诊断|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-9|卸载|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-10|用户数据隔离|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|APP-11|DPI 与焦点|build-hakimi.sh|windows/deploy.js|in_progress|源码 77d7f70，未运行验收|
|TAB-1|默认关闭|payload/dist/hakimi-window-tabs.js|payload/dist/windows-tabs.js|in_progress|源码 b678303，未运行验收|
|TAB-2|仅 SSH 合并|payload/dist/hakimi-window-tabs.js|payload/dist/windows-tabs.js|in_progress|源码 b678303，未运行验收|
|TAB-3|全部合并|payload/dist/hakimi-window-tabs.js|payload/dist/windows-tabs.js|in_progress|源码 b678303，未运行验收|
|TAB-4|常驻标签栏|payload/dist/hakimi-window-tabs.js|payload/dist/windows-tabs.js|in_progress|源码 b678303，未运行验收|
|TAB-5|全屏切换|payload/dist/hakimi-window-tabs.js|payload/dist/windows-tabs.js|in_progress|源码 b678303，未运行验收|
|ICON-1|预览|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js|in_progress|源码 0a1bf12，未运行验收|
|ICON-2|换图标|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js|in_progress|源码 0a1bf12，未运行验收|
|ICON-3|还原图标|payload/dist/hakimi-icon-manager.js|payload/dist/windows-icon.js|in_progress|源码 0a1bf12，未运行验收|
|POWER-1|防休眠|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|in_progress|源码 450fe4c，未运行验收|
|POWER-2|显示器保持唤醒默认关闭|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|in_progress|源码 450fe4c，未运行验收|
|POWER-3|节能|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|in_progress|源码 450fe4c，未运行验收|
|METER-1|2.40 回环挂载|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|METER-2|上下文容量|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|METER-3|压缩|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|METER-4|缓存命中|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|METER-5|阈值告警|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|METER-6|失败分类|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|METER-7|输入速率|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|METER-8|输出速率|src/renderer/main.js|src/renderer/main.js|in_progress|源码 2498da3，未运行验收|
|DATA-1|Token 明细|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-2|累计|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-3|来源|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-4|模型|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-5|档位|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-6|订阅|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-7|配额池|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-8|归档|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|DATA-9|远程聚合|payload/dist/meter-collector.js|payload/dist/meter-collector.js|in_progress|源码 450fe4c，未运行验收|
|HEAT-1|日|src/renderer/heatmap.js|src/renderer/heatmap.js|in_progress|源码 450fe4c，未运行验收|
|HEAT-2|周|src/renderer/heatmap.js|src/renderer/heatmap.js|in_progress|源码 450fe4c，未运行验收|
|HEAT-3|月|src/renderer/heatmap.js|src/renderer/heatmap.js|in_progress|源码 450fe4c，未运行验收|
|HEAT-4|年|src/renderer/heatmap.js|src/renderer/heatmap.js|in_progress|源码 450fe4c，未运行验收|
|HEAT-5|累计热力图|src/renderer/heatmap.js|src/renderer/heatmap.js|in_progress|源码 450fe4c，未运行验收|
|CARD-1|左下额度挂载|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-2|5h|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-3|周|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-4|折叠圆环|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-5|已用与剩余|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-6|手动刷新|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-7|轮次结束刷新冷却 10 分钟|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-8|Effort 步进|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-9|上下模型快捷键|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-10|档位快捷键|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-11|直达预设|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CARD-12|清空快捷键默认空|src/renderer/model-quota.js|src/renderer/model-quota.js|in_progress|源码 2498da3，未运行验收|
|CYCLE-1|本机占比默认关闭|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-2|周期归档|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-3|校准|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-4|告警|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-5|复制|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-6|重置|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-7|账号隔离|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-8|同账号 SSH 去重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|CYCLE-9|未知账号拒绝|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js|in_progress|源码 450fe4c，未运行验收|
|MODEL-1|显隐持久化|src/renderer/model-visibility.js|src/renderer/model-visibility.js|in_progress|源码 450fe4c，未运行验收|
|MODEL-2|当前模型锁定|src/renderer/model-visibility.js|src/renderer/model-visibility.js|in_progress|源码 450fe4c，未运行验收|
|MODEL-3|全部恢复|src/renderer/model-visibility.js|src/renderer/model-visibility.js|in_progress|源码 450fe4c，未运行验收|
|MODEL-4|分组排序与分隔线|src/renderer/model-visibility.js|src/renderer/model-visibility.js|in_progress|源码 450fe4c，未运行验收|
|FORK-1|对话分支|src/renderer/conversation-actions.js|src/renderer/conversation-actions.js|in_progress|源码 450fe4c，未运行验收|
|FORK-2|消息分支|src/renderer/conversation-actions.js|src/renderer/conversation-actions.js|in_progress|源码 450fe4c，未运行验收|
|SIDE-1|未读标记|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|in_progress|源码 450fe4c，未运行验收|
|SIDE-2|已读清除|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|in_progress|源码 450fe4c，未运行验收|
|UI-1|默认中文|payload/dist/hakimi-asar-packer.js|src/renderer/i18n.js|in_progress|源码 0a1bf12，未运行验收|
|UI-2|英文切换|payload/dist/hakimi-asar-packer.js|src/renderer/i18n.js|in_progress|源码 0a1bf12，未运行验收|
|UI-3|单波浪线 Markdown|payload/dist/hakimi-asar-packer.js|src/renderer/i18n.js|in_progress|源码 0a1bf12，未运行验收|
|UI-4|主题|payload/dist/hakimi-asar-packer.js|src/renderer/i18n.js|in_progress|源码 0a1bf12，未运行验收|
|UI-5|顶层弹窗|payload/dist/hakimi-asar-packer.js|src/renderer/i18n.js|in_progress|源码 0a1bf12，未运行验收|
|RUN-1|代码块运行|payload/dist/meter-shell-runner.js|payload/dist/meter-shell-runner.js|in_progress|源码 f577a62，未运行验收|
|RUN-2|实时输出|payload/dist/meter-shell-runner.js|payload/dist/meter-shell-runner.js|in_progress|源码 f577a62，未运行验收|
|RUN-3|中止进程树|payload/dist/meter-shell-runner.js|payload/dist/meter-shell-runner.js|in_progress|源码 f577a62，未运行验收|
|RUN-4|独立终端|payload/dist/meter-shell-runner.js|payload/dist/meter-shell-runner.js|in_progress|源码 f577a62，未运行验收|
|RUN-5|项目目录|payload/dist/meter-shell-runner.js|payload/dist/meter-shell-runner.js|in_progress|源码 f577a62，未运行验收|
|RUN-6|超时与输出限制|payload/dist/meter-shell-runner.js|payload/dist/meter-shell-runner.js|in_progress|源码 f577a62，未运行验收|
|FILE-1|盘符与行列|payload/dist/meter-file-actions.js|payload/dist/meter-file-actions.js|in_progress|源码 bb3d005，未运行验收|
|FILE-2|UNC 信任边界|payload/dist/meter-file-actions.js|payload/dist/meter-file-actions.js|in_progress|源码 bb3d005，未运行验收|
|FILE-3|右键定位|payload/dist/meter-file-actions.js|payload/dist/meter-file-actions.js|in_progress|源码 bb3d005，未运行验收|
|FILE-4|默认打开|payload/dist/meter-file-actions.js|payload/dist/meter-file-actions.js|in_progress|源码 bb3d005，未运行验收|
|FILE-5|编辑器跳行|payload/dist/meter-file-actions.js|payload/dist/meter-file-actions.js|in_progress|源码 bb3d005，未运行验收|
|FILE-6|复制文件对象|payload/dist/meter-file-actions.js|payload/dist/meter-file-actions.js|in_progress|源码 bb3d005，未运行验收|
|FILE-7|终端目录|payload/dist/meter-file-actions.js|payload/dist/meter-file-actions.js|in_progress|源码 bb3d005，未运行验收|
|NET-1|代理默认关闭|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|in_progress|源码 450fe4c，未运行验收|
|NET-2|保存重启|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|in_progress|源码 450fe4c，未运行验收|
|NET-3|恢复环境|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|in_progress|源码 450fe4c，未运行验收|
|NET-4|SSH 会话隔离|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|in_progress|源码 450fe4c，未运行验收|
|SSH-1|远端来源|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|in_progress|源码 6e0d301，未运行验收|
|SSH-2|远端刷新|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|in_progress|源码 6e0d301，未运行验收|
|SSH-3|远端关闭|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|in_progress|源码 6e0d301，未运行验收|
|SSH-4|远端禁用本地操作|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|in_progress|源码 6e0d301，未运行验收|
|AUTH-1|官方登录|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|in_progress|源码 450fe4c，未运行验收|
|AUTH-2|历史会话|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|in_progress|源码 450fe4c，未运行验收|
|AUTH-3|账号管理|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|blocked|源码 450fe4c，未运行验收|
|AUTH-4|冷切换|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|blocked|源码 450fe4c，未运行验收|
|AUTH-5|失败恢复|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|blocked|源码 450fe4c，未运行验收|
|UPDATE-1|官方源|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-2|哈基米源|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-3|兼容性|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-4|进度|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-5|提示|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-6|校验|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-7|冷替换|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-8|故障恢复|payload/dist/hakimi-updater.js|payload/dist/windows-feed.js|in_progress|源码 2549908，未运行验收|
|UPDATE-9|回滚|payload/dist/hakimi-updater.js|windows/deploy.js|in_progress|源码 2549908，未运行验收|
|ACCESS-1|桌面地区限制|README.md|payload/dist/meter-main.js|blocked|源码 6e0d301，未运行验收|
|ACCESS-2|Free-tier 限制|README.md|payload/dist/meter-main.js|blocked|源码 6e0d301，未运行验收|
|ACCESS-3|CLI 配套|README.md|payload/dist/meter-main.js|blocked|源码 6e0d301，未运行验收|
|ACCESS-4|VS Code 配套|README.md|payload/dist/meter-main.js|blocked|源码 6e0d301，未运行验收|
|ACCESS-5|SSH 远端地区限制|README.md|payload/dist/meter-main.js|blocked|源码 6e0d301，未运行验收|
