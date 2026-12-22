param([Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
[void][IO.Directory]::CreateDirectory($OutputDirectory)
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
    "/out:$OutputDirectory\RhineUpdater.exe" "/resource:$PSScriptRoot\release.pub,release.pub" `
    /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll `
    "$root\src\Portable.cs" "$root\updater\Program.cs"
if ($LASTEXITCODE) { throw 'Updater compilation failed' }
