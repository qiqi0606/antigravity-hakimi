namespace Hakimi.Setup {
    internal sealed partial class SetupWindow {
        static string TextFor(string code) {
            switch (code) {
                case "reading": return "正在读取安装状态…";
                case "checking": return "正在检查来源和版本…";
                case "manifest": return "正在检查版本和安装包记录…";
                case "verifying_cache": return "正在核对缓存的摘要和签名…";
                case "download": return "正在下载官方安装包";
                case "signature": return "正在验证安装包和发布者签名…";
                case "extract": return "正在解包到临时目录…";
                case "pack": return "正在生成独立客户端…";
                case "promote": return "正在保存已验证的安装包…";
                case "complete": return "新副本已准备好，正在复核…";
                case "activate": return "正在校验新版本并更新桌面入口…";
                case "starting": return "正在等待客户端窗口响应…";
                case "rollback": return "正在复核并恢复上一个版本…";
                case "uninstall": return "正在移除受管桌面入口…";
                case "recovering": return "正在检查中断的操作…";
                case "doctor": return "正在检查程序、签名和关键模块…";
                case "status": return "安装状态已刷新。";
                case "healthy": return "诊断完成。";
                case "diagnostic": return "诊断发现问题。";
                case "installed": return "安装完成。可从桌面打开哈基米。";
                case "installed_open": return "安装完成，客户端窗口已响应。";
                case "installed_unconfirmed": return "安装完成，尚未确认窗口响应。请先检查运行状态，必要时正常退出后回滚。";
                case "installed_exited": return "安装完成，程序在启动时退出。请先运行健康诊断，必要时回滚。";
                case "installed_changed": return "新副本已安装，启动前版本又发生变化。请刷新后确认当前版本。";
                case "opened": return "客户端窗口已响应。";
                case "restored": return "已切换到保留的版本，确认版本后可启动。";
                case "deactivated": return "已卸载桌面入口，保留程序版本、资料和缓存。";
                case "recovered": return "已处理之前中断的操作。请复核版本和快捷方式。";
                case "unchanged": return "没有需要恢复的操作。";
                case "retained": return "部分副本已保留，可能被占用或发生变化。请运行健康诊断。";
                case "runtime": return "请选择受信任的 64 位 Node.js 22.4 或更高版本。";
                case "tools": return "安装工具缺失或已更改。请重新完整解压同一份通过验证的工具包。";
                case "changed": return "安装状态已变化，已停止本次操作。请重新确认版本。";
                case "running": return "有客户端或后台进程正在使用资料。请正常退出，稍后重试。";
                case "recover": return "上一次安装中断，请正常退出客户端后选择“恢复安装”。";
                case "cache": return "没有匹配的可用缓存。请检查其他来源。";
                case "seven": return "需要安装在 Program Files 默认目录下的 64 位 7-Zip。也可选择本机程序目录。";
                case "source": return "未找到匹配的官方程序。请选择可信的完整目录，并与哈基米安装位置分开。";
                case "shortcut": return "无法确认桌面快捷方式。请检查同名入口的归属，并保留自己的文件。";
                case "locked": return "文件被占用或无法写入。请检查当前用户权限，正常退出相关程序后重试。";
                case "disk": return "可用空间不足。请为下载、解包和保留的版本预留空间。";
                case "network": return "无法取得安装包，请检查网络或选择已验证的离线来源。";
                case "incompatible": return "此版本或来源结构不兼容。请使用完整的官方版本或等待适配。";
                case "integrity": return "签名或文件校验未通过，请检查程序来源并运行健康诊断。";
                case "exited": return "程序在启动时退出。请运行健康诊断。";
                case "launch": return "尚未观察到窗口响应。请检查客户端状态，避免重复启动。";
                case "protocol": return "无法确认后台结果。请检查 Node.js 版本和工具完整性，再刷新状态。";
                default: return "操作未能确认。请刷新版本、运行健康诊断或检查中断的安装。";
            }
        }
    }
}
