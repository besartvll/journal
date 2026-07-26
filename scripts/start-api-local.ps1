$ErrorActionPreference = "Stop"
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")

if (-not $env:DATABASE_URL) { $env:DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/journal_management?schema=public" }
if (-not $env:REDIS_URL) { $env:REDIS_URL = "redis://localhost:6379" }
if (-not $env:JWT_ACCESS_SECRET) { $env:JWT_ACCESS_SECRET = "local-access-secret-must-be-at-least-32-characters" }
if (-not $env:JWT_REFRESH_SECRET) { $env:JWT_REFRESH_SECRET = "local-refresh-secret-must-be-at-least-32-characters" }
if (-not $env:JWT_ACCESS_TTL) { $env:JWT_ACCESS_TTL = "15m" }
if (-not $env:JWT_REFRESH_TTL) { $env:JWT_REFRESH_TTL = "7d" }
if (-not $env:JWT_ACCESS_EXPIRES_IN) { $env:JWT_ACCESS_EXPIRES_IN = "15m" }
if (-not $env:JWT_REFRESH_EXPIRES_IN) { $env:JWT_REFRESH_EXPIRES_IN = "7d" }
if (-not $env:JWT_REFRESH_COOKIE_MAX_AGE_DAYS) { $env:JWT_REFRESH_COOKIE_MAX_AGE_DAYS = "7" }
if (-not $env:PORT) { $env:PORT = "3001" }
if (-not $env:API_PORT) { $env:API_PORT = "3001" }
if (-not $env:WEB_APP_URL) { $env:WEB_APP_URL = "http://localhost:3000" }
if (-not $env:FRONTEND_URL) { $env:FRONTEND_URL = "http://localhost:3000" }
if (-not $env:CORS_ORIGINS) { $env:CORS_ORIGINS = "http://localhost:3000" }
if (-not $env:COOKIE_SECURE) { $env:COOKIE_SECURE = "false" }
if (-not $env:COOKIE_SAME_SITE) { $env:COOKIE_SAME_SITE = "lax" }
if (-not $env:COOKIE_PATH) { $env:COOKIE_PATH = "/" }
if (-not $env:REFRESH_COOKIE_NAME) { $env:REFRESH_COOKIE_NAME = "jms_refresh" }
if (-not $env:SMTP_HOST) { $env:SMTP_HOST = "localhost" }
if (-not $env:SMTP_PORT) { $env:SMTP_PORT = "1025" }
if (-not $env:SMTP_FROM) { $env:SMTP_FROM = "editorial-office@example.org" }
if (-not $env:S3_ENDPOINT) { $env:S3_ENDPOINT = "http://localhost:9000" }
if (-not $env:S3_REGION) { $env:S3_REGION = "us-east-1" }
if (-not $env:S3_BUCKET) { $env:S3_BUCKET = "jms-files" }
if (-not $env:S3_ACCESS_KEY) { $env:S3_ACCESS_KEY = "minio" }
if (-not $env:S3_SECRET_KEY) { $env:S3_SECRET_KEY = "minio-password" }
if (-not $env:S3_FORCE_PATH_STYLE) { $env:S3_FORCE_PATH_STYLE = "true" }
if (-not $env:PASSWORD_PEPPER) { $env:PASSWORD_PEPPER = "local-password-pepper-at-least-16-chars" }

Set-Location (Resolve-Path "$PSScriptRoot\..")
& "C:\Program Files\nodejs\npm.cmd" run dev --workspace "@jms/api"
