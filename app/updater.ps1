param(
  [string]$InstallDir = $PSScriptRoot,
  [switch]$Relaunch
)

$ErrorActionPreference = 'Stop'
$InstallDir = $InstallDir.TrimEnd('\', '/')
$versionFile = Join-Path $InstallDir 'version.txt'
$currentVersion = if (Test-Path $versionFile) { (Get-Content $versionFile -Raw).Trim() } else { '0.0.0' }

function Compare-SemVer([string]$a, [string]$b) {
  $pa = ($a -replace '^v', '').Split('.') | ForEach-Object { [int]($_ -replace '[^0-9]', '') }
  $pb = ($b -replace '^v', '').Split('.') | ForEach-Object { [int]($_ -replace '[^0-9]', '') }
  for ($i = 0; $i -lt 3; $i++) {
    $va = if ($i -lt $pa.Count) { $pa[$i] } else { 0 }
    $vb = if ($i -lt $pb.Count) { $pb[$i] } else { 0 }
    if ($va -lt $vb) { return -1 }
    if ($va -gt $vb) { return 1 }
  }
  return 0
}

Write-Host "Browzira Updater: current version = $currentVersion"
$release = Invoke-RestMethod -Uri 'https://api.github.com/repos/portallcomua/Browzira/releases/latest' -Headers @{
  'User-Agent' = 'Browzira-Updater/1.2'
  'Accept'     = 'application/vnd.github+json'
} -TimeoutSec 15

$asset = $release.assets | Where-Object { $_.name -like '*.zip' } | Select-Object -First 1
if (!$asset) { throw 'No Windows portable ZIP asset found in latest GitHub release.' }

$remoteVer = if ($release.tag_name -match '^v?(\d+\.\d+\.\d+)') {
  $Matches[1]
} elseif ($release.name -match '(\d+\.\d+\.\d+)') {
  $Matches[1]
} else {
  '0.0.0'
}

if ((Compare-SemVer $currentVersion $remoteVer) -ge 0 -and $remoteVer -ne '0.0.0') {
  Write-Host "Browzira is already up to date ($currentVersion)."
  if ($Relaunch) { Start-Process -FilePath (Join-Path $InstallDir 'Browzira.exe') -WorkingDirectory $InstallDir }
  exit 0
}

Write-Host "Downloading Browzira $remoteVer from $($asset.browser_download_url)..."
$tempRoot = Join-Path $env:TEMP "BrowziraUpdate_$remoteVer"
if (Test-Path $tempRoot) { Remove-Item $tempRoot -Recurse -Force }
New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null

$zipPath = Join-Path $tempRoot 'Browzira-Update.zip'
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -UseBasicParsing -TimeoutSec 300

$stageDir = Join-Path $tempRoot 'extracted'
Expand-Archive -Path $zipPath -DestinationPath $stageDir -Force
if (!(Test-Path (Join-Path $stageDir 'Browzira.exe'))) {
  throw 'Downloaded update archive does not contain Browzira.exe.'
}

# Wait briefly for any running Browzira processes to close before swapping binaries.
for ($wait = 0; $wait -lt 15; $wait++) {
  $running = Get-Process -Name 'Browzira', 'BrowziraCEF' -ErrorAction SilentlyContinue
  if (!$running) { break }
  if ($wait -eq 0) { Write-Host 'Waiting for Browzira to close before applying update...' }
  Start-Sleep -Seconds 1
}
Get-Process -Name 'BrowziraCEF', 'Browzira' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# Copy updated files while preserving user's portable Profile directory.
Get-ChildItem -Path $stageDir | Where-Object { $_.Name -notin @('Profile', 'Browzira.log') } | ForEach-Object {
  $dest = Join-Path $InstallDir $_.Name
  Copy-Item -Path $_.FullName -Destination $dest -Recurse -Force
}

Write-Host "Browzira updated successfully to $remoteVer (Profile preserved)."
Remove-Item $tempRoot -Recurse -Force -ErrorAction SilentlyContinue

if ($Relaunch) {
  Start-Process -FilePath (Join-Path $InstallDir 'Browzira.exe') -WorkingDirectory $InstallDir
}
