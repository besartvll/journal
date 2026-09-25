param(
  [switch]$CheckOnly
)

$ErrorActionPreference = "Stop"
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")

function Write-Step($Message) {
  Write-Host ""
  Write-Host "==> $Message"
}

function Import-EnvFile($Path) {
  if (-not (Test-Path $Path)) { return }
  Get-Content $Path | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith("#") -or -not $line.Contains("=")) { return }
    $name, $value = $line.Split("=", 2)
    if (-not [Environment]::GetEnvironmentVariable($name, "Process")) {
      [Environment]::SetEnvironmentVariable($name, $value, "Process")
    }
  }
}

function Mask-DatabaseUrl($Url) {
  return $Url -replace "(postgres(?:ql)?://[^:]+):([^@]+)@", '$1:****@'
}

function Get-DatabaseConfig {
  if (-not $env:DATABASE_URL) {
    throw "DATABASE_URL is required. Copy .env.example to .env and set your local PostgreSQL password."
  }

  $databaseUrl = $env:DATABASE_URL.Trim().Trim('"').Trim("'")
  $uri = [System.Uri]$databaseUrl

  if ([string]::IsNullOrWhiteSpace($uri.UserInfo)) {
    throw "DATABASE_URL must include a username and password for non-interactive setup."
  }

  $userInfo = $uri.UserInfo.Split(":", 2)

  if ($userInfo.Count -lt 2) {
    throw "DATABASE_URL must include a username and password for non-interactive setup."
  }

  [PSCustomObject]@{
    Url = $databaseUrl
    Host = $uri.Host
    Port = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
    User = [Uri]::UnescapeDataString($userInfo[0])
    Password = [Uri]::UnescapeDataString($userInfo[1])
    Database = $uri.AbsolutePath.TrimStart("/")
  }
}

function Find-PostgresService {
  $services = Get-Service |
    Where-Object { $_.Name -like "*postgres*" -or $_.DisplayName -like "*PostgreSQL*" } |
    Sort-Object Name

  $runningServer = $services | Where-Object {
    $_.Status -eq "Running" -and ($_.Name -like "postgresql*" -or $_.DisplayName -like "*PostgreSQL Server*")
  } | Select-Object -First 1
  if ($runningServer) { return $runningServer }

  $server = $services | Where-Object {
    $_.Name -like "postgresql*" -or $_.DisplayName -like "*PostgreSQL Server*"
  } | Select-Object -First 1
  if ($server) { return $server }

  $services | Select-Object -First 1
}

function Find-Psql {
  $command = Get-Command psql.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $paths = @(
    "C:\Program Files\PostgreSQL\*\bin\psql.exe",
    "C:\Program Files\PostgreSQL\*\pgAdmin 4\runtime\psql.exe"
  )
  foreach ($path in $paths) {
    $match = Get-ChildItem $path -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($match) { return $match.FullName }
  }
  return $null
}

function Invoke-Psql($Config, $Database, $Sql) {
  $psql = Find-Psql
  if (-not $psql) {
    throw "psql.exe was not found. Install PostgreSQL command-line tools or add them to PATH."
  }

  $previousPassword = $env:PGPASSWORD
  $env:PGPASSWORD = $Config.Password
  try {
    & $psql -h $Config.Host -p $Config.Port -U $Config.User -d $Database -v ON_ERROR_STOP=1 -t -A -c $Sql
    if ($LASTEXITCODE -ne 0) { throw "psql exited with code $LASTEXITCODE" }
  } finally {
    $env:PGPASSWORD = $previousPassword
  }
}

function Invoke-Npm($Arguments) {
  & "C:\Program Files\nodejs\npm.cmd" @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "npm $($Arguments -join ' ') exited with code $LASTEXITCODE"
  }
}

Set-Location (Resolve-Path "$PSScriptRoot\..")
Import-EnvFile ".env"
Import-EnvFile "apps/api/.env"

Write-Step "Checking PostgreSQL service"
$service = Find-PostgresService
if ($service) {
  Write-Host "Detected service: $($service.Name) [$($service.Status)]"
  if ($service.Status -ne "Running") {
    Write-Host "Attempting to start PostgreSQL service..."
    try {
      Start-Service $service.Name
      Start-Sleep -Seconds 3
    } catch {
      Write-Host "Could not start service '$($service.Name)': $($_.Exception.Message)"
    }
  }
} else {
  Write-Host "PostgreSQL service was not detected."
  Write-Host "Install PostgreSQL for Windows, then set DATABASE_URL in .env."
}

$config = Get-DatabaseConfig
Write-Host "DATABASE_URL: $(Mask-DatabaseUrl $config.Url)"

Write-Step "Checking TCP connectivity"
$tcp = Test-NetConnection -ComputerName $config.Host -Port $config.Port
if (-not $tcp.TcpTestSucceeded) {
  throw "PostgreSQL is not reachable at $($config.Host):$($config.Port)."
}
Write-Host "PostgreSQL is reachable at $($config.Host):$($config.Port)."

Write-Step "Checking target database"
$exists = Invoke-Psql $config "postgres" "select 1 from pg_database where datname = '$($config.Database)';"
if (-not $exists) {
  Write-Host "Database '$($config.Database)' does not exist. Attempting to create it..."
  Invoke-Psql $config "postgres" "create database ""$($config.Database)"";"
} else {
  Write-Host "Database '$($config.Database)' exists."
}

if ($CheckOnly) {
  Write-Host ""
  Write-Host "Check-only mode complete."
  exit 0
}

Write-Step "Running Prisma validation and generation"
Invoke-Npm @("run", "db:validate")
Invoke-Npm @("run", "db:generate")

Write-Step "Applying migrations"
Invoke-Npm @("run", "db:deploy")

Write-Step "Seeding development data"
if (-not $env:SEED_USER_PASSWORD) { $env:SEED_USER_PASSWORD = "ChangeMe123!" }
Invoke-Npm @("run", "db:seed")

Write-Step "Verifying database health"
Invoke-Psql $config $config.Database "select 1;"

Write-Step "Verifying seeded administrator"
$admin = Invoke-Psql $config $config.Database "select email || ' active=' || active || ' verified=' || (""emailVerifiedAt"" is not null) from users where lower(email) = 'admin@example.org';"
if (-not $admin) {
  throw "admin@example.org was not found after seed."
}
Write-Host $admin

Write-Host ""
Write-Host "Local database setup complete."
Write-Host "Next commands:"
Write-Host "  npm run dev:api"
Write-Host "  npm run dev:web"
