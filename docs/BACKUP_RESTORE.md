# Backup And Restore

## PostgreSQL

Development backup:

```bash
docker compose exec -T postgres pg_dump -U postgres -d journal_management -Fc -f /tmp/journal-management.dump
docker compose cp postgres:/tmp/journal-management.dump ./backups/journal-management.dump
```

The database/user above match the checked-in development Compose configuration.
Use the configured database identity for other deployments. Create the local
`backups` directory first. Custom-format archives avoid PowerShell text-redirection
encoding problems. Restrict access and encrypt archives before off-host transfer.

Do not restore over the existing application database as a routine Settings action.
The following restore drill creates a uniquely named database in the isolated audit
PostgreSQL service, reads the archive with `pg_restore`, restores with
`--exit-on-error`, and queries application relations and validated constraints:

```bash
docker compose -f compose.audit.yml up -d --wait
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/verify-backup-restore.ps1 -Archive ./backups/journal-management.dump
```

Production requirements:

- Encrypt backups at rest.
- Store backups outside the application host.
- Test restore procedures regularly.
- Retain backups according to journal data-retention policy.
- Back up object storage with database snapshots from the same time window.
- Record source record counts, migration version, archive checksum and the restore
  result in an access-controlled operations registry. Compare restored counts and
  representative records against that source manifest; merely finding a file or
  listing its tables does not verify a backup.
- The drill retains the isolated restore database for inspection. It never drops,
  resets or seeds the source database. Remove the drill database only after an
  operator has reviewed its name and results.

## Object Storage

MinIO/S3 objects must be backed up with their metadata and mapped to `ManuscriptFile` records. Direct public bucket access is not permitted.

Use a separate operator-managed destination to mirror the private bucket with
metadata and, where enabled, object versions. Include branding assets as well as
manuscript files. Save an object inventory containing keys, lengths and checksums
beside the encrypted database archive. Restore into a **different bucket** and
compare the inventory, download representative files, verify SHA-256 values and
exercise signed uploads/downloads against the restored environment. The supplied
PostgreSQL drill does not restore or certify object storage.

Keep deployment configuration, both Compose files (including
`integrations.compose.yml`), bucket policies, and encrypted secret/key recovery
material in the operator backup procedure. In particular, loss of the ORCID token
encryption key prevents decrypting existing write grants. Never place keys in the
frontend or commit `.env`, dumps, inventories with personal data, or rendered
Compose configuration containing expanded secrets.

Maintenance mode restricts interactive API traffic; queues, scheduled issue
publication and integration workers **continue**. It is not a write freeze for a
consistent backup. For a coordinated database/object snapshot, drain and stop
writers and workers through the deployment procedure, or use a documented
point-in-time recovery strategy. Preserve Redis persistence/job state and pending
integration outbox rows. Reconcile database state and delivery outcomes before
retrying uncertain external effects; SMTP cannot guarantee exactly-once delivery.

System Settings deliberately reports backup status as **unverified**, with no
invented last-backup date, until a trusted verification registry is integrated.
