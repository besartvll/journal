param([string]$ProjectRoot = (Split-Path $PSScriptRoot -Parent))
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $ProjectRoot
. (Join-Path $PSScriptRoot 'ilirias-integrations-compose.ps1')
$composeArguments = @(Get-IntegrationsComposeArgs $ProjectRoot)
docker compose @composeArguments up -d --no-deps --force-recreate api web
if ($LASTEXITCODE -ne 0) { throw 'API/web restart failed.' }
docker compose @composeArguments ps api web
if ($LASTEXITCODE -ne 0) { throw 'Container status check failed.' }
