[CmdletBinding()]
param([Parameter(Mandatory)][string]$SignTool,
      [Parameter(Mandatory)][string]$Certificate,
      [string]$Nsis = "${env:ProgramFiles(x86)}\NSIS\makensis.exe")
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot/..").Path
Push-Location $root
try {
  if (!(Test-Path $Nsis)) { throw 'NSIS 3 is required for the installer build.' }
  if (!$env:AETOOLS_CERT_PASSWORD) { throw 'Supply AETOOLS_CERT_PASSWORD through the signing environment.' }
  $pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
  $version = ($pkg.version -replace '\.0$', '')
  $out = Join-Path $root 'build'
  $zxp = Join-Path $out "AE-Tools-$version.zxp"
  $signed = Join-Path $out 'signed'
  if ((Test-Path $zxp) -or (Test-Path $signed)) { throw 'Signed output exists. Use a clean build directory.' }
  & $SignTool -sign "$out/panel" $zxp $Certificate $env:AETOOLS_CERT_PASSWORD
  if ($LASTEXITCODE -ne 0 -or !(Test-Path $zxp)) { throw 'Adobe ZXP signing failed.' }
  & $SignTool -verify $zxp -certinfo
  if ($LASTEXITCODE -ne 0) { throw 'Adobe ZXP verification failed.' }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($zxp, $signed)
  $panelRoot = (Resolve-Path "$out/panel").Path
  $panelFiles = @(Get-ChildItem $panelRoot -Recurse -File -Force)
  $signedFiles = @(Get-ChildItem $signed -Recurse -File -Force)
  if ($signedFiles.Count -ne ($panelFiles.Count + 2)) { throw "Unexpected signed entry count: $($signedFiles.Count)." }
  foreach ($f in $panelFiles) {
    $relative = [IO.Path]::GetRelativePath($panelRoot, $f.FullName)
    if ((Get-FileHash $f.FullName).Hash -ne (Get-FileHash (Join-Path $signed $relative)).Hash) { throw "Changed package entry: $relative" }
  }
  node -e "const b=require('./tools/build'); b.checkES3(require('fs').readFileSync('build/signed/host.jsx','utf8'),'signed/host.jsx')"
  if ($LASTEXITCODE -ne 0) { throw 'Packaged host syntax check failed.' }
  & $Nsis /V2 "/DVERSION=$version" installer/setup.nsi
  if ($LASTEXITCODE -ne 0 -or !(Test-Path (Join-Path $out "AE-Tools-$version-Setup.exe"))) { throw 'NSIS build failed.' }
} finally { Pop-Location }
