$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $root 'build\finish\update-test'
& "$root\build\Build.ps1" -OutputDirectory $out
$src = (Get-ChildItem "$root\src\*.cs").FullName
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /main:CheckUpdates "/out:$out\CheckUpdates.exe" /r:System.Web.Extensions.dll "/r:$out\Microsoft.Web.WebView2.Core.dll" "/r:$out\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\check-updates.cs" @src
if ($LASTEXITCODE) { throw 'Test compilation failed' }
& "$out\CheckUpdates.exe"
if ($LASTEXITCODE) { throw 'Update checks failed' }
