# Windows 开发与授权环境

这组命令只核对环境或仓库状态。不要在本机运行构建器、安装器、诊断、运行时或测试脚本。不要输出授权材料、凭据助手返回值或账户私有配置。用 PowerShell 在独立仓库中执行只读核对。

```powershell
[Environment]::OSVersion.VersionString
[Runtime.InteropServices.RuntimeInformation]::OSArchitecture
git --version
git status -sb
git branch -vv
git log -10 --oneline
git rev-parse upstream/main
git ls-remote upstream refs/heads/main
git ls-remote origin refs/heads/main 'refs/heads/windows-parity*'
Get-Content -Encoding UTF8 PROGRESS_CONTEXT.md
Get-Content -Encoding UTF8 feature_list.json
```

只读公网检查应看到 fork 的 parent 为 cli117/antigravity-hakimi。首次推送前核对公开个人 fork、当前登录身份、写权限和分支重名。将已安装的 GitHub CLI 路径作为 `$gh`，授权状态只看退出码。

```powershell
& $gh auth status -h github.com *> $null
$authorized = $LASTEXITCODE -eq 0
if ($authorized) {
    & $gh api user --jq '.login=="qiqi0606"'
    & $gh api repos/qiqi0606/antigravity-hakimi --jq '[.parent.full_name, .private, .permissions.push]'
}
```

未授权只影响推送与 CI。由用户在正常授权入口自行登录，不经聊天或文件交换秘密。分支冲突时保护原修改，仅创建唯一同前缀分支。不要更改 upstream 推送禁用设置，不将 Git URL 改为带凭据的地址，不强制推送。

## 远端验证条件

工作流应只在公开的 qiqi0606/antigravity-hakimi 上运行，使用标准 GitHub 托管的 Windows x64 runner，权限只读。构建入口为 .github/workflows/windows-parity.yml。检查 run 对应 HEAD、runner 镜像、每个命令退出码及测试数量。拒绝将未执行、跳过或仅模拟的项目记录为已通过。工具产物不应包含官方文件、用户资料、会话、安装缓存、运行环境变量或密钥。
