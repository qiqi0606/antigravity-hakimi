## 同一 Windows Chromium 环境下的上游与 Windows 渲染对照
固定上游 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe，使用合成数据。每页固定采集四次，核对整张 PNG 和可见控件的位置、尺寸、样式，另查各自的相邻画面。首次差异不会由后续结果覆盖。
首次完全匹配 42 / 54，后三次完全匹配 42 / 54，四次和连续性均匹配 42 / 54。
仅 CLI 标题文字不同且同文案对照完全匹配 12，单列为平台差异。未验证 macOS 原生字体、真实登录和桌面宿主。

| 场景 | 首次有效 | 四次各自不同像素 | 四次及连续性一致 | 说明 |
|---|---|---|---|---|
| context-dark-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| history-dark-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| remaining-dark-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| minimized-dark-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| shortcuts-dark-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| speed-dark-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| settings-dark-1 | 是 | 494 / 494 / 494 / 494 | 否 | 仅 CLI 平台文案 |
| palette-dark-1 | 是 | 494 / 494 / 494 / 494 | 否 | 仅 CLI 平台文案 |
| auto-dark-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| context-light-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| history-light-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| remaining-light-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| minimized-light-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| shortcuts-light-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| speed-light-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| settings-light-1 | 是 | 492 / 492 / 492 / 492 | 否 | 仅 CLI 平台文案 |
| palette-light-1 | 是 | 492 / 492 / 492 / 492 | 否 | 仅 CLI 平台文案 |
| auto-light-1 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| context-dark-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| history-dark-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| remaining-dark-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| minimized-dark-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| shortcuts-dark-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| speed-dark-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| settings-dark-1.5 | 是 | 1061 / 1061 / 1061 / 1061 | 否 | 仅 CLI 平台文案 |
| palette-dark-1.5 | 是 | 1061 / 1061 / 1061 / 1061 | 否 | 仅 CLI 平台文案 |
| auto-dark-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| context-light-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| history-light-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| remaining-light-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| minimized-light-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| shortcuts-light-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| speed-light-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| settings-light-1.5 | 是 | 1052 / 1052 / 1052 / 1052 | 否 | 仅 CLI 平台文案 |
| palette-light-1.5 | 是 | 1052 / 1052 / 1052 / 1052 | 否 | 仅 CLI 平台文案 |
| auto-light-1.5 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| context-dark-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| history-dark-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| remaining-dark-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| minimized-dark-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| shortcuts-dark-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| speed-dark-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| settings-dark-2 | 是 | 1773 / 1773 / 1773 / 1773 | 否 | 仅 CLI 平台文案 |
| palette-dark-2 | 是 | 1773 / 1773 / 1773 / 1773 | 否 | 仅 CLI 平台文案 |
| auto-dark-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| context-light-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| history-light-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| remaining-light-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| minimized-light-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| shortcuts-light-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| speed-light-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
| settings-light-2 | 是 | 1757 / 1757 / 1757 / 1757 | 否 | 仅 CLI 平台文案 |
| palette-light-2 | 是 | 1757 / 1757 / 1757 / 1757 | 否 | 仅 CLI 平台文案 |
| auto-light-2 | 是 | 0 / 0 / 0 / 0 | 是 | — |
