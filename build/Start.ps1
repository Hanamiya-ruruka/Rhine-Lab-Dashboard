# Personal G Rhine Terminal —— 构建与启动
# 指纹策略：src/*.cs 与 build/lib/*.dll 任一变化才重新编译；否则直接启动。
$ErrorActionPreference = 'Stop'
try {
    $buildDir = $PSScriptRoot
    $projectDir = Split-Path -Parent $buildDir
    & (Join-Path $buildDir 'Build.ps1')
    $exePath = Join-Path $projectDir 'RhineTerminal.exe'
    Start-Process -FilePath $exePath -WorkingDirectory $projectDir
} catch {
    Add-Type -AssemblyName System.Windows.Forms
    $detail = $_.Exception.Message
    [System.Windows.Forms.MessageBox]::Show("构建或启动失败：`r`n$detail", 'Personal G Rhine Terminal') | Out-Null
    Write-Error $detail
}
