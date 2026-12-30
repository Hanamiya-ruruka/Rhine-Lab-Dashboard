param([Parameter(Mandatory)][string]$Zip, [switch]$RequireSignature, [switch]$AllowUnsigned)
$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $Zip
$hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if ((Get-Content -LiteralPath "$($file.FullName).sha256" -Raw).Trim() -cne "$hash  $($file.Name)") {
    throw 'Checksum mismatch'
}
if (($RequireSignature -or !$AllowUnsigned) -and !(Test-Path -LiteralPath "$($file.FullName).sig")) { throw "Missing release signature" }
if (Test-Path -LiteralPath "$($file.FullName).sig") {
    $rsa = [Security.Cryptography.RSA]::Create()
    try {
        $rsa.FromXmlString([IO.File]::ReadAllText("$PSScriptRoot\release.pub"))
        $signature = [IO.File]::ReadAllBytes("$($file.FullName).sig")
        if (!$rsa.VerifyHash([Convert]::FromHexString($hash), $signature, 'SHA256', [Security.Cryptography.RSASignaturePadding]::Pkcs1)) {
            throw 'Invalid release signature'
        }
        Write-Host 'Verified release signature'
    } finally { $rsa.Dispose() }
}
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('rhine-test-' + [guid]::NewGuid().ToString('N'))
$scratch = (New-Item -ItemType Directory -Path $scratch).FullName
try {
    $test = $scratch
    Expand-Archive -LiteralPath $file.FullName -DestinationPath $test
    $version = [Reflection.AssemblyName]::GetAssemblyName("$test\RhineTerminal.exe").Version.ToString(3)
    if ($file.Name -cne "Rhine-Lab-Dashboard-v$version-win-x64.zip") { throw 'Version mismatch' }
    $root = Split-Path -Parent $PSScriptRoot
    $inventory = Get-Content -LiteralPath "$test\portable.files"
    foreach ($required in 'RhineUpdater.exe','RhineTerminal.exe','services/RhineWatcher.exe','portable.files') {
        if ($inventory -cnotcontains $required) { throw "Missing $required" }
    }
    $actual = @(Get-ChildItem $test -Recurse -File -Force | ForEach-Object { $_.FullName.Substring($test.Length+1).Replace('\','/') })
    if (Compare-Object $inventory $actual -CaseSensitive) { throw 'Portable inventory mismatch' }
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
} finally {
    & "$PSScriptRoot\Remove-Staging.ps1" -Path $scratch
}
