[CmdletBinding()]
param(
    [switch]$Sync,
    [switch]$KeepScriptUI,
    [string]$SyncFolder = 'D:\YandexDisk\Antigravity-Projects\_sync\scripts\ae-panels\TakeSwitcher'
)
$ErrorActionPreference = 'Stop'
$id = 'com.nasaat.takes.panel'
$legacyId = 'com.nasaat.mosaic.takes.panel'
$source = Join-Path $PSScriptRoot 'extension'
if (-not (Test-Path -LiteralPath $source -PathType Container)) {
    $source = Join-Path (Split-Path -Parent $PSScriptRoot) 'build\takes'
}
$files = @('CSXS\manifest.xml','host.jsx','index.html','ui.js','style.css','icons.js','LICENSE.txt')
$cepRoot = Join-Path $env:APPDATA 'Adobe\CEP\extensions'
$dest = Join-Path $cepRoot $id
$legacyDest = Join-Path $cepRoot $legacyId
$archive = Join-Path $env:LOCALAPPDATA 'Nasaat\TakeSwitcher\Backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'

function Assert-TakeBundle([string]$Root, [string]$ExpectedId = $id) {
    $xml = Join-Path $Root 'CSXS\manifest.xml'
    if (-not (Test-Path -LiteralPath $xml)) { throw "Missing $xml. Build the extension first." }
    $manifest = [xml][IO.File]::ReadAllText($xml)
    if ($manifest.ExtensionManifest.ExtensionList.Extension.Id -ne $ExpectedId) { throw "Different extension in $Root" }
}
function Test-TakeBundle([string]$Target) {
    foreach ($rel in $files) {
        $path = Join-Path $Target $rel
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return $false }
        if ((Get-FileHash -LiteralPath $path).Hash -ne (Get-FileHash -LiteralPath (Join-Path $source $rel)).Hash) { return $false }
    }
    return $true
}
function Copy-TakeBundle([string]$Target) {
    [void][IO.Directory]::CreateDirectory((Join-Path $Target 'CSXS'))
    foreach ($rel in $files) {
        Copy-Item -LiteralPath (Join-Path $source $rel) -Destination (Join-Path $Target $rel) -Force
    }
    if (-not (Test-TakeBundle $Target)) { throw "Verification failed in $Target" }
}

Assert-TakeBundle $source
if ($Sync) {
    $mirror = Join-Path $SyncFolder 'extension'
    if ([IO.Path]::GetFullPath($mirror) -eq [IO.Path]::GetFullPath($source)) { throw 'Use -Sync only from the repository.' }
    Copy-TakeBundle $mirror
    Copy-Item -LiteralPath $PSCommandPath -Destination (Join-Path $SyncFolder 'Install-TakeSwitcher.ps1') -Force
    $legacySync = Join-Path (Split-Path -Parent $SyncFolder) 'MosaicTakeSwitcher'
    if (Test-Path -LiteralPath $legacySync -PathType Container) {
        Remove-Item -LiteralPath $legacySync -Recurse -Force
        Write-Output "Removed legacy sync folder: $legacySync"
    }
}

$engine = Join-Path $env:ProgramFiles 'Adobe\Adobe After Effects 2027\Support Files\CEPHtmlEngine\CEPHtmlEngine.exe'
if (-not (Test-Path -LiteralPath $engine)) { throw 'AE 2027 CEP runtime not found.' }
$major = (Get-Item -LiteralPath $engine).VersionInfo.ProductMajorPart
$debug = Get-ItemPropertyValue -Path "HKCU:\Software\Adobe\CSXS.$major" -Name PlayerDebugMode -ErrorAction SilentlyContinue
if ("$debug" -ne '1') { throw 'This local CEP build requires existing unsigned-extension support. No system settings changed.' }

if (Test-TakeBundle $dest) {
    Write-Output "Current: $dest"
} else {
    $stage = Join-Path $env:APPDATA "Adobe\CEP\stage-TakeSwitcher-$stamp"
    Copy-TakeBundle $stage
    [void][IO.Directory]::CreateDirectory($cepRoot)
    $backup = Join-Path $archive "$stamp-CEP"
    if (Test-Path -LiteralPath $dest) {
        Assert-TakeBundle $dest
        [void][IO.Directory]::CreateDirectory($archive)
        Move-Item -LiteralPath $dest -Destination $backup
    }
    try { Move-Item -LiteralPath $stage -Destination $dest }
    catch {
        if ((Test-Path -LiteralPath $backup) -and -not (Test-Path -LiteralPath $dest)) {
            Move-Item -LiteralPath $backup -Destination $dest
        }
        throw
    }
    Write-Output "Installed: $dest"
}
if (-not (Test-TakeBundle $dest)) { throw 'Installed bundle did not verify.' }

# Archive previous Mosaic-named CEP bundle so Window > Extensions shows only Take Switcher.
if (Test-Path -LiteralPath $legacyDest -PathType Container) {
    Assert-TakeBundle $legacyDest $legacyId
    [void][IO.Directory]::CreateDirectory($archive)
    Move-Item -LiteralPath $legacyDest -Destination (Join-Path $archive "$stamp-legacy-CEP")
    Write-Output "Archived previous panel: $legacyId"
}

$oldScript = Join-Path $env:APPDATA 'Adobe\After Effects\27.0\Scripts\ScriptUI Panels\Mosaic_TakeSwitcher.jsx'
if (-not $KeepScriptUI -and (Test-Path -LiteralPath $oldScript -PathType Leaf)) {
    [void][IO.Directory]::CreateDirectory($archive)
    Move-Item -LiteralPath $oldScript -Destination (Join-Path $archive "$stamp-Mosaic_TakeSwitcher.jsx")
    Write-Output "Previous ScriptUI panel archived in $archive"
}
Write-Output 'After Effects 2027 > Window > Extensions > Take Switcher'
