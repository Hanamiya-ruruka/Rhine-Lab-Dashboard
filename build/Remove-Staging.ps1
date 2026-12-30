# Only remove the single GUID directory created by a packaging script.
param([Parameter(Mandatory)][string]$Path)
$full = [IO.Path]::GetFullPath($Path)
$temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\','/')
if ([IO.Path]::GetDirectoryName($full) -ne $temp -or
    [IO.Path]::GetFileName($full) -notmatch '^rhine-(package|test|worker)-[a-f0-9]{32}$') {
    Write-Warning "Unexpected staging path, skipped cleanup: $full"
    return
}
foreach ($delay in 0,100,250,500,1000) {
    if ($delay) { Start-Sleep -Milliseconds $delay }
    try {
        if (![IO.Directory]::Exists($full)) { return }
        if ([IO.File]::GetAttributes($full) -band [IO.FileAttributes]::ReparsePoint) {
            Write-Warning "Staging directory replaced by a link, skipped cleanup: $full"
            return
        }
        Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction Stop
        return
    } catch {
        if ($delay -eq 1000) { Write-Warning "Could not remove staging directory $full ($($_.Exception.Message))" }
    }
}
