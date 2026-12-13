## 同一 Windows Edge 环境下的上游与 Windows 渲染对照
固定上游 450fe4cd6731cdbdbe354aa8745f5b84eacc6bfe，使用合成数据。相同 DPI、语言、尺寸和数据，逐像素比较整张 PNG，并比较可见控件的位置、尺寸和样式。
整图和样式完全匹配 30 / 54。仅 CLI 标题文字不同 12，单列为平台差异。此项未验证 macOS 原生字体、真实登录和桌面宿主。

| 场景 | 控件可见 | 不同像素 | 样式差异 |
|---|---|---|---|
| context-dark-1 | 是 | 0 | — |
| history-dark-1 | 是 | 0 | — |
| remaining-dark-1 | 是 | 1033 | — |
| minimized-dark-1 | 是 | 41 | — |
| shortcuts-dark-1 | 是 | 0 | — |
| speed-dark-1 | 是 | 0 | — |
| settings-dark-1 | 是 | 491 | 仅 CLI 平台文案 |
| palette-dark-1 | 是 | 491 | 仅 CLI 平台文案 |
| auto-dark-1 | 是 | 41 | — |
| context-light-1 | 是 | 0 | — |
| history-light-1 | 是 | 0 | — |
| remaining-light-1 | 是 | 1006 | — |
| minimized-light-1 | 是 | 0 | — |
| shortcuts-light-1 | 是 | 0 | — |
| speed-light-1 | 是 | 0 | — |
| settings-light-1 | 是 | 489 | 仅 CLI 平台文案 |
| palette-light-1 | 是 | 489 | 仅 CLI 平台文案 |
| auto-light-1 | 是 | 0 | — |
| context-dark-1.5 | 是 | 0 | — |
| history-dark-1.5 | 是 | 0 | — |
| remaining-dark-1.5 | 是 | 0 | — |
| minimized-dark-1.5 | 是 | 24 | — |
| shortcuts-dark-1.5 | 是 | 15802 | model-shortcuts-popover, ms-close |
| speed-dark-1.5 | 是 | 0 | — |
| settings-dark-1.5 | 是 | 1061 | 仅 CLI 平台文案 |
| palette-dark-1.5 | 是 | 1061 | 仅 CLI 平台文案 |
| auto-dark-1.5 | 是 | 0 | — |
| context-light-1.5 | 是 | 0 | — |
| history-light-1.5 | 是 | 0 | — |
| remaining-light-1.5 | 是 | 2080 | — |
| minimized-light-1.5 | 是 | 19 | — |
| shortcuts-light-1.5 | 是 | 15011 | model-shortcuts-popover, ms-close |
| speed-light-1.5 | 是 | 0 | — |
| settings-light-1.5 | 是 | 1053 | 仅 CLI 平台文案 |
| palette-light-1.5 | 是 | 1053 | 仅 CLI 平台文案 |
| auto-light-1.5 | 是 | 19 | — |
| context-dark-2 | 是 | 0 | — |
| history-dark-2 | 是 | 0 | — |
| remaining-dark-2 | 是 | 0 | — |
| minimized-dark-2 | 是 | 0 | — |
| shortcuts-dark-2 | 是 | 0 | — |
| speed-dark-2 | 是 | 0 | — |
| settings-dark-2 | 是 | 1754 | 仅 CLI 平台文案 |
| palette-dark-2 | 是 | 1754 | 仅 CLI 平台文案 |
| auto-dark-2 | 是 | 0 | — |
| context-light-2 | 是 | 0 | — |
| history-light-2 | 是 | 0 | — |
| remaining-light-2 | 是 | 526 | — |
| minimized-light-2 | 是 | 0 | — |
| shortcuts-light-2 | 是 | 0 | — |
| speed-light-2 | 是 | 0 | — |
| settings-light-2 | 是 | 1734 | 仅 CLI 平台文案 |
| palette-light-2 | 是 | 1734 | 仅 CLI 平台文案 |
| auto-light-2 | 是 | 1 | — |
