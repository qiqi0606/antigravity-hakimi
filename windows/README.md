# 哈基米 Windows x64 开发分支
未通过验收。不要在日常机器运行未验证的构建。按任务约定，构建和验证仅在经授权的免费个人 fork Windows Actions 中执行。

## 入口
工作流调用 windows/verify.ps1，先从 src/renderer 生成 meter-renderer.js，再运行回归。源码检出时的生成文件仍为上游版本。需要 Node.js 22.4+、Windows PowerShell、7-Zip x64。CI 成功产物 windows-build-tools 包含构建工具，不含 Google 客户端。

以下命令说明隔离环境中的流程，均从已生成渲染层的工具根目录运行。

- 在线准备使用 `node windows/official.js`。从官方清单下载到 LocalAppData 下的 HakimiDownloads，核对 SHA-512 和签名并解包，输出版本 ID。不会运行官方安装器。
- 离线准备使用 `node windows/deploy.js stage "D:\Trusted Source\Antigravity"`。仅接受可信、获授权的完整 x64 程序目录。签名仅证明 EXE 来源，无法证明外置 ASAR 或 DLL 未遭改动。不要传入个人资料目录。
- 安装使用 `node windows/deploy.js activate <版本ID>`，或使用 `node windows/deploy.js install "D:\Trusted Source\Antigravity"` 一次执行离线准备和激活。双击桌面“哈基米”快捷方式启动。程序版本在 LocalAppData 的 HakimiDesktop，Electron 参数指向 HakimiProfile。内置服务是否遵守独立资料目录尚待核对。
- 诊断使用 `node windows/deploy.js doctor`，核对当前 EXE 和 ASAR 摘要。运行时异常请先正常退出，使用 `node windows/deploy.js rollback` 切回上一次激活的版本。首次安装没有上一个版本。遇到文件占用不强杀进程。
- 换图标使用配置页，或 `node windows/deploy.js icon "D:\Images\app.ico"`，还原使用 `node windows/deploy.js icon default`。
- `node windows/deploy.js uninstall` 解除激活并移除受管快捷方式，保留版本和数据以便回滚。尚未实现全量清理。

## 参考仓核对
下表为只读源码参考，均未运行或复制发布包。前三个仓库的 package.json 均声明 MIT 和 1.0.0，未据此推定 Google 程序文件可分发。

| 仓库 | 提交 | 观察 |
|---|---|---|
| tootal/antigravity-hakimi | 4a590c2c6e9c35fd1b27cdda134af5abf64f0872 | 独立目录构建 |
| zerofancy/antigravity-hakimi | 7bb12b2088ed603f65d21023d8cf7e8569660cc8 | x64 Windows 清单与两阶段解包 |
| zhangga/antigravity-hakimi | ac5bf607055f794212216f04578073101da7142a | Windows 文件占用限制 |
| LittleQxy/antigravity-hakimi-windows | f7d00850c0e8a30ac9f098b931ddcebb459cb512 | 未核实可用许可，未引入代码 |
