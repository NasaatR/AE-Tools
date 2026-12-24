[CmdletBinding()]
param(
    [ValidateSet('Auto','User','Machine')] [string]$Scope = 'Auto',
    [switch]$Sync,
    [string]$SyncFolder = 'D:\YandexDisk\Antigravity-Projects\_sync\scripts\ae-panels'
)
$ErrorActionPreference = 'Stop'
$name = 'TakeSwitcher.jsx'
$source = Join-Path $PSScriptRoot $name
$root = Join-Path $env:ProgramFiles 'Adobe\Adobe After Effects 2027\Support Files'
$machine = Join-Path $root 'Scripts\ScriptUI Panels'
$user = Join-Path $env:APPDATA 'Adobe\After Effects\27.0\Scripts\ScriptUI Panels'
if (-not (Test-Path -LiteralPath (Join-Path $root 'AfterFX.exe') -PathType Leaf)) { throw "AE 2027 not found in $root" }

function Copy-VerifiedPanelFile([string]$File, [string]$Folder) {
    $target = Join-Path $Folder ([IO.Path]::GetFileName($File))
    $hash = (Get-FileHash -LiteralPath $File).Hash
    [void][IO.Directory]::CreateDirectory($Folder)
    if ((Test-Path -LiteralPath $target) -and (Get-FileHash -LiteralPath $target).Hash -eq $hash) {
        Write-Output "Current: $target"
        return
    }
    $temp = Join-Path $Folder ([IO.Path]::GetRandomFileName())
    try {
        [IO.File]::Copy($File, $temp)
        if ((Get-FileHash -LiteralPath $temp).Hash -ne $hash) { throw 'Copy verification failed.' }
        if ([IO.File]::Exists($target)) {
            $backup = Join-Path $env:TEMP ("TakeSwitcher-" + [guid]::NewGuid().ToString() + ".bak")
            [IO.File]::Copy($target, $backup)
            [IO.File]::Replace($temp, $target, [System.Management.Automation.Language.NullString]::Value)
        } else { [IO.File]::Move($temp, $target) }
        if ((Get-FileHash -LiteralPath $target).Hash -ne $hash) { throw 'Installed file mismatch.' }
        Write-Output "Installed: $target"
    } finally { if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) } }
}

if ($Sync) {
    Copy-VerifiedPanelFile $source $SyncFolder
    Copy-VerifiedPanelFile $PSCommandPath $SyncFolder
    $legacySync = Join-Path $SyncFolder 'Mosaic_TakeSwitcher.jsx'
    if (Test-Path -LiteralPath $legacySync -PathType Leaf) { Remove-Item -LiteralPath $legacySync -Force }
}
$hasUser = Test-Path -LiteralPath (Join-Path $user $name)
$hasMachine = Test-Path -LiteralPath (Join-Path $machine $name)
if ($hasUser -and $hasMachine) { throw 'Duplicate panel in both scopes. Keep one installation.' }
if ($Scope -eq 'Auto' -and $hasUser) { $Scope = 'User' }
if (($Scope -eq 'Machine' -and $hasUser) -or ($Scope -eq 'User' -and $hasMachine)) {
    throw 'Panel already installed in the other scope. Use Auto to update without duplicates.'
}
if ($Scope -ne 'User') {
    try { Copy-VerifiedPanelFile $source $machine; return }
    catch {
        if ($Scope -eq 'Machine' -or $hasMachine -or $_.Exception.GetBaseException() -isnot [UnauthorizedAccessException]) { throw }
        Write-Output 'Program Files is read-only. Using the AE 27.0 user folder.'
    }
}
Copy-VerifiedPanelFile $source $user
