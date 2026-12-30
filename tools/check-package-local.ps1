param(
    [string]$Python = "python.exe",
    [string]$Wheels = "$PSScriptRoot\..\build\finish\m7-wheels"
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$parent = [IO.Path]::GetFullPath("$root\build\finish")
$copy = (New-Item -ItemType Directory -Path "$parent\verify-package-$([guid]::NewGuid().ToString('N'))").FullName
$oldTemp, $oldTmp = $env:TEMP, $env:TMP
try {
    $env:TEMP = $env:TMP = (New-Item -ItemType Directory -Path "$copy\tmp").FullName
    function Assert-CleanStaging {
        $left = Get-ChildItem -LiteralPath $env:TEMP -Force | Where-Object Name -Match '^rhine-(package|test|worker)-'
        if ($left) { throw "Leaked staging files: $left" }
    }
    $paths = @(
        'web','docs/media','tools/bionic/daily-helper','build/lib','build/*.ps1',
        'tools/build-watcher.ps1','tools/auto-daily/*.py','src','updater',
        'tools/check-updates.*','tools/check-installer.*',
        'LICENSE','README.md','readme_CN.md','readme_EN.md','readme_JP.md','CHANGELOG.md'
    )
    $files = @(git -C $root ls-files -- @paths)
    if ($LASTEXITCODE -or !$files) { throw 'Cannot list tracked sources' }
    foreach ($file in $files + @('build/requirements-windows.lock','build/Remove-Staging.ps1','tools/auto-daily/atomic_io.py') | Sort-Object -Unique) {
        $destination = Join-Path $copy $file
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination))
        [IO.File]::Copy((Join-Path $root $file), $destination)
    }

    # A locked temporary file must not turn an original build error into a cleanup error.
    $lockedStage = (New-Item -ItemType Directory -Path "$env:TEMP\rhine-test-$([guid]::NewGuid().ToString('N'))").FullName
    $handle = [IO.File]::Create("$lockedStage\busy")
    try {
        try { throw 'original build error' }
        finally { & "$copy\build\Remove-Staging.ps1" -Path $lockedStage }
    } catch {
        if ($_.Exception.Message -ne 'original build error') { throw }
    } finally { $handle.Dispose() }
    & "$copy\build\Remove-Staging.ps1" -Path $lockedStage
    Assert-CleanStaging
    Write-Host 'Verified staging lock preserves original failure'

    git -C $copy init -q
    if ($LASTEXITCODE) { throw 'Cannot initialize test repository' }
    git -C $copy -c core.autocrlf=false add -f -- web docs/media tools/bionic/daily-helper LICENSE README.md readme_CN.md readme_EN.md readme_JP.md CHANGELOG.md
    if ($LASTEXITCODE) { throw 'Cannot index test assets' }

    & $Python -V
    & $Python -m venv "$copy\env"
    if ($LASTEXITCODE) { throw 'Cannot create test environment' }
    $runtime = "$copy\env\Scripts\python.exe"
    & $runtime -m pip install --no-index --find-links $Wheels --only-binary=:all: --require-hashes -r "$copy\build\requirements-windows.lock"
    if ($LASTEXITCODE) { throw 'Dependency verification failed' }

    function Assert-Rejected([string]$Reason, [switch]$AllowUnsigned) {
        try {
            & "$copy\build\Test-Package.ps1" -Zip $zip -AllowUnsigned:$AllowUnsigned
        } catch {
            if ($_.Exception.Message -ne $Reason) { throw }
            Write-Host "Rejected: $Reason"
            return
        }
        throw "Expected rejection: $Reason"
    }

    $rsa = [Security.Cryptography.RSA]::Create(3072)
    try {
        [IO.File]::WriteAllText("$copy\build\release.pub", $rsa.ToXmlString($false))
        & "$copy\tools\check-updates.ps1"
        & "$copy\tools\check-installer.ps1"
        try {
            & "$copy\build\Package.ps1" -Python "$copy\missing-python.exe"
            throw 'Missing Python should fail packaging'
        } catch [System.Management.Automation.CommandNotFoundException] {
            Assert-CleanStaging
        }
        & "$copy\build\Package.ps1" -Python $runtime
        Assert-CleanStaging
        $zip = (Get-Item "$copy\build\releases\*.zip").FullName
        $wrong = "$copy\wrong-version.zip"
        Copy-Item -LiteralPath $zip -Destination $wrong
        Set-Content -LiteralPath "$wrong.sha256" -Value "$((Get-FileHash $wrong).Hash.ToLowerInvariant())  wrong-version.zip" -Encoding ascii
        try {
            & "$copy\build\Test-Package.ps1" -Zip $wrong -AllowUnsigned
            throw 'Wrong filename should fail validation'
        } catch {
            if ($_.Exception.Message -ne 'Version mismatch') { throw }
            Assert-CleanStaging
        }
        & "$copy\build\Test-Package.ps1" -Zip $zip -AllowUnsigned
        Assert-Rejected 'Missing release signature'
        $hash = [Convert]::FromHexString((Get-FileHash -LiteralPath $zip).Hash)
        $signature = $rsa.SignHash($hash, 'SHA256', [Security.Cryptography.RSASignaturePadding]::Pkcs1)
        $signature[0] = $signature[0] -bxor 1
        [IO.File]::WriteAllBytes("$zip.sig", $signature)
        Assert-Rejected 'Invalid release signature'
        Assert-Rejected 'Invalid release signature' -AllowUnsigned
        $signature[0] = $signature[0] -bxor 1
        [IO.File]::WriteAllBytes("$zip.sig", $signature)
        & "$copy\build\Test-Package.ps1" -Zip $zip -RequireSignature
        Assert-CleanStaging
        Write-Host 'Verified staging cleanup on success and failure'
    } finally {
        $rsa.Dispose()
    }
} finally {
    $env:TEMP, $env:TMP = $oldTemp, $oldTmp
    if ([IO.Path]::GetDirectoryName($copy) -eq $parent -and [IO.Path]::GetFileName($copy) -match '^verify-package-[0-9a-f]{32}$') {
        Remove-Item -LiteralPath $copy -Recurse -Force
    }
}
