#Requires -Version 7.4
param([switch]$Initialize, [string]$Zip)
$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'RhineReleaseSigning'
$key = Join-Path $folder 'release-v1.dpapi'
$public = Join-Path $PSScriptRoot 'release.pub'
$bytes = $null
$rsa = [Security.Cryptography.RSA]::Create()
try {
    if ($Initialize) {
        if ((Test-Path $key) -or (Test-Path $public)) { throw 'Signing key already exists' }
        [void][IO.Directory]::CreateDirectory($folder)
        $rsa.KeySize = 3072
        $bytes = $rsa.ExportPkcs8PrivateKey()
        $protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, 'CurrentUser')
        [IO.File]::WriteAllBytes($key, $protected)
        [IO.File]::WriteAllText($public, $rsa.ToXmlString($false))
        return
    }
    $file = Get-Item -LiteralPath $Zip
    if ($file.Name -cnotmatch '^Rhine-Lab-Dashboard-v\d+\.\d+\.\d+-win-x64\.zip$') { throw 'Unexpected release name' }
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if ((Get-Content -Raw -LiteralPath "$($file.FullName).sha256").Trim() -cne "$hash  $($file.Name)") { throw 'Checksum mismatch' }
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($key), $null, 'CurrentUser')
    $read = 0
    $rsa.ImportPkcs8PrivateKey($bytes, [ref]$read)
    if ($rsa.ToXmlString($false) -cne [IO.File]::ReadAllText($public).Trim()) { throw 'Signing key mismatch' }
    $sig = $rsa.SignHash([Convert]::FromHexString($hash), 'SHA256', [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    [IO.File]::WriteAllBytes("$($file.FullName).sig", $sig)
} finally {
    if ($null -ne $bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
    $rsa.Dispose()
}
