param([Parameter(Mandatory=$true)][string]$Archive)
$ErrorActionPreference = 'Stop'
$auditArchive = (Resolve-Path -LiteralPath $Archive).Path
if (-not (Test-Path -LiteralPath $auditArchive -PathType Leaf)) { throw 'Backup archive is not a file' }
$auditDatabase = 'restore_check_' + [guid]::NewGuid().ToString('N')
$auditRemote = '/tmp/' + $auditDatabase + '.dump'
$auditContainer = (docker compose -f compose.audit.yml ps -q postgres).Trim()
if ($LASTEXITCODE -ne 0 -or -not $auditContainer) { throw 'Start the isolated audit PostgreSQL service first' }
docker cp $auditArchive "${auditContainer}:${auditRemote}"
if ($LASTEXITCODE -ne 0) { throw 'Could not copy archive to isolated service' }
docker exec $auditContainer pg_restore --list $auditRemote | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Archive cannot be read by pg_restore' }
docker exec $auditContainer createdb -U audit $auditDatabase
if ($LASTEXITCODE -ne 0) { throw 'Could not create isolated restore database' }
docker exec $auditContainer pg_restore -U audit --no-owner --no-acl --exit-on-error -d $auditDatabase $auditRemote
if ($LASTEXITCODE -ne 0) { throw "Restore failed; inspect isolated database $auditDatabase" }
# A file listing alone is insufficient. Query restored application relations and constraints.
docker exec $auditContainer psql -U audit -d $auditDatabase -v ON_ERROR_STOP=1 -c 'SELECT count(*) AS users FROM users; SELECT count(*) AS manuscripts FROM manuscripts; SELECT count(*) AS files FROM manuscript_files; SELECT count(*) AS applied_migrations FROM _prisma_migrations; SELECT count(*) AS validated_constraints FROM pg_constraint WHERE convalidated;'
if ($LASTEXITCODE -ne 0) { throw 'Restored application data checks failed' }
Write-Output "PostgreSQL archive restored and queried successfully in $auditDatabase. This does not verify MinIO objects or deployment configuration. The isolated database is retained for inspection."
