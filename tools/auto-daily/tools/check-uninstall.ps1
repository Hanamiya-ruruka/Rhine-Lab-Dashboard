# Exercise the actual selector and identity recheck with an isolated mock inventory.
# No registry, process, backup directory or user data is accessed.
$ErrorActionPreference = 'Stop'
$watchPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'auto_daily.py'
$fixtures = @(
    'pythonw.exe "{0}" --watch'
    '"C:\Program Files\Python\python.exe" -B "{0}" --watch'
    'pyw.exe -3 -B "{0}" --watch'
    'py.exe -3.13 "{0}" --watch'
    'python.exe "{0}" --watch'
    'python.exe "{0}.other" --watch'
    'python.exe "{0}" --doctor'
    'python.exe "{0}" --watch-other'
    'otherpython.exe "{0}" --watch'
    'py -3.13-64 -u "{0}" --watch'
)
$inventory = for ($i = 0; $i -lt $fixtures.Count; $i++) {
    [pscustomobject]@{ProcessId = $i+1; CreationDate = 1; CommandLine = $fixtures[$i] -f $watchPath}
}
$stopped = [Collections.Generic.List[int]]::new()
function Get-Item { param($LiteralPath, $ErrorAction) return $null }
function Remove-ItemProperty { throw 'Unexpected registry write' }
function New-Item { param($Path, $ItemType) [pscustomobject]@{FullName = 'mock-backup'} }
function Test-Path { param($LiteralPath, $PathType) return $false }
function Copy-Item { throw 'Unexpected file access' }
function Get-CimInstance {
    param($ClassName, $Filter)
    if ($Filter -match '^ProcessId=(\d+)$') {
        $item = $inventory[[int]$Matches[1]-1].PSObject.Copy()
        if ($item.ProcessId -eq 5) { $item.CreationDate = 2 }
        return $item
    }
    foreach ($name in 'python.exe','pythonw.exe','py.exe','pyw.exe') {
        if (!$Filter.Contains("Name='$name'")) { throw "Missing executable $name" }
    }
    return $inventory
}
function Stop-Process { param($Id) $stopped.Add($Id) }
& "$PSScriptRoot\uninstall-startup.ps1" -StopWatcher -Confirm:$false | Out-Null
if (($stopped -join ',') -ne '1,2,3,4,10') { throw "Unexpected mock stop list $stopped" }
Write-Output 'PASS mocked uninstall including launcher flags, exact script, watch mode and PID reuse'
