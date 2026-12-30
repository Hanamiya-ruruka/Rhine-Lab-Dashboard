$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tmp = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N')))).FullName
$csc = "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
foreach ($name in 'old','new') {
    $dir = Join-Path $tmp $name
    foreach ($sub in 'web','services') { [void][IO.Directory]::CreateDirectory("$dir\$sub") }
    $files = 'web/app.js','web/index.html','web/rhine-settings.js','services/RhineWatcher.exe','RhineUpdater.exe'
    foreach ($file in $files) { [IO.File]::WriteAllText("$dir\$file",$name) }
    [IO.File]::WriteAllLines("$dir\portable.files",[string[]]($files + @('RhineTerminal.exe','portable.files')))
    $version = if ($name -eq 'old') { '2.3.0.0' } else { '2.4.0.0' }
    @"
using System;
using System.IO;
using System.Windows.Forms;
[assembly:System.Reflection.AssemblyVersion("$version")]
class Mock {
    [STAThread]
    static void Main(string[] args) {
        if (args.Length > 0) { System.Threading.Thread.Sleep(800); return; }
        var id = Environment.GetEnvironmentVariable("RHINE_TRIAL");
        if (id != null && File.Exists("hang")) {
            using (var window = new Form { Text = "Rhine isolated trial fixture" }) {
                window.Shown += (s,e) => {
                    using (var process = System.Diagnostics.Process.GetCurrentProcess())
                        File.WriteAllText("trial.pid",process.Id.ToString());
                };
                window.FormClosing += (s,e) => { e.Cancel = true; File.WriteAllText("close-requested",""); };
                Application.Run(window);
            }
            return;
        }
        if (id != null && !File.Exists("fail")) {
            File.WriteAllText(Path.Combine(".rhine-" + id,"ready"),"ok");
            System.Threading.Thread.Sleep(600);
        }
    }
}
"@ | Set-Content "$tmp\mock.cs"
    & $csc /nologo /target:winexe "/out:$dir\RhineTerminal.exe" "$tmp\mock.cs"
    if ($LASTEXITCODE) { throw 'Fixture build failed' }
}
$zip = "$tmp\Rhine-Lab-Dashboard-v2.4.0-win-x64.zip"
[IO.Compression.ZipFile]::CreateFromDirectory("$tmp\new",$zip)
$hash = (Get-FileHash $zip).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$zip.sha256","$hash  $([IO.Path]::GetFileName($zip))")
$rsa = [Security.Cryptography.RSA]::Create(3072)
try {
    [IO.File]::WriteAllText("$tmp\test.pub",$rsa.ToXmlString($false))
    [IO.File]::WriteAllBytes("$zip.sig",$rsa.SignHash([Convert]::FromHexString($hash),'SHA256',[Security.Cryptography.RSASignaturePadding]::Pkcs1))
} finally { $rsa.Dispose() }
& $csc /nologo /codepage:65001 /main:CheckInstaller "/out:$tmp\Test.exe" "/resource:$tmp\test.pub,release.pub" /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "$root\src\Portable.cs" "$root\updater\Program.cs" "$PSScriptRoot\check-installer.cs"
if ($LASTEXITCODE) { throw 'Installer tests failed to compile' }
& "$tmp\Test.exe" $tmp
if ($LASTEXITCODE) { throw 'Installer regression' }
