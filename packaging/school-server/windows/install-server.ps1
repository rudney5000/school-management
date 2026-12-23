#Requires -Version 5.1
#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Makes this PC its campus's EcoLinga server (ADR-015).

.DESCRIPTION
  Copies the server to Program Files, keeps its data in ProgramData, sets up
  PostgreSQL and the API as two Windows services, activates the server with
  the cloud and loads the campus's data.

  Safe to run again: each step checks what is already done, so after a
  failure the same command resumes where it stopped. Run again with
  -Address after the PC's address changed.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install-server.ps1 -CloudUrl https://api.ecolinga.example -Code K7QM4-XPA2N
#>
[CmdletBinding()]
param(
  # The cloud's API, as the activation code was made on.
  [Parameter(Mandatory = $true)][string]$CloudUrl,
  # One-time activation code; not needed once this PC is activated.
  [string]$Code,
  # The address the other workstations reach this PC at; found when not given.
  [string]$Address,
  [int]$ApiPort = 3000,
  # Not 5432, so as not to clash with a PostgreSQL already on the PC.
  [int]$DbPort = 5433,
  [string]$InstallDir = (Join-Path $env:ProgramFiles 'EcoLinga\Server'),
  [string]$DataDir = (Join-Path $env:ProgramData 'EcoLinga')
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$DbService = 'EcoLingaDatabase'
$ApiService = 'EcoLingaServer'
$FirewallRule = 'EcoLinga Server'
# Well-known SIDs: account names are translated on a French Windows.
$SidAdmins = '*S-1-5-32-544'
$SidSystem = '*S-1-5-18'
$SidNetworkService = '*S-1-5-20'
# The services' account, which the service manager accepts in every language.
$ServiceAccount = 'NT AUTHORITY\NetworkService'

$EnvFile = Join-Path $DataDir 'server.env'
$IdentityFile = Join-Path $DataDir 'server-identity.json'
$DbDir = Join-Path $DataDir 'db'

function Write-Step([string]$Text) {
  Write-Host ''
  Write-Host "==> $Text" -ForegroundColor Cyan
}

function Write-Done([string]$Text) { Write-Host "    OK  $Text" -ForegroundColor Green }
function Write-Note([string]$Text) { Write-Host "    $Text" }
function Write-Warn([string]$Text) { Write-Host "    ATTENTION : $Text" -ForegroundColor Yellow }

# Runs a program and fails on a non-zero exit code, which PowerShell ignores.
function Invoke-Native([string]$What, [string]$File, [string[]]$Arguments) {
  & $File @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$What a échoué (code $LASTEXITCODE)." }
}

# A UTF-8 file without BOM: Node and PostgreSQL would read a BOM as text.
function Write-TextFile([string]$Path, [string]$Text) {
  [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

function New-Secret([int]$Bytes) {
  $buffer = New-Object byte[] $Bytes
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($buffer) } finally { $rng.Dispose() }
  return -join ($buffer | ForEach-Object { $_.ToString('x2') })
}

function Read-EnvFile([string]$Path) {
  $values = @{}
  if (Test-Path $Path) {
    foreach ($line in [System.IO.File]::ReadAllLines($Path)) {
      if ($line -match '^\s*([A-Z0-9_]+)=(.*)$') { $values[$Matches[1]] = $Matches[2] }
    }
  }
  return $values
}

function Test-ServiceExists([string]$Name) {
  return [bool](Get-Service -Name $Name -ErrorAction SilentlyContinue)
}

# Runs a service under NetworkService, restarted after a crash, and describes it.
function Set-ServiceDefaults([string]$Name, [string]$DisplayName, [string]$Description) {
  $service = Get-CimInstance Win32_Service -Filter "Name='$Name'"
  $result = Invoke-CimMethod -InputObject $service -MethodName Change -Arguments @{
    DisplayName = $DisplayName
    StartName = $ServiceAccount
    StartPassword = ''
  }
  if ($result.ReturnValue -ne 0) {
    throw "Impossible de régler le service $Name (code $($result.ReturnValue))."
  }
  Invoke-Native "La description du service $Name" 'sc.exe' @('description', $Name, $Description) | Out-Null
  Invoke-Native "La relance du service $Name" 'sc.exe' @(
    'failure', $Name, 'reset=', '86400', 'actions=', 'restart/5000/restart/15000/restart/60000'
  ) | Out-Null
}

# The address the other workstations reach this PC at: an adapter that is up,
# has a gateway (the school's box) and is a real network card, not a VM's or a
# VPN's. A VPN's tunnel (Happ, Xray, Wintun, WireGuard...) also gets a gateway
# and an address, but nobody else on the network can reach it.
function Find-SchoolAddress {
  $virtual = '^(vEthernet|VirtualBox|VMware|Hyper-V|Tailscale|ZeroTier|WireGuard|OpenVPN|Outline|TAP|Npcap|Wintun|Xray|Happ|V2Ray|Clash|sing-box|Nekoray|Proton|NordLynx|Cisco AnyConnect|Fortinet|Check Point)'
  $candidates = @(Get-NetIPConfiguration |
      Where-Object {
        $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' -and
        $_.InterfaceAlias -notmatch $virtual -and $_.NetAdapter.InterfaceDescription -notmatch $virtual
      })
  # Windows knows which adapters are real hardware: prefer them, and fall back
  # on the name filter alone if a driver does not say.
  $physical = @($candidates | Where-Object { $_.NetAdapter.HardwareInterface })
  if ($physical.Count -gt 0) { $candidates = $physical }
  $found = @($candidates |
      ForEach-Object { $_.IPv4Address.IPAddress } |
      Where-Object { $_ -and $_ -notlike '169.254.*' })
  if ($found.Count -eq 0) {
    throw "Aucune adresse réseau trouvée. Branchez le PC à la box de l'école, ou donnez-la avec -Address 192.168.1.10."
  }
  if ($found.Count -gt 1) {
    Write-Warn "Plusieurs adresses : $($found -join ', '). Celle retenue : $($found[0]). Une autre ? Relancez avec -Address."
  }
  return $found[0]
}

function Wait-Until([string]$What, [int]$Seconds, [scriptblock]$Ready) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    if (& $Ready) { return }
    Start-Sleep -Seconds 2
  }
  throw "$What ne répond pas après $Seconds secondes. Voir les journaux dans $DataDir\logs et $DbDir\log."
}

function Invoke-Psql([string]$Database, [string]$Sql) {
  $output = & (Join-Path $InstallDir 'pgsql\bin\psql.exe') -h 127.0.0.1 -p $DbPort -U ecolinga -d $Database -tAc $Sql
  if ($LASTEXITCODE -ne 0) { throw "La requête à la base a échoué (code $LASTEXITCODE)." }
  return "$output".Trim()
}

function Assert-PortFree([int]$Port, [string]$What) {
  $taken = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  if ($taken) {
    $process = Get-Process -Id $taken[0].OwningProcess -ErrorAction SilentlyContinue
    throw "Le port $Port ($What) est déjà pris par $($process.ProcessName). Choisissez-en un autre avec -$(if ($What -eq 'API') { 'ApiPort' } else { 'DbPort' })."
  }
}

# ---------------------------------------------------------------------------

function Step-CheckPc {
  Write-Step '1/8  Vérification du PC'
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Il faut un Windows 64 bits.' }
  if ([Environment]::OSVersion.Version.Major -lt 10) { throw 'Il faut Windows 10 ou 11.' }

  # WinSW, the API's service wrapper, needs .NET Framework 4.6.1, built into Windows 10.
  $net = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full' -ErrorAction SilentlyContinue
  if (-not $net -or $net.Release -lt 394254) { throw 'Il faut .NET Framework 4.6.1 ou plus récent (Windows Update).' }

  $memoryGb = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
  if ($memoryGb -lt 3.5) { Write-Warn "$memoryGb Go de mémoire : 4 Go au moins sont conseillés." }

  $drive = Get-PSDrive -Name $DataDir.Substring(0, 1)
  $freeGb = [math]::Round($drive.Free / 1GB, 1)
  if ($freeGb -lt 2) { throw "Seulement $freeGb Go libres sur $($drive.Name): : il en faut au moins 2, 10 conseillés." }
  if ($freeGb -lt 10) { Write-Warn "$freeGb Go libres sur $($drive.Name): : 10 Go sont conseillés." }

  # Stopped to update them; a port taken now belongs to something else.
  foreach ($name in @($ApiService, $DbService)) {
    if (Test-ServiceExists $name) { Stop-Service -Name $name -Force }
  }
  Assert-PortFree $ApiPort 'API'
  Assert-PortFree $DbPort 'base'
  Write-Done "Windows 64 bits, $memoryGb Go de mémoire, $freeGb Go libres"
}

function Step-CopyProgram {
  Write-Step "2/8  Copie du programme dans $InstallDir"
  $source = $PSScriptRoot
  if ((Resolve-Path $source).Path.TrimEnd('\') -ne $InstallDir.TrimEnd('\')) {
    # /MIR: the folder becomes the package, older files included in the sweep.
    & robocopy.exe $source $InstallDir /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "La copie du programme a échoué (robocopy $LASTEXITCODE)." }
  }
  # Downloaded from the internet, the files are marked and may be blocked.
  Get-ChildItem -Path $InstallDir -Recurse -File | Unblock-File
  Invoke-Native 'Les droits du dossier programme' 'icacls.exe' @(
    $InstallDir, '/grant', "$($SidNetworkService):(OI)(CI)RX", '/T', '/Q'
  ) | Out-Null
  $script:Manifest = Get-Content (Join-Path $InstallDir 'manifest.json') -Raw | ConvertFrom-Json
  Write-Done "EcoLinga $($Manifest.version) ($($Manifest.commit)), Node $($Manifest.node), PostgreSQL $($Manifest.postgres)"
}

function Step-DataAndSecrets {
  Write-Step "3/8  Dossier de données $DataDir"
  New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
  # Only administrators, the system and the services' account: it holds the
  # school's data, the server's token and its secrets.
  Invoke-Native 'Les droits du dossier de données' 'icacls.exe' @(
    $DataDir, '/inheritance:r',
    '/grant:r', "$($SidAdmins):(OI)(CI)F", "$($SidSystem):(OI)(CI)F", "$($SidNetworkService):(OI)(CI)M",
    '/Q'
  ) | Out-Null
  foreach ($folder in @('files', 'backups', 'logs')) {
    New-Item -ItemType Directory -Force -Path (Join-Path $DataDir $folder) | Out-Null
  }

  if (-not $Address) { $script:Address = Find-SchoolAddress }

  # Secrets drawn once on this PC and kept across runs (ADR-015 D6).
  $current = Read-EnvFile $EnvFile
  $dbPassword = $current['DB_PASSWORD']
  if (-not $dbPassword) { $dbPassword = New-Secret 24 }
  $accessSecret = $current['JWT_ACCESS_SECRET']
  if (-not $accessSecret) { $accessSecret = New-Secret 48 }
  $refreshSecret = $current['JWT_REFRESH_SECRET']
  if (-not $refreshSecret) { $refreshSecret = New-Secret 48 }

  $lines = @(
    '# Written by install-server.ps1: run it again rather than editing this file.',
    'NODE_ENV=production',
    'DEPLOYMENT_MODE=school',
    "PORT_BACKEND=$ApiPort",
    "DB_PASSWORD=$dbPassword",
    "DATABASE_URL=postgres://ecolinga:$dbPassword@127.0.0.1:$DbPort/ecolinga",
    "JWT_ACCESS_SECRET=$accessSecret",
    "JWT_REFRESH_SECRET=$refreshSecret",
    # Required by the API; the desktop app's own origins are always allowed.
    'ALLOWED_ORIGINS=http://tauri.localhost',
    'STORAGE_DRIVER=disk',
    "STORAGE_DIR=$(Join-Path $DataDir 'files')",
    "API_PUBLIC_URL=http://$($Address):$ApiPort",
    "SERVER_IDENTITY_FILE=$IdentityFile",
    # Nightly and pre-update backups, made with the package's own pg_dump (ADR-015 D8).
    "BACKUP_DIR=$(Join-Path $DataDir 'backups')",
    "PG_BIN_DIR=$(Join-Path $InstallDir 'pgsql\bin')",
    "MIGRATIONS_DIR=$(Join-Path $InstallDir 'app\migrations')"
  )
  Write-TextFile $EnvFile (($lines -join "`n") + "`n")
  $script:DbPassword = $dbPassword
  Write-Done "Configuration écrite ; adresse du serveur : http://$($Address):$ApiPort"
}

function Step-Database {
  Write-Step '4/8  Base de données'
  $bin = Join-Path $InstallDir 'pgsql\bin'
  if (-not (Test-Path (Join-Path $DbDir 'PG_VERSION'))) {
    # initdb wants an empty folder: what a failed first try left is cleared.
    if (Test-Path $DbDir) { Remove-Item -Recurse -Force $DbDir }
    New-Item -ItemType Directory -Path $DbDir | Out-Null
    # Run by an administrator, initdb drops that group's rights: the folder
    # must also be this user's own.
    $me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    Invoke-Native 'Les droits du dossier de la base' 'icacls.exe' @(
      $DbDir, '/grant', "*$($me):(OI)(CI)F", '/Q'
    ) | Out-Null
    $passwordFile = Join-Path $DataDir 'db-password.tmp'
    Write-TextFile $passwordFile $DbPassword
    # The data folder is closed to everyone but the administrators group, and
    # initdb runs without that group's rights: it could not read this file
    # ("Permission denied"). It is this user's own, for the length of initdb only.
    Invoke-Native 'Les droits du fichier du mot de passe' 'icacls.exe' @(
      $passwordFile, '/grant', "*$($me):R", '/Q'
    ) | Out-Null
    try {
      # French collation (ICU), so that names sort as the school expects.
      Invoke-Native 'La création de la base' (Join-Path $bin 'initdb.exe') @(
        '-D', $DbDir, '-U', 'ecolinga', "--pwfile=$passwordFile", '--auth=scram-sha-256',
        '--encoding=UTF8', '--locale=C', '--locale-provider=icu', '--icu-locale=fr'
      )
    } finally {
      Remove-Item -Force $passwordFile -ErrorAction SilentlyContinue
    }
    $settings = @(
      '',
      '# EcoLinga (install-server.ps1): only this PC reaches the database.',
      "listen_addresses = '127.0.0.1'",
      "port = $DbPort",
      'max_connections = 40',
      'logging_collector = on',
      "log_directory = 'log'",
      "log_filename = 'postgresql-%a.log'",
      'log_truncate_on_rotation = on',
      'log_rotation_age = 1d'
    )
    [System.IO.File]::AppendAllText((Join-Path $DbDir 'postgresql.conf'), (($settings -join "`n") + "`n"))
    Write-Done 'Base créée'
  } else {
    Write-Done 'Base déjà créée'
  }

  if (-not (Test-ServiceExists $DbService)) {
    Invoke-Native 'L''installation du service de la base' (Join-Path $bin 'pg_ctl.exe') @(
      'register', '-N', $DbService, '-D', $DbDir, '-S', 'auto'
    )
  }
  Set-ServiceDefaults $DbService 'EcoLinga Database' 'Base de données du serveur EcoLinga de l''école.'
  Start-Service -Name $DbService
  Wait-Until 'La base' 60 {
    & (Join-Path $bin 'pg_isready.exe') -h 127.0.0.1 -p $DbPort -q
    $LASTEXITCODE -eq 0
  }

  $env:PGPASSWORD = $DbPassword
  if ((Invoke-Psql 'postgres' "SELECT 1 FROM pg_database WHERE datname = 'ecolinga'") -ne '1') {
    Invoke-Psql 'postgres' 'CREATE DATABASE ecolinga' | Out-Null
  }
  Write-Done "Service « EcoLinga Database » démarré (127.0.0.1:$DbPort)"
}

function Invoke-Node([string]$What, [string[]]$Arguments) {
  Push-Location (Join-Path $InstallDir 'app')
  try {
    Invoke-Native $What (Join-Path $InstallDir 'node\node.exe') (@("--env-file=$EnvFile") + $Arguments)
  } finally {
    Pop-Location
  }
}

function Step-Migrations {
  # On an update, migrate.js first backs up the database and the files.
  Write-Step '5/8  Mise à jour du schéma'
  Invoke-Node 'La mise à jour du schéma' @('dist\db\migrate.js')
  Write-Done 'Schéma à jour'
}

function Step-Activation {
  Write-Step '6/8  Activation et données du campus'
  # The import ends by turning the outbox on: on means the campus is here.
  $imported = (Invoke-Psql 'ecolinga' "SELECT value FROM sync_settings WHERE key = 'outbox'") -eq 'on'
  if ($imported) {
    Write-Done 'Déjà activé, données du campus déjà chargées'
    return
  }
  # Recorded by the cloud as this server's version (ADR-013 D4).
  $env:npm_package_version = $Manifest.version
  $script = 'dist\scripts\server-activate.js'
  if (Test-Path $IdentityFile) {
    Write-Note 'Déjà activé : reprise du chargement des données du campus.'
    Invoke-Node 'Le chargement des données du campus' @($script, '--import-only', '--identity', $IdentityFile)
  } else {
    if (-not $Code) { throw 'Il faut le code d''activation : -Code XXXXX-XXXXX (fiche du campus, dans le cloud).' }
    Invoke-Node 'L''activation' @($script, '--cloud', $CloudUrl, '--code', $Code, '--identity', $IdentityFile)
  }
  Write-Done 'Serveur activé et données du campus chargées'
}

function Step-ApiService {
  Write-Step '7/8  Service du serveur'
  $wrapper = Join-Path $InstallDir 'winsw\EcoLingaServer.exe'
  $logs = Join-Path $DataDir 'logs'
  $xml = @"
<service>
  <id>$ApiService</id>
  <name>EcoLinga Server</name>
  <description>Serveur EcoLinga de l'école.</description>
  <executable>$(Join-Path $InstallDir 'node\node.exe')</executable>
  <arguments>--env-file="$EnvFile" dist\index.js</arguments>
  <workingdirectory>$(Join-Path $InstallDir 'app')</workingdirectory>
  <startmode>Automatic</startmode>
  <depend>$DbService</depend>
  <onfailure action="restart" delay="10 sec"/>
  <onfailure action="restart" delay="30 sec"/>
  <onfailure action="restart" delay="60 sec"/>
  <resetfailure>1 hour</resetfailure>
  <stoptimeout>15 sec</stoptimeout>
  <logpath>$logs</logpath>
  <log mode="roll-by-size">
    <sizeThreshold>10240</sizeThreshold>
    <keepFiles>8</keepFiles>
  </log>
</service>
"@
  Write-TextFile ([System.IO.Path]::ChangeExtension($wrapper, '.xml')) $xml
  if (-not (Test-ServiceExists $ApiService)) {
    Invoke-Native 'L''installation du service du serveur' $wrapper @('install')
  }
  Set-ServiceDefaults $ApiService 'EcoLinga Server' 'Serveur EcoLinga de l''école.'
  Start-Service -Name $ApiService

  $url = "http://127.0.0.1:$ApiPort/api/capabilities"
  Wait-Until 'Le serveur' 90 {
    try {
      $answer = Invoke-RestMethod -Uri $url -TimeoutSec 5
      $answer.data.service -eq 'ecolinga' -and $answer.data.mode -eq 'school'
    } catch { $false }
  }
  Write-Done "Service « EcoLinga Server » démarré (port $ApiPort)"
}

function Step-NetworkAndPower {
  Write-Step '8/8  Réseau et alimentation'
  # Reachable from the school's network only, never from a public one.
  Get-NetFirewallRule -DisplayName $FirewallRule -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  New-NetFirewallRule -DisplayName $FirewallRule -Direction Inbound -Action Allow `
    -Protocol TCP -LocalPort $ApiPort -Profile Private | Out-Null
  Write-Done "Pare-feu ouvert sur le port $ApiPort, réseau privé seulement"

  $network = Get-NetIPAddress -IPAddress $Address -ErrorAction SilentlyContinue |
    ForEach-Object { Get-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue } |
    Select-Object -First 1
  if ($network -and $network.NetworkCategory -eq 'Public') {
    Write-Warn "Le réseau « $($network.Name) » est déclaré public : les autres postes ne pourront pas se connecter."
    Write-Note "S'il s'agit bien du réseau de l'école : Set-NetConnectionProfile -InterfaceIndex $($network.InterfaceIndex) -NetworkCategory Private"
  }

  # A server asleep serves no one. On battery, Windows keeps its own settings.
  Invoke-Native 'Le réglage de la mise en veille' 'powercfg.exe' @('/change', 'standby-timeout-ac', '0')
  Invoke-Native 'Le réglage de la mise en veille prolongée' 'powercfg.exe' @('/change', 'hibernate-timeout-ac', '0')
  Write-Done 'Mise en veille désactivée sur secteur'
}

# ---------------------------------------------------------------------------

New-Item -ItemType Directory -Force -Path (Join-Path $DataDir 'logs') | Out-Null
$transcript = Join-Path $DataDir ("logs\install-{0:yyyyMMdd-HHmmss}.txt" -f (Get-Date))
Start-Transcript -Path $transcript | Out-Null
$failed = $false
try {
  Step-CheckPc
  Step-CopyProgram
  Step-DataAndSecrets
  Step-Database
  Step-Migrations
  Step-Activation
  Step-ApiService
  Step-NetworkAndPower

  Write-Host ''
  Write-Host 'Le serveur de l''école est prêt.' -ForegroundColor Green
  Write-Host "Sur les autres postes, à la connexion : Changer > Serveur de l'école > http://$($Address):$ApiPort"
  Write-Host "Réservez cette adresse dans la box de l'école pour qu'elle ne change pas."
} catch {
  Write-Host ''
  Write-Host "ÉCHEC : $($_.Exception.Message)" -ForegroundColor Red
  Write-Host 'Corrigez puis relancez la même commande : elle reprend où elle s''est arrêtée.'
  Write-Host "Journal : $transcript"
  $failed = $true
} finally {
  Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
  Stop-Transcript | Out-Null
}
if ($failed) { exit 1 }
