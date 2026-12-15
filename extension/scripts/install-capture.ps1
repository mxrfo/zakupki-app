[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$Code = '',
  [switch]$Machine,
  [ValidateSet('Chrome', 'Edge', 'Both')]
  [string]$Browser = 'Both',
  [switch]$OpenInstallPage
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ExtensionId = 'jcbpccjmecidomgfklfebhfdobekagpk'
$UpdateUrl = 'https://zakupki-proxy.artemgvardin1.workers.dev/extension/update.xml'
$InstallPageBase = 'https://zakupki-proxy.artemgvardin1.workers.dev/extension'
$PolicyValue = "$ExtensionId;$UpdateUrl"

if ($Code -ne '' -and $Code -notmatch '^[A-Z2-9]{8}$') {
  throw "Invalid -Code '$Code'. Expected 8 chars from A-Z2-9 (no 0,1,O,I) or empty."
}

$hive = if ($Machine) { 'HKLM:' } else { 'HKCU:' }
$scopeLabel = if ($Machine) { 'HKLM (all users, admin required)' } else { 'HKCU (current user, no admin required)' }

$targets = @()
if ($Browser -eq 'Chrome' -or $Browser -eq 'Both') {
  $targets += [pscustomobject]@{
    Name = 'Chrome'
    Key  = "$hive\Software\Policies\Google\Chrome\ExtensionInstallForcelist"
  }
}
if ($Browser -eq 'Edge' -or $Browser -eq 'Both') {
  $targets += [pscustomobject]@{
    Name = 'Edge'
    Key  = "$hive\Software\Policies\Microsoft\Edge\ExtensionInstallForcelist"
  }
}

function Get-NextForceIndex {
  param([string]$KeyPath)
  if (-not (Test-Path -LiteralPath $KeyPath)) { return '1' }
  $props = @(Get-Item -LiteralPath $KeyPath | Select-Object -ExpandProperty Property)
  $nums = @()
  foreach ($p in $props) {
    $n = 0
    if ([int]::TryParse([string]$p, [ref]$n)) { $nums += $n }
  }
  if ($nums.Count -eq 0) { return '1' }
  return [string](([int]($nums | Measure-Object -Maximum).Maximum) + 1)
}

function Find-ExistingValueName {
  param([string]$KeyPath, [string]$Prefix)
  if (-not (Test-Path -LiteralPath $KeyPath)) { return $null }
  $item = Get-Item -LiteralPath $KeyPath
  foreach ($p in @($item.Property)) {
    try {
      $v = (Get-ItemProperty -LiteralPath $KeyPath -Name $p).$p
    } catch {
      continue
    }
    if ([string]$v -like "$Prefix*") { return [string]$p }
  }
  return $null
}

Write-Host 'Zakupki Capture - policy install'
Write-Host "Extension ID : $ExtensionId"
Write-Host "Update URL   : $UpdateUrl"
Write-Host "Scope        : $scopeLabel"
Write-Host "Browsers     : $Browser"
if ($Code -ne '') { Write-Host "Pairing code : $Code" } else { Write-Host 'Pairing code : (none)' }
Write-Host ''

$results = @()

foreach ($t in $targets) {
  $existingName = Find-ExistingValueName -KeyPath $t.Key -Prefix $ExtensionId
  if ($existingName) {
    $action = "Set existing value '$existingName' to '$PolicyValue'"
    $name = $existingName
  } else {
    $name = Get-NextForceIndex -KeyPath $t.Key
    $action = "Create value '$name' = '$PolicyValue'"
  }

  Write-Host "[$($t.Name)] Key: $($t.Key)"
  Write-Host "[$($t.Name)] $action"

  if ($PSCmdlet.ShouldProcess($t.Key, $action)) {
    if (-not (Test-Path -LiteralPath $t.Key)) {
      New-Item -Path $t.Key -Force | Out-Null
      Write-Host "[$($t.Name)] Created registry key."
    }
    New-ItemProperty -Path $t.Key -Name $name -PropertyType String -Value $PolicyValue -Force | Out-Null
    Write-Host "[$($t.Name)] Written."
    $results += [pscustomobject]@{ Browser = $t.Name; Key = $t.Key; Name = $name; Value = $PolicyValue; Status = 'written' }
  } else {
    $results += [pscustomobject]@{ Browser = $t.Name; Key = $t.Key; Name = $name; Value = $PolicyValue; Status = 'skipped (WhatIf/Confirm)' }
  }
  Write-Host ''
}

Write-Host 'Summary:'
foreach ($r in $results) {
  Write-Host ("- {0}: {1}\{2} = {3} [{4}]" -f $r.Browser, $r.Key, $r.Name, $r.Value, $r.Status)
}
Write-Host ''
Write-Host 'Перезапусти Chrome/Edge, чтобы политика применилась.'
Write-Host 'Hotkey and pairing code are NOT set by policy. Open the install page to save the code; configure hotkey in chrome://extensions/shortcuts if needed.'

if ($OpenInstallPage) {
  $url = $InstallPageBase
  if ($Code -ne '') { $url = "$InstallPageBase?code=$Code" }
  if ($PSCmdlet.ShouldProcess($url, 'Open install page')) {
    Start-Process $url | Out-Null
    Write-Host "Opened: $url"
  } else {
    Write-Host "Would open: $url"
  }
}
