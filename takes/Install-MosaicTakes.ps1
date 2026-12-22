[CmdletBinding()]
param(
    [switch]$Sync,
    [switch]$KeepScriptUI,
    [string]$SyncFolder = 'D:\YandexDisk\Antigravity-Projects\_sync\scripts\ae-panels\MosaicTakeSwitcher'
)
$ErrorActionPreference = 'Stop'
$id = 'com.nasaat.mosaic.takes.panel'
$source = Join-Path $PSScriptRoot 'extension'
if (-not (Test-Path -LiteralPath $source -PathType Container)) {
    $source = Join-Path (Split-Path -Parent $PSScriptRoot) 'build\takes'
}
$files = @('CSXS\manifest.xml','host.jsx','index.html','ui.js','style.css','icons.js','LICENSE.txt')
$dest = Join-Path $env:APPDATA "Adobe\CEP\extensions\$id"
$archive = Join-Path $env:LOCALAPPDATA 'Nasaat\MosaicTakeSwitcher\Backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
function Assert-TakeBundle([string]$Root) {
    $xml = Join-Path $Root 'CSXS\manifest.xml'
    if (-not (Test-Path -LiteralPath $xml)) { throw "Missing $xml. Build the extension first." }
    $manifest = [xml][IO.File]::ReadAllText($xml)
    if ($manifest.ExtensionManifest.ExtensionList.Extension.Id -ne $id) { throw "Different extension in $Root" }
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
    Copy-Item -LiteralPath $PSCommandPath -Destination (Join-Path $SyncFolder 'Install-MosaicTakes.ps1') -Force
}
$engine = Join-Path $env:ProgramFiles 'Adobe\Adobe After Effects 2027\Support Files\CEPHtmlEngine\CEPHtmlEngine.exe'
if (-not (Test-Path -LiteralPath $engine)) { throw 'AE 2027 CEP runtime not found.' }
$major = (Get-Item -LiteralPath $engine).VersionInfo.ProductMajorPart
$debug = Get-ItemPropertyValue -Path "HKCU:\Software\Adobe\CSXS.$major" -Name PlayerDebugMode -ErrorAction SilentlyContinue
if ("$debug" -ne '1') { throw 'This local CEP build requires existing unsigned-extension support. No system settings changed.' }

if (Test-TakeBundle $dest) {
    Write-Output "Current: $dest"
} else {
    $stage = Join-Path $env:APPDATA "Adobe\CEP\stage-MosaicTakes-$stamp"
    Copy-TakeBundle $stage
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dest))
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
$old = Join-Path $env:APPDATA 'Adobe\After Effects\27.0\Scripts\ScriptUI Panels\Mosaic_TakeSwitcher.jsx'
if (-not $KeepScriptUI -and (Test-Path -LiteralPath $old -PathType Leaf)) {
    if ((Get-FileHash -LiteralPath $old).Hash -eq 'D9EC30946593198E6BF69B85FC963ADA55CC4FBEC7D121B25B932809AD030827') {
        [void][IO.Directory]::CreateDirectory($archive)
        Move-Item -LiteralPath $old -Destination (Join-Path $archive "$stamp-Mosaic_TakeSwitcher.jsx")
        Write-Output "Previous ScriptUI panel archived in $archive"
    } else { Write-Warning 'Custom ScriptUI panel left in place.' }
}
Write-Output 'After Effects 2027 > Window > Extensions > Mosaic Take Switcher'
