# Windows 对照表

285 项。提交标识实现位置，未运行的命令和未核对的行为不计通过。逐项依赖、受阻原因和待执行命令见 [清单](../feature_list.json)。同一套件的通过不能自动证明各项功能。

| ID | 行为 | 基线 | Windows 入口 | 核对要点 | 状态 | 证据 |
|---|---|---|---|---|---|---|
|APP-1|离线来源|build-hakimi.sh|windows/deploy.js + windows/cache.js + windows/official.js + payload/dist/windows-integrity.js|独立目录、默认官方只读安装或已验签缓存均可作源，拒绝重叠路径与缺损包|in_progress|d794450 源码或用例，未执行验收 / 10a0272 源码和用例，待远端验证|
|APP-2|独立安装|build-hakimi.sh|windows/lifecycle.js + windows/deploy.js + windows/desktop.ps1 + payload/dist/windows-integrity.js + payload/dist/asar-engine.js|安装 x64 独立副本后原 EXE、ASAR 与用户目录无变更，重复安装保留上版|in_progress|84d93d8 源码或用例，未执行验收 / 10a0272 源码和用例，待远端验证 / cd81818 源码和用例，待远端验证|
|APP-3|桌面入口|build-hakimi.sh|windows/lifecycle.js + windows/deploy.js + windows/desktop.ps1|受管快捷方式的目标、工作目录、图标和独立用户目录一致|in_progress|84d93d8 源码或用例，未执行验收|
|APP-4|启动|build-hakimi.sh|windows/lifecycle.js + windows/deploy.js + windows/desktop.ps1 + windows/evidence.js|主窗口可响应，资料与官方隔离|in_progress|84d93d8 源码或用例，未执行验收 / c598366、ef5ca51 真实控件与重启门槛，未执行|
|APP-5|退出|build-hakimi.sh|windows/lifecycle.js + windows/deploy.js + windows/desktop.ps1|正常关闭后同版本进程归零|in_progress|84d93d8 源码或用例，未执行验收|
|APP-6|恢复|build-hakimi.sh|windows/lifecycle.js + windows/deploy.js + windows/desktop.ps1 + payload/dist/windows-integrity.js + windows/evidence.js + payload/dist/windows-state.js + windows/switch.js|重启后恢复上次窗口及设置，登录及历史另验|in_progress|84d93d8 源码或用例，未执行验收 / 10a0272 源码和用例，待远端验证 / c598366、ef5ca51 真实控件与重启门槛，未执行 / b700d11 源码和用例，待远端验证|
|APP-7|版本|payload/dist/modules-config.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|按语义版本区分官方领先、相同、受管领先及缺失，排除 IDE|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|APP-8|健康诊断|scripts/doctor.js|windows/doctor.js + payload/dist/windows-integrity.js|区分缺失、损坏、缺模块与签名错误，跳过的检查不算通过|in_progress|源码 568fa1f / 9a118e2，未运行验收 / 10a0272 源码和用例，待远端验证|
|APP-9|卸载|build-hakimi.sh|windows/lifecycle.js + windows/deploy.js + windows/desktop.ps1 + payload/dist/windows-integrity.js|解除激活后桌面入口移除，资料、官方安装和其他快捷方式不变|in_progress|84d93d8 源码或用例，未执行验收 / 10a0272 源码和用例，待远端验证 / c72192a 源码和用例，待远端验证|
|APP-10|用户数据隔离|build-hakimi.sh|payload/dist/windows-profile.js + windows/lifecycle.js + windows/evidence.js|受管窗口、计量器及后台服务使用隔离目录，原版账号与数据不变|in_progress|源码 911ef01，未运行验收 / c598366、ef5ca51 真实控件与重启门槛，未执行|
|APP-11|DPI 与焦点|build-hakimi.sh|windows/render-smoke.js + windows/inspect-window.ps1|在多种缩放比例下检查按钮、交互、位置和焦点，不以模拟截图代替真实窗口|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|TAB-1|默认关闭|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|缺省 off，原宿主窗口各自独立|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-2|仅 SSH 合并|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|仅合并已注册的 SSH 窗口，本机窗口互不隐藏|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-3|全部合并|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|全部模式合并本机与 SSH，加入新窗口后只显示当前成员|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-4|运行时切换标签栏常驻|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|切换常驻设置后立即反映到所有成员，退出分组恢复隐藏窗口|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-5|全屏切换|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|全屏前后切换成员保持全屏，退出后位置和缩放与原窗口一致|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|ICON-1|预览|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|预览与应用使用同一裁剪、遮罩和源图，过期预览不覆盖最新选择|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-2|换图标|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|提交图标同时更新窗口和受管快捷方式，升级后沿用|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-3|还原图标|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|有自定义图标才显示恢复按钮，还原窗口与快捷方式且不改官方 EXE|in_progress|41bf1b6 源码或用例，未执行验收|
|POWER-1|防休眠|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|宿主请求保持唤醒时跟随任务状态启停，结束释放，重复请求不叠加|in_progress|源码 450fe4c，未运行验收|
|POWER-2|显示器保持唤醒默认关闭|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|默认允许熄屏，开启后使用 prevent-display-sleep，重启保持|in_progress|源码 450fe4c，未运行验收|
|POWER-3|节能|payload/dist/hakimi-power-save.js|payload/dist/hakimi-power-save.js|关闭强制亮屏时仍按宿主请求阻止应用休眠，任务结束恢复系统节能|in_progress|源码 450fe4c，未运行验收|
|METER-1|2.40 回环挂载|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js + windows/lifecycle.js + windows/evidence.js + payload/dist/windows-sender.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|7579700 / 84d93d8 源码或用例，未执行验收 / c598366、ef5ca51 真实控件与重启门槛，未执行 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|METER-2|上下文容量|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|有实际用量时按未缓存输入、缓存及输出之和除以上限，无上限或仅有估算时不显示虚假百分比|in_progress|276dd0e 源码或用例，未执行验收|
|METER-3|压缩|src/renderer/main.js|src/renderer/main.js|当前会话点顶栏图标发起宿主 compact 操作，忙时不重复提交|in_progress|源码 2498da3，未运行验收|
|METER-4|缓存命中|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|缓存读取除以输入与缓存之和，保留一位，零分母不显示命中率|in_progress|276dd0e 源码或用例，未执行验收|
|METER-5|阈值告警|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|未缓存至少 15000 且命中低于 50% 警告，至少 20000 且低于 25% 标红，命中至少 75% 为高|in_progress|276dd0e 源码或用例，未执行验收|
|METER-6|失败分类|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|八类错误按核心优先级给出短标签与详情，失败时保留可复用的上次上下文|in_progress|276dd0e 源码或用例，未执行验收|
|METER-7|输入速率|README.md L34 + payload/dist/meter-core.js L505–524|src/renderer/speed-panel.js + src/renderer/main.js|README 声明输入速率，现有核心只有输入数与首字延迟。需核实真实宿主是否另有输入计时|blocked|基线声明与核心公式差异待实机核实|
|METER-8|输出速率|payload/dist/meter-core.js|src/renderer/speed-panel.js + src/renderer/main.js|输出量除以首字延迟与流式时长之和，流式超过 0.05 秒才单算流式速度|in_progress|276dd0e 源码或用例，未执行验收|
|DATA-1|Token 明细|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|纯 Token 输入、输出、缓存三项与总量一致，无价格统计|in_progress|276dd0e 源码或用例，未执行验收|
|DATA-2|累计|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|按已过日与活跃日分别计算日均值，空区间不除零|in_progress|276dd0e 源码或用例，未执行验收|
|DATA-3|来源|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|全部、桌面、CLI、SSH 可切换，远端缺失与加载状态明确|in_progress|源码 450fe4c，未运行验收|
|DATA-4|模型|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|按稳定模型标识分组，不能混用不同模型同名数据|in_progress|源码 450fe4c，未运行验收|
|DATA-5|档位|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|思考档位参与精确分组，显示原模型名称与档位|in_progress|源码 450fe4c，未运行验收|
|DATA-6|订阅|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|现有套餐优先采用实时身份，缺失或退出时不复活旧账号|in_progress|源码 450fe4c，未运行验收|
|DATA-7|配额池|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|共享配额池与专属池分组隔离，核对每个周期重置时间|in_progress|源码 450fe4c，未运行验收|
|DATA-8|归档|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|归档历史保留来源和时间，按会话去重，不重复计入活跃周期|in_progress|源码 450fe4c，未运行验收|
|DATA-9|远程聚合|payload/dist/meter-ssh.js|payload/dist/meter-collector.js + src/renderer/main.js + payload/dist/windows-sender.js|本机与远端按安装标识去重，离线与重连后合计稳定|in_progress|源码 450fe4c，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|HEAT-1|日|src/renderer/heatmap.js|src/renderer/heatmap.js|缺省日视图，0 与 300 万、1500 万、600 万边界分别核对，悬浮展示分项|in_progress|7579700 / 276dd0e 源码或用例，未执行验收|
|HEAT-2|周|src/renderer/heatmap.js|src/renderer/heatmap.js|按周聚合，核对跨月及跨年分桶与零值|in_progress|7579700 / 276dd0e 源码或用例，未执行验收|
|HEAT-3|月|src/renderer/heatmap.js|src/renderer/heatmap.js|按月切换并核对有无数据日、未来日期及返回当前月|in_progress|7579700 / 276dd0e 源码或用例，未执行验收|
|HEAT-4|年|src/renderer/heatmap.js|src/renderer/heatmap.js|按年切换，检查当前年不能前进、跨年及闰日|in_progress|7579700 / 276dd0e 源码或用例，未执行验收|
|HEAT-5|累计热力图|src/renderer/heatmap.js|src/renderer/heatmap.js|累计视图与历史汇总相符，切换视图时懒渲染且悬浮层无残留|in_progress|7579700 / 276dd0e 源码或用例，未执行验收|
|CARD-1|左下额度挂载|src/renderer/model-quota.js|src/renderer/model-quota.js + windows/lifecycle.js + windows/evidence.js|停靠在侧栏设置按钮上方，侧栏结构变化和重启后不重复挂载|in_progress|7579700 / 84d93d8 源码或用例，未执行验收 / c598366、ef5ca51 真实控件与重启门槛，未执行|
|CARD-2|5h|src/renderer/model-quota.js|src/renderer/model-quota.js|按当前模型展示 5 小时用量、重置时间和低剩余量提示，无对应数据不合成|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|CARD-3|周|src/renderer/model-quota.js|src/renderer/model-quota.js|周配额与 5 小时分别显示，不把独立模型额度并入共享组|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|CARD-4|折叠圆环|src/renderer/model-quota.js|src/renderer/model-quota.js|折叠侧栏或手动收起后显示对应圆环，展开恢复当前内容|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|CARD-5|已用与剩余|src/renderer/model-quota.js|src/renderer/model-quota.js + windows/lifecycle.js + windows/evidence.js|已用与剩余互补，切换时同时更新两周期数值，跨端口重启保持|in_progress|7579700 / 84d93d8 源码或用例，未执行验收 / c598366、ef5ca51 真实控件与重启门槛，未执行|
|CARD-6|手动刷新|src/renderer/model-quota.js|src/renderer/model-quota.js|手动刷新保持原数据直到返回，失败可重试，不能误触模型切换|in_progress|源码 2498da3，未运行验收|
|CARD-7|轮次结束刷新冷却 10 分钟|src/renderer/model-quota.js|src/renderer/model-quota.js|只在完成新一轮后触发，10 分钟内不重复强刷，历史回填不触发|in_progress|源码 2498da3，未运行验收|
|CARD-8|Effort 步进|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|标题行直达当前模型可用的 Effort，禁用不支持的档位|in_progress|源码 2498da3，未运行验收|
|CARD-9|上下模型快捷键|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|仅在目标窗口按绑定键切模型，跳过已隐藏项|in_progress|源码 2498da3，未运行验收|
|CARD-10|档位快捷键|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|增减和循环档位按可选项顺序，重启后保留组合键|in_progress|源码 2498da3，未运行验收|
|CARD-11|直达预设|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|预设直达指定模型及档位，可命中已隐藏的模型|in_progress|源码 2498da3，未运行验收|
|CARD-12|清空快捷键默认空|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|初始无键位，清空后重启仍为空，不再响应已删组合|in_progress|源码 2498da3，未运行验收|
|CYCLE-1|本机占比默认关闭|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js|缺省关闭，配置立即生效，仅本机窗口显示占比行和进度条|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|CYCLE-2|周期归档|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|账号与配额池分别保存，周期结束归档后清零，不把回填计为新任务|in_progress|源码 450fe4c，未运行验收|
|CYCLE-3|校准|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|校准只作用于当前账号和主周期，值无效时不覆盖历史|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-4|告警|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|达到设定比例在卡片体现警报，切换账号不复用告警|in_progress|源码 450fe4c，未运行验收|
|CYCLE-5|复制|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|复制极简百分比，失败时反馈且不改变估算|in_progress|源码 450fe4c，未运行验收|
|CYCLE-6|重置|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|重置后重新建立当前周期基线，其他账号与历史保持|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-7|账号隔离|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|同一配额池的不同用户互不串用累计及权重|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-8|同账号 SSH 去重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js|同一账号、同一调用的 SSH 与本机记录只能贡献一次|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|CYCLE-9|未知账号拒绝|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|没有有效账号时不写入其他身份的周期|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|MODEL-1|显隐持久化|src/renderer/model-visibility.js|src/renderer/model-visibility.js|宿主模型菜单齿轮进入显隐编辑，名单跨窗口与重启同步|in_progress|源码 450fe4c，未运行验收|
|MODEL-2|当前模型锁定|src/renderer/model-visibility.js|src/renderer/model-visibility.js|始终锁定激活项，不允许隐藏当前模型|in_progress|源码 450fe4c，未运行验收|
|MODEL-3|全部恢复|src/renderer/model-visibility.js|src/renderer/model-visibility.js|显示全部还原隐藏名单，分组次序沿用宿主|in_progress|源码 450fe4c，未运行验收|
|MODEL-4|分组排序与分隔线|src/renderer/model-visibility.js|src/renderer/model-visibility.js|维持宿主组序与模型次序，空组折叠后无多余分隔线|in_progress|源码 450fe4c，未运行验收|
|FORK-1|对话分支|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|顶栏与侧栏对话分支保留原对话|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-2|消息分支|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|定位到指定已完成回复，派生内容不包含后续轮次|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|SIDE-1|未读标记|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|会话列表独立跟踪主任务与 Side Question 状态，归档删除后移除|in_progress|源码 450fe4c，未运行验收|
|SIDE-2|已读清除|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|明确标记已读或可见的对应标签清除，不误清其他会话|in_progress|源码 450fe4c，未运行验收|
|UI-1|默认中文|src/renderer/i18n.js|src/renderer/i18n.js|第一次开启为简体中文，翻译限定界面，正文、代码和输入不变|in_progress|源码 6038671，未运行验收|
|UI-2|英文切换|src/renderer/settings-panel.js|src/renderer/settings-panel.js|切换英文恢复宿主文案，重启保持，面板语言独立核对|in_progress|源码 6038671，未运行验收|
|UI-3|单波浪线 Markdown|payload/dist/modular-installer.js|payload/dist/modular-installer.js|单波浪线不触发删除线，双波浪线正常，仅限可信主框架的本地 Markdown 显示|in_progress|源码 6038671，未运行验收|
|UI-4|主题|src/renderer/colors.js|src/renderer/colors.js|亮色、暗色与跟随模式在切换后同步顶栏、额度及浮层|in_progress|源码 6038671，未运行验收|
|UI-5|顶层弹窗|src/renderer/topbar-layout.js|src/renderer/topbar-layout.js|弹层位于宿主层级之上，外部点击、Esc、切换面板后清理和恢复焦点|in_progress|源码 6038671，未运行验收|
|RUN-1|代码块运行|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|只在本地 Shell 代码块显示运行，单击执行所选代码，排除编辑器、非 Shell 和终端卡片|in_progress|源码 f577a62，未运行验收 / 86a1b73 源码和用例，待远端验证 / 65c3116 源码和用例，待远端验证|
|RUN-2|实时输出|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|抽屉显示 stdout、stderr、生效目录、耗时和退出码，支持折叠、重跑与复制|in_progress|源码 f577a62，未运行验收 / 86a1b73 源码和用例，待远端验证|
|RUN-3|中止进程树|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|停止仅作用于该窗口该次任务及其子进程，结束后不再发内容|in_progress|源码 f577a62，未运行验收 / 65c3116 源码和用例，待远端验证|
|RUN-4|独立终端|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|Shift 点击或菜单打开独立终端，在项目目录可继续交互，失败时保留错误|in_progress|源码 f577a62，未运行验收 / 65c3116 源码和用例，待远端验证 / 6d80a08 源码和用例，待远端验证|
|RUN-5|项目目录|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|按会话优先选工作区目录，缺失时回退主目录并标注来源|in_progress|源码 f577a62，未运行验收 / 65c3116 源码和用例，待远端验证 / 6d80a08 源码和用例，待远端验证|
|RUN-6|超时与输出限制|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|达到超时或输出上限明确反馈，结束事件仅一次|in_progress|源码 f577a62，未运行验收 / 86a1b73 源码和用例，待远端验证 / 65c3116 源码和用例，待远端验证|
|FILE-1|盘符与行列|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|盘符不被当成行号，支持冒号与 #L 行列后缀，超过范围拒绝|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-2|UNC 信任边界|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|UNC 限当前可信工作区，禁止设备路径、跨共享及越界访问|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-3|右键定位|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js + payload/dist/windows-apps.js|资源管理器选中指定文件，目标消失时打开仍存在的父目录|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证 / c3b2f4d 源码和用例，待远端验证|
|FILE-4|默认打开|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-apps.js|系统默认打开用户明确选定的安全文件，缺失关联给出错误|in_progress|源码 bb3d005，未运行验收 / c3b2f4d 源码和用例，待远端验证|
|FILE-5|编辑器跳行|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-apps.js|发现已安装编辑器，参数与路径独立传递，定位到有效行列|in_progress|源码 bb3d005，未运行验收 / c3b2f4d 源码和用例，待远端验证|
|FILE-6|复制文件对象|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|复制原生文件对象可在资源管理器粘贴，失败时不伪报成功|in_progress|源码 bb3d005，未运行验收|
|FILE-7|终端目录|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-apps.js|终端以目录本身或文件所在目录作为起始路径|in_progress|源码 bb3d005，未运行验收 / c3b2f4d 源码和用例，待远端验证|
|NET-1|代理默认关闭|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|代理初始关闭，不改用户系统设置，回环与 localhost 保持直连|in_progress|源码 450fe4c，未运行验收|
|NET-2|保存重启|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|保存有效配置与显式重启分开，启动前加载，错误不覆盖旧值|in_progress|源码 450fe4c，未运行验收|
|NET-3|恢复环境|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js|关闭恢复进程原有环境和本机默认会话配置，重启核对|in_progress|源码 450fe4c，未运行验收|
|NET-4|SSH 会话隔离|payload/dist/hakimi-network.js|payload/dist/hakimi-network.js + payload/dist/windows-sender.js|只绑定本机默认会话，远端专有会话保持原有 SOCKS 通道|in_progress|源码 450fe4c，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|SSH-1|远端来源|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js + payload/dist/windows-sender.js|按远端安装标识聚合纯 Token，不泄露本机凭据或重复累计|in_progress|源码 6e0d301，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|SSH-2|远端刷新|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js + payload/dist/windows-sender.js|完成后 15 秒防抖，空闲 180 秒节流，失败退避并保留已有历史|in_progress|源码 6e0d301，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|SSH-3|远端关闭|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|只关闭目标隧道和窗口，不误关本机或其他远端服务|in_progress|源码 6e0d301，未运行验收|
|SSH-4|远端禁用本地操作|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js + payload/dist/windows-sender.js|窗口隐藏并在主进程拦截仅限本机的更新、图标、文件、运行及设置变更|in_progress|源码 6e0d301，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|AUTH-1|官方登录|官方宿主 + build-hakimi.sh|payload/dist/windows-profile.js + 官方登录界面|仅由用户在官方登录界面操作，程序不收集登录材料|in_progress|源码 450fe4c，未运行验收|
|AUTH-2|历史会话|官方宿主 + build-hakimi.sh|payload/dist/windows-profile.js + 官方登录界面|获授权后比较历史列表、只读打开和重启持久性，禁止复制账号数据库|in_progress|源码 450fe4c，未运行验收|
|AUTH-3|账号管理|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js + payload/dist/windows-sender.js|本机管理入口与登录页快捷入口依赖受支持账号服务|blocked|源码 450fe4c，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|AUTH-4|冷切换|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js + payload/dist/windows-sender.js|冷切以所有目标进程正常退出为前提，保留正确账号、历史与设置|blocked|源码 450fe4c，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测 / a2ce664 独立助手保护路径，未实测，未提供账号搬运|
|AUTH-5|失败恢复|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|切换失败应保留原身份，不能报告成功或影响其他账号|blocked|源码 450fe4c，未运行验收|
|UPDATE-1|官方源|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|从官方 Windows x64 源识别完整版本，校验 SHA-512、架构和签名，不执行安装器|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收 / 3a0c831 保留两条上游模拟更新用例，未执行|
|UPDATE-2|哈基米源|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|限定个人分支及精确提交，核对成功的 Windows 作业、渲染层步骤与 Git 对象|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收 / 9e1b0d8 源码和用例，待远端验证|
|UPDATE-3|兼容性|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|两源组合不兼容时记录版本对，自动检查跳过已知失败，手动可重试|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收 / 9e1b0d8 源码和用例，待远端验证 / 52f931a、9fd1fec 源码和用例，待远端验证 / 3a0c831 保留两条上游模拟更新用例，未执行|
|UPDATE-4|进度|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|来源、下载、签名、解包、打包和准备完成按实际状态更新，未知总量不编百分比|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收 / 52f931a、9fd1fec 源码和用例，待远端验证|
|UPDATE-5|提示|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|准备完成后提示，错误说明保留用户可重试入口，远端窗口不暴露|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收 / 52f931a、9fd1fec 源码和用例，待远端验证|
|UPDATE-6|校验|payload/dist/hakimi-updater.js|payload/dist/windows-integrity.js + payload/dist/windows-feed.js + payload/dist/asar-engine.js + windows/source.js + payload/dist/windows-update.js|拒绝摘要、签名、运行时或工具变更，当前激活版本保持不变|in_progress|源码 9a118e2，未运行验收 / 10a0272 源码和用例，待远端验证 / cd81818 源码和用例，待远端验证 / 9e1b0d8 源码和用例，待远端验证 / 52f931a、9fd1fec 源码和用例，待远端验证|
|UPDATE-7|冷替换|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js + payload/dist/windows-state.js|仅在正常退出后激活新版本|in_progress|源码 ec86a26，未运行验收 / a2ce664 独立助手保护路径，未实测，未提供账号搬运 / 52f931a、9fd1fec 源码和用例，待远端验证 / b700d11 源码和用例，待远端验证|
|UPDATE-8|故障恢复|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js + payload/dist/windows-state.js|启动失败恢复上一版本，仍占用资料目录时不再启动|in_progress|源码 ec86a26，未运行验收 / b700d11 源码和用例，待远端验证|
|UPDATE-9|回滚|payload/dist/hakimi-updater.js|windows/deploy.js + windows/switch.js + payload/dist/windows-state.js|同版本复制仅验证指针切换，跨版本需独立证据|in_progress|源码 ec86a26，未运行验收 / b700d11 源码和用例，待远端验证 / c72192a 源码和用例，待远端验证|
|ACCESS-1|桌面地区限制|README.md / scripts / unlock|Windows 禁止应用服务限制修改|保留官方桌面地区判断，无授权的服务限制修改不实现|blocked|源码 6e0d301，未运行验收|
|ACCESS-2|Free-tier 限制|README.md / scripts / unlock|Windows 禁止应用服务限制修改|保留官方免费档资格判断，不启用替代或模拟通过|blocked|源码 6e0d301，未运行验收|
|ACCESS-3|CLI 服务限制修改|README.md / scripts / unlock|Windows 禁止应用服务限制修改|仅检测 CLI 安装和版本，不改变服务权限|blocked|源码 6e0d301，未运行验收|
|ACCESS-4|VS Code 服务限制修改|README.md / scripts / unlock|Windows 禁止应用服务限制修改|仅检测扩展安装和版本，不写扩展和后台程序|blocked|源码 6e0d301，未运行验收|
|ACCESS-5|SSH 远端地区限制|README.md / scripts / unlock|Windows 禁止应用服务限制修改|保留远端官方服务检查，不改远端凭据及二进制|blocked|源码 6e0d301，未运行验收|
|ERR-1|上下文溢出|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|上下文溢出优先，并从诊断识别实际限制，超时不能误报|in_progress|276dd0e 源码或用例，未执行验收|
|ERR-2|额度耗尽|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|明确额度用尽或当前配额为零时优先提示配额池和可用重置时间|in_progress|276dd0e 源码或用例，未执行验收|
|ERR-3|频率限制|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|429 限流识别 retry-after 或等待秒数，不与额度耗尽混淆|in_progress|276dd0e 源码或用例，未执行验收|
|ERR-4|主动取消|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|用户取消及中止信号独立显示取消状态|in_progress|276dd0e 源码或用例，未执行验收|
|ERR-5|身份验证|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|认证失效与权限不足提示检查账号权限，不触发账号变更|in_progress|276dd0e 源码或用例，未执行验收|
|ERR-6|服务不可用|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|502、503、504 和过载提示服务暂不可用|in_progress|276dd0e 源码或用例，未执行验收|
|ERR-7|网络故障|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|连接超时、重置、拒绝、DNS 与 EOF 给出对应原因|in_progress|276dd0e 源码或用例，未执行验收|
|ERR-8|未知错误|payload/dist/meter-core.js|payload/dist/meter-core.js#classifyRequestError + src/renderer/main.js|其余情况隐藏完整 URL 并将诊断限制在 120 字符，空错误为正常|in_progress|276dd0e 源码或用例，未执行验收|
|PREF-1|归档按钮默认显示与持久化|src/renderer/conversation-actions.js|src/renderer/conversation-actions.js + payload/dist/windows-preferences.js|归档按钮默认显示，独立开关立即生效并在重启后恢复|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|PREF-2|置顶按钮默认显示与持久化|src/renderer/conversation-actions.js|src/renderer/conversation-actions.js + payload/dist/windows-preferences.js|置顶按钮默认显示，开关不影响归档按钮，卸载组件清理样式|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|THEME-1|浅色主题|src/renderer/colors.js|src/renderer/colors.js|手动切到浅色，各面板和悬浮层样式一致|in_progress|源码 450fe4c，未运行验收|
|THEME-2|深色主题|src/renderer/colors.js|src/renderer/colors.js|手动切到深色，保留各区域自定义色|in_progress|源码 450fe4c，未运行验收|
|THEME-3|跟随宿主|src/renderer/colors.js|src/renderer/colors.js + payload/dist/windows-preferences.js|跟随宿主颜色变化，手动选择后不再被宿主覆盖|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|THEME-4|面板背景|src/renderer/colors.js|src/renderer/colors.js + payload/dist/windows-preferences.js|背景色立即预览并持久化，文字保持可辨认|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|THEME-5|已用圆环颜色|src/renderer/colors.js|src/renderer/colors.js|调整已用圆环色不改变轨道颜色|in_progress|源码 450fe4c，未运行验收|
|THEME-6|圆环轨道色|src/renderer/colors.js|src/renderer/colors.js|调整轨道色不改变填充进度|in_progress|源码 450fe4c，未运行验收|
|THEME-7|上下文文字色|src/renderer/colors.js|src/renderer/colors.js|只修改上下文标签颜色|in_progress|源码 450fe4c，未运行验收|
|THEME-8|速度文字色|src/renderer/colors.js|src/renderer/colors.js|只修改速度标签颜色|in_progress|源码 450fe4c，未运行验收|
|THEME-9|缓存文字色|src/renderer/colors.js|src/renderer/colors.js|只修改缓存命中率颜色并核对告警语义|in_progress|源码 450fe4c，未运行验收|
|THEME-10|Token 总量色|src/renderer/colors.js|src/renderer/colors.js|仅修改总量颜色，数字口径保持|in_progress|源码 450fe4c，未运行验收|
|THEME-11|Token 强调色|src/renderer/colors.js|src/renderer/colors.js|修改重点数据颜色，切换热力图后保持|in_progress|源码 450fe4c，未运行验收|
|THEME-12|单独还原|src/renderer/colors.js|src/renderer/colors.js + payload/dist/windows-preferences.js|单项还原不影响其余自定义颜色|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|THEME-13|全部还原|src/renderer/colors.js|src/renderer/colors.js + payload/dist/windows-preferences.js|全部还原后重启保持默认配色|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|THEME-14|复制 HEX|src/renderer/colors.js|src/renderer/colors.js|按界面格式复制 HEX，剪贴板异常提示|in_progress|源码 450fe4c，未运行验收|
|THEME-15|复制 RGB|src/renderer/colors.js|src/renderer/colors.js|复制 RGB 分量，颜色与预览一致|in_progress|源码 450fe4c，未运行验收|
|THEME-16|复制 HSL|src/renderer/colors.js|src/renderer/colors.js|复制 HSL 值，颜色与预览一致|in_progress|源码 450fe4c，未运行验收|
|THEME-17|热力图等级 0–4|src/renderer/colors.js|src/renderer/colors.js|0 至 4 级颜色单独配置，零用量级别独立|in_progress|源码 450fe4c，未运行验收|
|THEME-18|热力图低高端点|src/renderer/colors.js|src/renderer/colors.js|低高端点按基线生成中间等级，检查极端值|in_progress|源码 450fe4c，未运行验收|
|THEME-19|热力图预设|src/renderer/colors.js|src/renderer/colors.js|切换预设后立即刷新热力图，重启核对持久性|in_progress|源码 450fe4c，未运行验收|
|THEME-20|重置等级|src/renderer/colors.js|src/renderer/colors.js|还原热力图等级后其他面板配色不变|in_progress|源码 450fe4c，未运行验收|
|SIDE-3|仅主会话蓝点|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|仅主会话完成显示蓝点|in_progress|源码 450fe4c，未运行验收|
|SIDE-4|仅旁路紫环|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|仅旁路完成显示紫色环|in_progress|源码 450fe4c，未运行验收|
|SIDE-5|同时完成同心环|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|两个来源均未读时显示同心标记|in_progress|源码 450fe4c，未运行验收|
|SIDE-6|主运行中旁路完成|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|主任务继续运行时旁路完成仍保留提示|in_progress|源码 450fe4c，未运行验收|
|SIDE-7|旁路运行中旋转环|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|旁路运行期间显示动态环，结束后转入相应状态|in_progress|源码 450fe4c，未运行验收|
|SIDE-8|悬浮直达|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|悬浮显示旁路信息，点击能到达对应问题|in_progress|源码 450fe4c，未运行验收|
|SIDE-9|折叠 AuxPane 提示|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|AuxPane 折叠时保留提示，展开后按实际可见性清除|in_progress|源码 450fe4c，未运行验收|
|SIDE-10|窗口聚焦且对应标签可见才清除|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|窗口必须聚焦且对应标签实际可见，后台或其他标签保持未读|in_progress|源码 450fe4c，未运行验收|
|SIDE-11|长任务保持与空闲释放|src/renderer/side-question-unread.js|src/renderer/side-question-unread.js|长任务持续跟踪，空闲和销毁时停止不必要的观察及轮询|in_progress|源码 450fe4c，未运行验收|
|MODEL-5|隐藏模型跳过快捷轮换|src/renderer/model-visibility.js|src/renderer/model-visibility.js|前后快捷轮换过滤已隐藏项，单项时无错误跳转|in_progress|源码 450fe4c，未运行验收|
|MODEL-6|隐藏模型保留直达预设|src/renderer/model-visibility.js|src/renderer/model-visibility.js|隐藏项的既有直达预设仍可选择，激活后受当前项保护|in_progress|源码 450fe4c，未运行验收|
|MODEL-7|自动折叠空组与重复分隔线|src/renderer/model-visibility.js|src/renderer/model-visibility.js|最后一项隐藏时收起空组及重复分隔线，恢复时按原顺序|in_progress|源码 450fe4c，未运行验收|
|CARD-13|默认展开 5h|src/renderer/model-quota.js|src/renderer/model-quota.js|首次有双周期时显示 5 小时行，手动折叠后按偏好恢复|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|CARD-14|默认显示已用|src/renderer/model-quota.js|src/renderer/model-quota.js + windows/lifecycle.js + windows/evidence.js|缺省显示已用，切换剩余后重启仍沿用|in_progress|7579700 / 84d93d8 源码或用例，未执行验收 / c598366、ef5ca51 真实控件与重启门槛，未执行|
|CARD-15|默认不最小化|src/renderer/model-quota.js|src/renderer/model-quota.js|首次正常侧栏不强制最小化，收起侧栏时临时使用状态点|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|CARD-16|单环回退|src/renderer/model-quota.js|src/renderer/model-quota.js|仅有一个周期或折叠 5 小时时用单环，警报点独立|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|CARD-17|手动最小化记忆|src/renderer/model-quota.js|src/renderer/model-quota.js|手工最小化与侧栏折叠状态分开，端口变化后沿用|in_progress|源码 2498da3，未运行验收|
|CARD-18|关闭快捷键弹层 Escape|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|录制或弹层内先响应 Escape，恢复焦点且不触发其他快捷键|in_progress|源码 2498da3，未运行验收|
|CARD-19|effortUp|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|升至下一可用思考档位，边界不越界|in_progress|源码 2498da3，未运行验收|
|CARD-20|effortDown|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|降至上一可用思考档位，边界不越界|in_progress|源码 2498da3，未运行验收|
|CARD-21|effortCycle|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|末尾循环回首个可选档位|in_progress|源码 2498da3，未运行验收|
|CARD-22|modelNext|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|按宿主列表次序前进，跳过隐藏项|in_progress|源码 2498da3，未运行验收|
|CARD-23|modelPrev|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|按宿主列表次序后退，跳过隐藏项|in_progress|源码 2498da3，未运行验收|
|CARD-24|快捷键冲突|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|录制重复组合键时核对原绑定提示、冲突处理和重启状态|in_progress|源码 2498da3，未运行验收|
|CARD-25|移除直达预设|src/renderer/model-quota.js + src/renderer/model-switcher.js|src/renderer/model-quota.js + src/renderer/model-switcher.js|删除指定预设后其余快捷键保持，重启确认删除生效|in_progress|源码 2498da3，未运行验收|
|CYCLE-10|排除 5h|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|5 小时窗口不参与主周期占比估算|in_progress|源码 450fe4c，未运行验收|
|CYCLE-11|自然到期|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|自然到期建立新周期，旧周期不再累加|in_progress|源码 450fe4c，未运行验收|
|CYCLE-12|resetTime 跳变超过 10 分钟|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|resetTime 偏移超过 10 分钟才重建，边界内按抖动处理|in_progress|源码 450fe4c，未运行验收|
|CYCLE-13|回满反弹至少 10%|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|剩余量突然回升至少 10 个百分点时重建，轻微波动不重复扣减|in_progress|源码 450fe4c，未运行验收|
|CYCLE-14|默认告警 50%|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js|默认阈值 50%，修改后保存并跨重启|in_progress|源码 450fe4c，未运行验收|
|CYCLE-15|手填校准|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|手动百分比仅校准当前池，拒绝越界及非数字|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-16|单人校准|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|单人一键校准以当前账号有效使用为基准，空样本反馈|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-17|重置权重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|权重恢复缺省值，不删历史和账号|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-18|保存权重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|保存有效权重后复算，重启保持|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-19|本机与 SSH 跨账号排除|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js + payload/dist/meter-main.js|远端身份不同则排除，不能合入本机主周期|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证 / 3a8d8f9 源码和用例，待远端验证|
|CYCLE-20|本机与 SSH 同源一对一去重|payload/dist/meter-quota-cycle.js|src/renderer/quota-cycle.js + payload/dist/meter-collector.js + payload/dist/windows-preferences.js|匹配记录一对一去重，保留无法匹配的有效独立事件|in_progress|源码 450fe4c，未运行验收 / 1a598ad 源码和用例，待远端验证|
|DATA-10|桌面输入输出缓存|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|仅统计桌面事件的输入、输出与缓存读取|in_progress|源码 450fe4c，未运行验收|
|DATA-11|CLI 输入输出缓存|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|CLI 来源独立汇总，不将同一会话再次算入桌面|in_progress|源码 450fe4c，未运行验收|
|DATA-12|SSH 输入输出缓存|payload/dist/meter-ssh.js|payload/dist/meter-collector.js + src/renderer/main.js + payload/dist/windows-sender.js|远端来源按客户端时区分日，同一远端安装重复连接不累加|in_progress|源码 450fe4c，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|DATA-13|来源全部|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|全部视图合并去重，各来源切换后恢复整体合计|in_progress|源码 450fe4c，未运行验收|
|DATA-14|输出速度中位数|payload/dist/meter-core.js|src/renderer/speed-panel.js|仅已完成且非估算、非合成、有正耗时及输出的样本参与中位数|in_progress|276dd0e 源码或用例，未执行验收|
|DATA-15|Ultra 5x 与 20x 区分|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|按 userTier.id 区分订阅倍数，缺失时不臆测|in_progress|源码 450fe4c，未运行验收|
|DATA-16|Prompt 配额池|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|Prompt 配额池明细独立，避免和 Flow 额度混用|in_progress|源码 450fe4c，未运行验收|
|DATA-17|Flow 配额池|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|Flow 配额池独立，缺失时不借用 Prompt 剩余量|in_progress|源码 450fe4c，未运行验收|
|DATA-18|归档元数据 60 秒缓存|payload/dist/meter-collector.js|payload/dist/meter-collector.js + payload/dist/meter-core.js + src/renderer/main.js|60 秒内复用归档元数据，过期或身份变更后重新加载|in_progress|源码 450fe4c，未运行验收|
|METER-9|HTTP localhost 主框架|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js + payload/dist/windows-sender.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|源码 2498da3，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|METER-10|HTTPS 回环主框架|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js + payload/dist/windows-sender.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|源码 2498da3，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|METER-11|非回环拒绝|payload/dist/meter-main.js + test/asar-and-pruning.test.js|payload/dist/meter-main.js + src/renderer/main.js + payload/dist/windows-sender.js|仅挂载受信任的主框架，检查 2.40 回环页面与非回环拒绝|in_progress|源码 2498da3，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|METER-12|窗口控制区 DPI 留白|src/renderer/topbar-layout.js|src/renderer/topbar-layout.js|100%、150%、200% 缩放下不覆盖原生窗口控制，缩放及窗口变窄后重新布局|in_progress|7579700 / 84d93d8 源码或用例，未执行验收|
|METER-13|冷启动缓存提示|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|首轮无缓存或总输入低于 12000 显示冷启动，避免多轮告警误报|in_progress|276dd0e 源码或用例，未执行验收|
|METER-14|多轮缓存失效告警|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|后续轮次零缓存仍参与统计，连接失败时沿用上次有效上下文，超限不沿用|in_progress|276dd0e 源码或用例，未执行验收|
|METER-15|四维缓存速览|payload/dist/meter-core.js|payload/dist/meter-core.js + src/renderer/main.js|核对命中率、缓存、非缓存输入和会话累计提示，悬浮与详情一致|in_progress|276dd0e 源码或用例，未执行验收|
|METER-16|压缩异常处理|src/renderer/main.js|src/renderer/main.js|不存在当前会话或宿主调用失败时提示原因，恢复按钮可用状态|in_progress|源码 2498da3，未运行验收|
|FILE-8|中文空格 file URI|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|中文空格与百分号正确解码，本地 file URI 保留行列，拒绝无效编码|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-9|工作区相对路径|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|按当前会话解析工作区相对路径，拒绝失去上下文的歧义目标|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-10|用户主目录|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|~/ 按当前用户主目录展开，不替换用户名片段|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-11|删除后定位父目录|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|文件消失回退父目录，父目录也不存在时显示失败|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-12|复制路径|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|复制本地规范路径，保留盘符、Unicode 与空格，不携带行号|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-13|危险默认打开拦截|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|默认打开拒绝可执行文件、脚本、快捷方式及安装包，防止命令注入|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-14|排除网页、图片和编辑器|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js + payload/dist/windows-path.js|网页链接、图片、代码块与编辑器保持原宿主菜单|in_progress|源码 bb3d005，未运行验收 / c74c7e5 源码和用例，待远端验证|
|FILE-15|远端禁用本地动作|payload/dist/meter-file-actions.js + src/renderer/file-context-menu.js|payload/dist/meter-file-actions.js|远端窗口隐藏菜单并从主进程拒绝本机文件操作|in_progress|源码 bb3d005，未运行验收|
|RUN-7|工作区缓存 15 秒|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|同一会话复用 15 秒，过期和会话变化后不复用其他项目目录|in_progress|源码 f577a62，未运行验收|
|RUN-8|每窗并发上限 8|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|每个窗口最多同时运行八个内嵌任务，第九个拒绝，完成后释放名额|in_progress|源码 f577a62，未运行验收|
|RUN-9|命令上限 64 KiB|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|按 UTF-8 字节限制到 65536，超长拒绝，边界内避免 Win32 传参截断|in_progress|源码 f577a62，未运行验收 / 65c3116 源码和用例，待远端验证|
|RUN-10|输出上限 256 KiB|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|输出累计不超过 262144 字节，截断不拆坏多字节字符，保留完成事件|in_progress|源码 f577a62，未运行验收 / 86a1b73 源码和用例，待远端验证|
|RUN-11|超时 10 分钟|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|默认 600 秒后终止所属任务，准确报告超时而非用户主动停止|in_progress|源码 f577a62，未运行验收 / 65c3116 源码和用例，待远端验证|
|RUN-12|关闭窗口清理|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|关闭窗口停止本窗内嵌任务，其他窗口和外部终端保留|in_progress|源码 f577a62，未运行验收 / 65c3116 源码和用例，待远端验证|
|RUN-13|跨窗口停止拒绝|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|不同窗口发起的停止请求不得终止目标或暴露其输出|in_progress|源码 f577a62，未运行验收|
|RUN-14|外部终端重启分流|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js + payload/dist/windows-shell.js|自动模式发现宿主重启操作时转入独立终端，显式模式单独核对|in_progress|源码 f577a62，未运行验收 / 65c3116 源码和用例，待远端验证 / 6d80a08 源码和用例，待远端验证|
|RUN-15|ANSI 清理|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|清除颜色与光标控制序列，保留中文、换行和 stdout/stderr 顺序|in_progress|源码 f577a62，未运行验收 / 86a1b73 源码和用例，待远端验证|
|RUN-16|远端禁用运行|payload/dist/meter-shell-runner.js + src/renderer/code-block-runner.js|payload/dist/meter-shell-runner.js|Remote SSH 窗口不显示本机运行，IPC 直接请求也拒绝|in_progress|源码 f577a62，未运行验收|
|UPDATE-10|初始 12 秒与每小时检查|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|冷启动 12 秒后检查，此后每小时一次，并发请求合并|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收|
|UPDATE-11|仅官方更新提示偏好|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|开关仅控制只有官方更新的提示，不屏蔽哈基米来源|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收|
|UPDATE-12|复制不兼容诊断|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|复制不兼容版本、提交、失败阶段与错误，不包含个人目录|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收|
|UPDATE-13|手动检查|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|手动检查显示检查中状态，重复点击不并发，服务异常可再次尝试|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收 / 9e1b0d8 源码和用例，待远端验证 / 52f931a、9fd1fec 源码和用例，待远端验证|
|UPDATE-14|强制同步|payload/dist/hakimi-updater.js|payload/dist/windows-update.js + payload/dist/windows-plan.js + windows/source.js + windows/official.js|仅明确手动操作允许按个人目标分支强制同步，自动保护本地领先与分叉|in_progress|4ed58a0 / 847bdbd 源码或用例，未执行验收 / 9e1b0d8 源码和用例，待远端验证 / 52f931a、9fd1fec 源码和用例，待远端验证|
|UPDATE-15|单槽缓存|payload/dist/hakimi-updater.js|windows/cache.js + windows/official.js|只复用经过校验的完整源，新版暂存完成再提升单槽缓存，失败保留上次有效包|in_progress|d794450 源码或用例，未执行验收 / 3a0c831 保留两条上游模拟更新用例，未执行|
|UPDATE-16|校验失败保留旧版|payload/dist/hakimi-updater.js|payload/dist/windows-integrity.js + payload/dist/windows-feed.js + payload/dist/windows-update.js|拒绝摘要、签名、运行时或工具变更，当前激活版本保持不变|in_progress|源码 9a118e2，未运行验收 / 10a0272 源码和用例，待远端验证 / 52f931a、9fd1fec 源码和用例，待远端验证|
|UPDATE-17|占用时不强杀|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js + payload/dist/windows-state.js|等待上限 90 秒，超时保留应用|in_progress|源码 ec86a26，未运行验收 / b700d11 源码和用例，待远端验证|
|UPDATE-18|启动后过早退出恢复|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js + payload/dist/windows-state.js|启动早退后回滚，记录原因|in_progress|源码 ec86a26，未运行验收 / b700d11 源码和用例，待远端验证|
|TAB-6|Ctrl+Tab|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|Ctrl+Tab 切到下一成员，尾项回首项|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-7|Ctrl+Shift+Tab|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|Ctrl+Shift+Tab 切到上一成员，首项回尾项|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-8|拖出拆分|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|拖出标签后恢复独立窗口，余下窗口保留选择|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-9|单标签关闭|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|关闭当前成员后显示下一项，最后一项遵守后台常驻设置|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-10|关闭 SSH 断连|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|关闭对应远端窗口只断开其连接，其他会话保持|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|TAB-11|标签栏默认常驻|payload/dist/hakimi-window-tabs.js + src/renderer/settings-panel.js|payload/dist/windows-tabs.js + src/renderer/settings-panel.js + payload/dist/meter-main.js|默认启用常驻，关闭后单窗口无标签栏，重启后沿用|in_progress|源码 b678303，未运行验收 / 5530d99 源码和用例，待远端验证|
|ICON-4|拖入图片|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|文件拖入后经宿主桥获取路径，无法解析时给出明确提示|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-5|文件选择|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|系统选择器列出全部基线格式，取消不改变现有设置|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-6|圆角留白|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|居中正方裁剪，1024 像素基准内缩 100、圆角 185，四角透明度均低于 6% 免遮罩|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-7|原图模式|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|关闭遮罩保留方形裁剪的原轮廓，预览文案与结果一致|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-8|取消选择|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|取消后清空待应用图片，保留现有图标，迟到的预览不回填|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-9|WebP 与 HEIC|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|WebP 及 HEIC 取决于本地编解码器，遇损坏或缺失给出错误，保留旧图标|in_progress|41bf1b6 源码或用例，未执行验收|
|ICON-10|ICNS 来源|payload/dist/hakimi-icon-manager.js|payload/dist/windows-image.js + payload/dist/windows-icon.js + src/renderer/settings-panel.js|从 ICNS 取最大方形 PNG 图层，缺该图层明确拒绝，另核对原生外观差异|in_progress|41bf1b6 源码或用例，未执行验收|
|AUTH-6|保存当前账号|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|本人授权后仅通过受支持的安全存储能力保存当前账号|blocked|源码 450fe4c，未运行验收|
|AUTH-7|新增账号|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|添加不吊销原登录，不跨账号覆盖，不读取明文凭据|blocked|源码 450fe4c，未运行验收|
|AUTH-8|取消新增|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|取消新增保留原账号状态，重复取消无副作用|blocked|源码 450fe4c，未运行验收|
|AUTH-9|刷新|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|核对账号状态、订阅与会话归属，未登录不回填归档身份|blocked|源码 450fe4c，未运行验收|
|AUTH-10|改名|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|只改选中账号的本地备注，不改服务身份或其他账号|blocked|源码 450fe4c，未运行验收|
|AUTH-11|删除|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|二次确认删除所选备份，取消或失败不影响现有登录|blocked|源码 450fe4c，未运行验收|
|AUTH-12|远端账号切换|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js + payload/dist/windows-sender.js|只允许受支持的远端账号切换，不能传输本地登录材料|blocked|源码 450fe4c，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|AUTH-13|跨账号错配保护|payload/dist/meter-account-switcher.js|payload/dist/meter-account-switcher.js|用户标识不一致时禁止覆盖，显示错配且不更新他人档位|blocked|源码 450fe4c，未运行验收|
|SSH-5|Linux x64 连接|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|经官方引导连接已授权 Linux x64，窗口与数据来源一致，不改远端二进制|in_progress|源码 6e0d301，未运行验收|
|SSH-6|Linux arm64 连接|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|经官方引导连接已授权 Linux arm64，按远端架构核对，不改远端二进制|in_progress|源码 6e0d301，未运行验收|
|SSH-7|Darwin 已有会话附着|payload/dist/meter-ssh.js|未实现或缺少接口确认|须经受支持的远端机制附着已有 Darwin 桌面，不能误关、替换或切换其账号|pending|源码 6e0d301，未运行验收|
|SSH-8|独立 SOCKS 会话|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js + payload/dist/windows-sender.js|每个远端窗口使用独立 partition 和 SOCKS，切换本地代理无影响|in_progress|源码 6e0d301，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|SSH-9|远端中文|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js|核对 SSH 窗口的本地界面翻译，不改远端会话正文|in_progress|源码 6e0d301，未运行验收|
|SSH-10|远端计量器|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js + payload/dist/windows-sender.js|计量源仅取当前远端会话，缺数据绝不借用本地订阅或额度|in_progress|源码 6e0d301，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|SSH-11|断开后清理|payload/dist/meter-ssh.js|payload/dist/meter-ssh.js + payload/dist/windows-sender.js|断开后清理窗口注册、轮询及状态，重连不复用错误身份|in_progress|源码 6e0d301，未运行验收 / 0afb407、84152cf 限制入口与宿主身份检查，未实测|
|FORK-3|当前文件夹|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|当前文件夹分支复用原目录|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-4|当前工作区|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|仅在宿主支持的工作区布局中检查该项|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-5|新工作区|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|新工作区派生独立，未配置时核对宿主禁用行为|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-6|新 Git Worktree|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|Git 项目专用分支创建和工作树隔离|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|FORK-7|共享工作区|payload/dist/i18n/zh-CN.json + Antigravity App 2.40.0|官方宿主原生菜单，保留本地翻译层|同一工作区分支不会覆盖原会话|pending|[宿主文档](https://antigravity.google/docs/fork/) 与词库仅为线索，未确认真实入口|
|APP-12|比较官方与受管版本|payload/dist/modules-config.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|按语义版本区分官方领先、相同、受管领先及缺失，排除 IDE|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|APP-13|保留未知文件与移除旧版本|build-hakimi.sh|windows/deploy.js + windows/desktop.ps1 + payload/dist/windows-integrity.js + payload/dist/asar-engine.js|只移除非活动且未修改的受管版本，遇到新增文件或占用时保留|in_progress|源码 5481e22，未运行验收 / 10a0272 源码和用例，待远端验证 / cd81818 源码和用例，待远端验证 / c72192a 源码和用例，待远端验证|
|APP-14|拒绝覆盖同名桌面入口|build-hakimi.sh|windows/desktop.ps1|保留同名第三方快捷方式，激活失败后安装记录不变|in_progress|源码 5481e22，未运行验收|
|APP-15|只读诊断隐藏个人目录|scripts/doctor.js|windows/doctor.js|导出结果不含用户目录、窗口标题或账号|in_progress|源码 568fa1f / 9a118e2，未运行验收|
|APP-16|中文、空格与长目录|build-hakimi.sh|windows/deploy.js + payload/dist/meter-file-actions.js|带空格、中文和超过 260 字符的受管路径需分别实测|in_progress|源码 911ef01 / bb3d005，未运行验收|
|UPDATE-19|先验证再请求退出|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js + payload/dist/windows-integrity.js + payload/dist/windows-state.js|新旧两版校验完成后才发送退出请求|in_progress|源码 ec86a26，未运行验收 / 10a0272 源码和用例，待远端验证 / 52f931a、9fd1fec 源码和用例，待远端验证 / b700d11 源码和用例，待远端验证|
|UPDATE-20|启动无响应保护|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js + payload/dist/windows-state.js|45 秒内主窗口连续响应 5 秒，仍有进程时不强制退出|in_progress|源码 ec86a26，未运行验收 / b700d11 源码和用例，待远端验证|
|UPDATE-21|跨进程写入互斥|payload/dist/hakimi-upgrade-helper.js|payload/dist/windows-state.js + windows/deploy.js + windows/switch.js|同一安装下仅允许一个写入者，未知文件保留|in_progress|源码 5481e22，未运行验收 / b700d11 源码和用例，待远端验证|
|UPDATE-22|恢复中断的快捷方式切换|payload/dist/hakimi-upgrade-helper.js|payload/dist/windows-state.js + windows/deploy.js + windows/switch.js|恢复按已提交的安装记录重建快捷方式，冲突时停止|in_progress|源码 5481e22，未运行验收 / b700d11 源码和用例，待远端验证|
|UPDATE-23|跨重启展示恢复结果|payload/dist/hakimi-updater.js + payload/dist/hakimi-upgrade-helper.js|windows/switch.js + payload/dist/windows-update.js + windows/observe.js + payload/dist/windows-state.js|仅对相关版本显示有限原因码和恢复建议|in_progress|源码 ec86a26，未运行验收 / b700d11 源码和用例，待远端验证|
|UPDATE-24|本地运行时及更新助手摘要|payload/dist/hakimi-builder.js|payload/dist/windows-integrity.js + payload/dist/windows-feed.js|拒绝摘要、签名、运行时或工具变更，当前激活版本保持不变|in_progress|源码 9a118e2，未运行验收 / 10a0272 源码和用例，待远端验证|
|COMPANION-1|检测 agy CLI 安装|payload/dist/meter-main.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|仅检测默认位置，不执行找到的程序|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|COMPANION-2|检测 VS Code 正式版及 Insiders 扩展|scripts/vscode-unlock.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|按实际扩展 ID 和版本区分编辑器，缺失、无效均不冒充可用|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|COMPANION-3|打开官方安装说明|src/renderer/settings-panel.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|只能打开白名单中的两条官方文档链接|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|COMPANION-4|远端窗口不暴露本机工具入口|payload/dist/meter-main.js|payload/dist/windows-products.js + src/renderer/settings-panel.js|SSH 页不扫描本机工具、不打开本机链接|in_progress|源码 bd4dab4 / 6038671，未运行验收|
|SPEED-1|速度面板默认筛选|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|默认最近 7 天、全部来源与输出 tok/s，首次打开时反映当前模型|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-2|最近 7 天、30 天及全部|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|截止时刻包含边界，缺时间值不混入限时样本，全部视图不按时间截断|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-3|聊天与全部来源|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|仅聊天排除性能测试记录，切到全部恢复，按精确模型与档位归类|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-4|首字时间中位数|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|忽略缺失值，0 秒是有效值，按耗时由低到高展示|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-5|总耗时中位数|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|以实际正耗时求中位数，低值优先，排除估算及未完成调用|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-6|样本数与截断|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|每个精确模型最多 200 条最新记录，少于 3 条提示样本不足|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-7|折线与悬浮样本|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|折线按时间升序，悬浮核对输入输出、首字延迟和耗时|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-8|精确模型下拉筛选|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|切换模型刷新折线图，搜索无匹配和数据为空显示空状态|in_progress|276dd0e 核心样本用例，未运行，面板另验|
|SPEED-9|输出速度排名|src/renderer/speed-panel.js + payload/dist/meter-core.js#summarizeSpeedByModel|src/renderer/speed-panel.js + src/renderer/main.js|有效输出按秒换算，组间按中位数降序，保留一位小数，区分不同档位|in_progress|276dd0e 核心样本用例，未运行，面板另验|
