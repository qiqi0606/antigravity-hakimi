$ErrorActionPreference = 'Stop'
if (!$IsWindows -or $env:GITHUB_ACTIONS -ne 'true' -or $env:GITHUB_REPOSITORY -ne 'qiqi0606/antigravity-hakimi') {
    throw 'Only run on the authorized Windows Actions runner'
}
$PSNativeCommandUseErrorActionPreference = $false
Set-Content -LiteralPath windows/commit.txt -Value $env:GITHUB_SHA -Encoding utf8NoBOM
$dir = New-Item -ItemType Directory -Path artifacts/verify/ci -Force
$summary = Join-Path $dir.FullName 'results.md'
@(
    '# Windows CI'
    "Commit $env:GITHUB_SHA"
    "Image $env:ImageOS $env:ImageVersion on $([Environment]::OSVersion) $env:PROCESSOR_ARCHITECTURE"
    "Node $(node --version), PowerShell $($PSVersionTable.PSVersion)"
    'Synthetic renderer and regression suites are separate from the signed desktop lifecycle attempt. No authenticated evidence.'
) | Set-Content -LiteralPath $summary
$env:AG_METER_STATE_DIR = Join-Path $env:RUNNER_TEMP 'Hakimi 试验'
$script:failed = $false
function Invoke-RecordedNode([string]$Name,[string[]]$Parameters) {
    $log = Join-Path $dir.FullName ($Name + '.txt')
    & node @Parameters 2>&1 | Tee-Object -FilePath $log
    $code = $LASTEXITCODE
    $skipped = Select-String -LiteralPath $log -Pattern '^# (skipped|todo|cancelled) [1-9]' -Quiet
    Add-Content -LiteralPath $summary -Value ("- node " + ($Parameters -join ' ') + " → exit $code, skipped/pending $skipped")
    if ($code -ne 0 -or $skipped) { $script:failed = $true }
}
Invoke-RecordedNode 'renderer' @('scripts/build-renderer.js')
Invoke-RecordedNode 'sync' @('scripts/sync-python-patchers.js')
Invoke-RecordedNode 'layout' @('windows/render-smoke.js')
$parseErrors = $null
[void][Management.Automation.Language.Parser]::ParseFile((Resolve-Path windows/desktop.ps1).Path,[ref]$null,[ref]$parseErrors)
if ($parseErrors) { $script:failed = $true; $parseErrors | Out-File (Join-Path $dir.FullName 'powershell-errors.txt') }
foreach ($file in Get-ChildItem -Path test -Filter '*.test.js' -File | Sort-Object Name) {
    Invoke-RecordedNode $file.BaseName @('--test','--test-reporter=tap',('test/' + $file.Name))
}
Invoke-RecordedNode 'lifecycle' @('windows/lifecycle.js')
if ($script:failed) { throw 'Failures or missing evidence. Review per-suite TAP logs.' }
