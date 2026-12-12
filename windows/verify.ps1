$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or
    $env:GITHUB_REPOSITORY -ne 'qiqi0606/antigravity-hakimi' -or $env:HK_PUBLIC -ne 'true' -or
    $env:GITHUB_REF_NAME -notmatch '^windows-parity(-[a-z0-9._-]+)?$' -or $env:GITHUB_SHA -notmatch '^[0-9a-f]{40}$') {
    throw 'Only the authorized public Windows Actions runner is supported'
}
$PSNativeCommandUseErrorActionPreference = $false
$env:HK_PS_VERSION = $PSVersionTable.PSVersion.ToString()
$dir = New-Item -ItemType Directory -Path artifacts/verify/ci -Force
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
node windows/ci.js
$exitCode = $LASTEXITCODE
$summary = Join-Path $dir.FullName 'results.md'
if (Test-Path -LiteralPath $summary) {
    Get-Content -LiteralPath $summary | Add-Content -LiteralPath $env:GITHUB_STEP_SUMMARY -Encoding utf8NoBOM
}
if ($exitCode -ne 0) { throw "Windows verification incomplete. See results.md and each suite log. Exit $exitCode" }
$report = Get-Content -Raw -LiteralPath (Join-Path $dir.FullName 'commands.json') | ConvertFrom-Json
if ($report.rendererCurrent -and $report.ok) { 'renderer_current=true' | Add-Content -LiteralPath $env:GITHUB_OUTPUT }
