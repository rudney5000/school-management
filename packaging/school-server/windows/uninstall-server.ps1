#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Removes the EcoLinga server's services from this PC, never its data.

.DESCRIPTION
  Stops and removes the two services and the firewall rule. The data folder
  (database, files, backups, the server's token) stays where it is, as a
  reinstall must not lose it (ADR-010 D10). With -RemoveProgram, the program
  folder goes too.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\uninstall-server.ps1
#>
[CmdletBinding()]
param(
  [switch]$RemoveProgram,
  [string]$InstallDir = (Join-Path $env:ProgramFiles 'EcoLinga\Server'),
  [string]$DataDir = (Join-Path $env:ProgramData 'EcoLinga')
)

$ErrorActionPreference = 'Stop'

function Remove-EcoLingaService([string]$Name, [scriptblock]$Unregister) {
  if (-not (Get-Service -Name $Name -ErrorAction SilentlyContinue)) {
    Write-Host "    $Name : absent"
    return
  }
  Stop-Service -Name $Name -Force
  & $Unregister
  if ($LASTEXITCODE -ne 0) { & sc.exe delete $Name | Out-Null }
  Write-Host "    OK  $Name retiré" -ForegroundColor Green
}

Write-Host '==> Services'
# The API first: it depends on the database.
Remove-EcoLingaService 'EcoLingaServer' {
  $wrapper = Join-Path $InstallDir 'winsw\EcoLingaServer.exe'
  if (Test-Path $wrapper) { & $wrapper uninstall } else { & sc.exe delete EcoLingaServer }
}
Remove-EcoLingaService 'EcoLingaDatabase' {
  $pgCtl = Join-Path $InstallDir 'pgsql\bin\pg_ctl.exe'
  if (Test-Path $pgCtl) { & $pgCtl unregister -N EcoLingaDatabase } else { & sc.exe delete EcoLingaDatabase }
}

Write-Host '==> Pare-feu'
Get-NetFirewallRule -DisplayName 'EcoLinga Server' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host '    OK  Règle retirée' -ForegroundColor Green

if ($RemoveProgram) {
  Write-Host '==> Programme'
  if ($PSScriptRoot.TrimEnd('\') -eq $InstallDir.TrimEnd('\')) {
    Write-Host "    Ce script tourne depuis $InstallDir : supprimez ce dossier à la main une fois fermé."
  } elseif (Test-Path $InstallDir) {
    Remove-Item -Recurse -Force $InstallDir
    Write-Host "    OK  $InstallDir supprimé" -ForegroundColor Green
  }
}

Write-Host ''
Write-Host "Les données de l'école restent dans $DataDir (base, fichiers, sauvegardes, jeton du serveur)."
Write-Host 'Réinstaller les retrouve. Pour repartir de zéro, supprimez ce dossier vous-même, après une sauvegarde.'
