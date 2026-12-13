param([ValidateSet('all','renderer','resume','suites','clients')][string] $Phase = 'all')
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:GITHUB_REPOSITORY -ne 'qiqi0606/antigravity-hakimi' -or $env:HK_PUBLIC -ne 'true' -or
    $env:GITHUB_REF_NAME -notmatch '^windows-parity(-[a-z0-9._-]+)?$' -or $env:GITHUB_SHA -notmatch '^[0-9a-f]{40}$') {
    throw 'Only the authorized public Windows Actions runner is supported'
}
$PSNativeCommandUseErrorActionPreference = $false
$env:HK_PS_VERSION = $PSVersionTable.PSVersion.ToString()
$dir = New-Item -ItemType Directory -Path artifacts/verify/ci -Force
if ($Phase -in @('all','renderer')) {
    # Compile our Unicode shell interface once on this hosted machine, before
    # generating the manifest used by the installer, updater and every test.
    $locator = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
    $compiler = & $locator -latest -products '*' -find 'MSBuild\Current\Bin\Roslyn\csc.exe' | Select-Object -First 1
    $reference = Join-Path ${env:ProgramFiles(x86)} 'Reference Assemblies/Microsoft/Framework/.NETFramework/v4.8/mscorlib.dll'
    $system = Join-Path (Split-Path -LiteralPath $reference) 'System.dll'
    $library = Join-Path $PSScriptRoot 'HakimiLink.exe'
    $source = Join-Path $PSScriptRoot 'HakimiLink.cs'
    if (!$compiler -or (Test-Path -LiteralPath $library)) { throw 'Missing compiler or unexpected shortcut helper' }
    & $compiler /nologo /noconfig /nostdlib+ /deterministic+ /target:exe /platform:x64 /optimize+ /codepage:65001 "/reference:$reference" "/reference:$system" "/out:$library" $source
    $compiled = $LASTEXITCODE
    if ($compiled -ne 0) { throw "Windows shortcut helper compilation failed ($compiled)" }
    [pscustomobject]@{
        file = 'windows/HakimiLink.exe'
        source = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
        sha256 = (Get-FileHash -LiteralPath $library -Algorithm SHA256).Hash.ToLowerInvariant()
        exit = $compiled
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dir.FullName 'shortcut-build.json') -Encoding utf8NoBOM
    $checks = foreach ($file in Get-ChildItem -LiteralPath windows -File -Filter '*.ps1') {
        $errorsFound = $null
        [void][Management.Automation.Language.Parser]::ParseFile($file.FullName,[ref]$null,[ref]$errorsFound)
        [pscustomobject]@{
            script = $file.Name
            errors = @($errorsFound | ForEach-Object { $_.ErrorId })
            ok = !$errorsFound
        }
    }
    ConvertTo-Json -InputObject @($checks) -Depth 5 | Set-Content -LiteralPath (Join-Path $dir.FullName 'powershell.json') -Encoding utf8NoBOM
    if (!$checks -or @($checks | Where-Object { !$_.ok }).Count -ne 0) {
        throw 'Windows PowerShell parser checks failed. See powershell.json'
    }
}
node windows/ci.js $Phase
$exitCode = $LASTEXITCODE
if ($Phase -eq 'suites' -and $exitCode -eq 0) {
    $record = Join-Path $dir.FullName 'commands.json'
    $partial = Get-Content -Raw -LiteralPath $record | ConvertFrom-Json
    if ($partial.commands[-1].id -ne 'layout' -or $partial.commit -ne $env:GITHUB_SHA) {
        throw 'Incomplete regression checkpoint'
    }
    $sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $record).Hash.ToLowerInvariant()
    "suite_record=$sha" | Add-Content -LiteralPath $env:GITHUB_OUTPUT -Encoding utf8NoBOM
    return
}
if ($Phase -eq 'renderer' -and $exitCode -eq 0) {
    $record = Join-Path $dir.FullName 'commands.json'
    $first = Get-Content -Raw -LiteralPath $record | ConvertFrom-Json
    if ($first.rendererBuilt -ne $true -or $first.commands.Count -ne 1 -or $first.commit -ne $env:GITHUB_SHA) {
        throw 'Renderer step did not produce a complete command record'
    }
    $sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $record).Hash.ToLowerInvariant()
    "renderer_record=$sha" | Add-Content -LiteralPath $env:GITHUB_OUTPUT -Encoding utf8NoBOM
    if ($first.rendererCurrent -eq $false) {
        'renderer_changed=true' | Add-Content -LiteralPath $env:GITHUB_OUTPUT -Encoding utf8NoBOM
        '## 仅生成渲染文件，等待将产物同步到分支。本轮未运行回归和桌面验收，未生成安装包。' | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Encoding utf8NoBOM
    }
    return
}
$summary = Join-Path $dir.FullName 'results.md'
if (Test-Path -LiteralPath $summary) {
    Get-Content -LiteralPath $summary | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Encoding utf8NoBOM
}
if ($exitCode -ne 0) { throw "Windows verification incomplete. See results.md and each suite log. Exit $exitCode" }
$report = Get-Content -Raw -LiteralPath (Join-Path $dir.FullName 'commands.json') | ConvertFrom-Json
if ($report.rendererCurrent -and $report.ok) { 'renderer_current=true' | Add-Content -LiteralPath $env:GITHUB_OUTPUT }
