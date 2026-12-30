param(
    [string]$Python = 'python.exe',
    [string]$OutputDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'services')
)
$ErrorActionPreference = 'Stop'
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('rhine-worker-' + [guid]::NewGuid().ToString('N'))
$scratch = (New-Item -ItemType Directory -Path $scratch).FullName
try {
    $staging = $scratch
    $entry = Join-Path $PSScriptRoot 'auto-daily\auto_daily.py'
    & $Python -m PyInstaller --noconfirm --onefile --console --name RhineWatcher --log-level WARN `
        --exclude-module selftest --workpath $staging --specpath $staging --distpath $OutputDirectory $entry
    if ($LASTEXITCODE) { throw 'Watcher build failed' }
    Get-Item -LiteralPath (Join-Path $OutputDirectory 'RhineWatcher.exe') | Select-Object FullName,Length
} finally {
    & "$PSScriptRoot\..\build\Remove-Staging.ps1" -Path $scratch
}
