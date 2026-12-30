# Build in a fresh directory. Static assets come from the Git index, including on local test runs.
param(
    [string]$Python = 'python.exe',
    [string]$Tag,
    [string]$OutputDirectory = (Join-Path $PSScriptRoot 'releases')
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path -Parent $PSScriptRoot
$output = [IO.Directory]::CreateDirectory($OutputDirectory).FullName
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('rhine-package-' + [guid]::NewGuid().ToString('N'))
$scratch = (New-Item -ItemType Directory -Path $scratch).FullName
try {
    $stage = Join-Path $scratch 'payload'
    & "$PSScriptRoot\Build.ps1" -OutputDirectory $stage
    & "$PSScriptRoot\Build-Updater.ps1" -OutputDirectory $stage
    $exe = Join-Path $stage 'RhineTerminal.exe'
    $version = [Reflection.AssemblyName]::GetAssemblyName($exe).Version
    $release = 'v' + $version.ToString(3)
    if ($Tag -and $Tag -cne $release) { throw "Tag $Tag does not match $release" }
    $name = "Rhine-Lab-Dashboard-$release-win-x64.zip"

    $assets = @(git -C $root ls-files -- web docs/media tools/bionic/daily-helper | Where-Object {
        $_ -cmatch '^web/([a-z0-9-]+\.(js|css|ico)|index\.html|audio/([a-zA-Z0-9_-]+\.ogg|voices\.json))$' -or
        $_ -cmatch '^docs/media/(daily-archive|game-ledger|rhine-terminal-cover|time-archive|rhine-lab-banner|rhine-lab-share)\.jpg$' -or
        $_ -ceq 'docs/media/terminal-tour.gif' -or
        $_ -cmatch '^tools/bionic/daily-helper/(SKILL\.md|references/pool-(CN|EN|JP)\.md|scripts/daily-helper\.ps1)$'
    })
    if ($LASTEXITCODE) { throw 'Cannot enumerate package assets' }
    $assets += @('LICENSE','README.md','readme_CN.md','readme_EN.md','readme_JP.md','CHANGELOG.md')
    $prefix = $stage.Replace('\','/') + '/'
    git -C $root checkout-index "--prefix=$prefix" -- @assets
    if ($LASTEXITCODE) { throw 'Cannot export package assets' }
    & "$root\tools\build-watcher.ps1" -Python $Python -OutputDirectory "$stage\services"

    $expected = $assets + @('RhineTerminal.exe','RhineUpdater.exe','portable.files','services/RhineWatcher.exe','Microsoft.Web.WebView2.Core.dll',
        'Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll')
    Set-Content -LiteralPath "$stage\portable.files" -Value $expected -Encoding ASCII
    $zip = "$stage.zip"
    [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)
    $archive = [IO.Compression.ZipFile]::OpenRead($zip)
    try {
        $entries = @($archive.Entries | ForEach-Object { $_.FullName.Replace('\','/') })
        $diff = Compare-Object $expected $entries -CaseSensitive
        if ($diff) { throw "Unexpected ZIP inventory: $($diff.InputObject -join ', ')" }
        foreach ($required in 'web/index.html','web/app.js','web/rhine-i18n.js','web/audio/voices.json','tools/bionic/daily-helper/SKILL.md') {
            if ($entries -cnotcontains $required) { throw "Missing $required" }
        }
    } finally { $archive.Dispose() }
    $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    if (Test-Path -LiteralPath (Join-Path $output "$name.sig")) {
        throw 'A signed build already exists here. Choose a fresh -OutputDirectory.'
    }
    Copy-Item -LiteralPath $zip -Destination (Join-Path $output $name) -Force
    Set-Content -LiteralPath (Join-Path $output "$name.sha256") -Value "$hash  $name" -Encoding ASCII
    Write-Host "$name ($($entries.Count) files) SHA256 $hash"
} finally {
    & "$PSScriptRoot\Remove-Staging.ps1" -Path $scratch
}
