[CmdletBinding(SupportsShouldProcess = $true)]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ExtensionId = 'jcbpccjmecidomgfklfebhfdobekagpk'

$targets = @(
  [pscustomobject]@{ Name = 'Chrome (HKCU)'; Key = 'HKCU:\Software\Policies\Google\Chrome\ExtensionInstallForcelist' },
  [pscustomobject]@{ Name = 'Chrome (HKLM)'; Key = 'HKLM:\Software\Policies\Google\Chrome\ExtensionInstallForcelist' },
  [pscustomobject]@{ Name = 'Edge (HKCU)';   Key = 'HKCU:\Software\Policies\Microsoft\Edge\ExtensionInstallForcelist' },
  [pscustomobject]@{ Name = 'Edge (HKLM)';   Key = 'HKLM:\Software\Policies\Microsoft\Edge\ExtensionInstallForcelist' }
)

Write-Host 'Zakupki Capture - policy uninstall'
Write-Host "Extension ID : $ExtensionId"
Write-Host ''

$removed = @()

foreach ($t in $targets) {
  if (-not (Test-Path -LiteralPath $t.Key)) {
    Write-Host "[$($t.Name)] Key not present: $($t.Key)"
    continue
  }

  $item = Get-Item -LiteralPath $t.Key
  $props = @($item.Property)
  $matches = @()
  foreach ($p in $props) {
    try {
      $v = (Get-ItemProperty -LiteralPath $t.Key -Name $p).$p
    } catch {
      continue
    }
    if ([string]$v -like "$ExtensionId*") {
      $matches += [pscustomobject]@{ Name = [string]$p; Value = [string]$v }
    }
  }

  if ($matches.Count -eq 0) {
    Write-Host "[$($t.Name)] No matching value in: $($t.Key)"
    continue
  }

  foreach ($m in $matches) {
    $action = "Remove value '$($m.Name)' = '$($m.Value)'"
    Write-Host "[$($t.Name)] $action"
    if ($PSCmdlet.ShouldProcess($t.Key, $action)) {
      Remove-ItemProperty -Path $t.Key -Name $m.Name -ErrorAction Stop
      Write-Host "[$($t.Name)] Removed."
      $removed += [pscustomobject]@{ Browser = $t.Name; Key = $t.Key; Name = $m.Name; Value = $m.Value; Status = 'removed' }
    } else {
      $removed += [pscustomobject]@{ Browser = $t.Name; Key = $t.Key; Name = $m.Name; Value = $m.Value; Status = 'skipped (WhatIf/Confirm)' }
    }
  }
}

Write-Host ''
Write-Host 'Summary:'
if ($removed.Count -eq 0) {
  Write-Host '- Nothing to remove.'
} else {
  foreach ($r in $removed) {
    Write-Host ("- {0}: {1}\{2} = {3} [{4}]" -f $r.Browser, $r.Key, $r.Name, $r.Value, $r.Status)
  }
}
Write-Host ''
Write-Host 'Перезапусти Chrome/Edge, чтобы политика перестала применяться.'