param([Parameter(Mandatory)][string]$Zip)
$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $Zip
$hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if ((Get-Content -LiteralPath "$($file.FullName).sha256" -Raw).Trim() -cne "$hash  $($file.Name)") {
    throw 'Checksum mismatch'
}
$test = Join-Path ([IO.Path]::GetTempPath()) ('rhine-test-' + [guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $file.FullName -DestinationPath $test
$version = [Reflection.AssemblyName]::GetAssemblyName("$test\RhineTerminal.exe").Version.ToString(3)
if ($file.Name -cne "Rhine-Lab-Dashboard-v$version-win-x64.zip") { throw 'Version mismatch' }
$root = Split-Path -Parent $PSScriptRoot
$web = @(git -C $root ls-files -- web)
if ($LASTEXITCODE -or !$web) { throw 'Missing web inventory' }
foreach ($asset in $web) {
    if (!(Test-Path -LiteralPath (Join-Path $test $asset) -PathType Leaf)) { throw "Missing $asset" }
}
foreach ($item in Get-ChildItem -LiteralPath $test -File -Recurse -Force) {
    if ($item.Name -match '^(TASK|HANDOFF)\.md$|\.(log|bak|db)$' -or
        ($item.Extension -eq '.json' -and $item.FullName -ne "$test\web\audio\voices.json")) {
        throw "Unexpected file: $($item.Name)"
    }
}
& "$test\services\RhineWatcher.exe" --help | Out-Null
if ($LASTEXITCODE) { throw 'Packaged Watcher failed to start' }
Write-Host "Verified v$version, SHA256, $($web.Count) web assets and Watcher startup"
