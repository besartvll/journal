# Backup And Restore

## PostgreSQL

Development backup:

```bash
docker compose exec postgres pg_dump -U jms -d jms > backup.sql
```

Development restore:

```bash
docker compose exec -T postgres psql -U jms -d jms < backup.sql
```

Production requirements:

- Encrypt backups at rest.
- Store backups outside the application host.
- Test restore procedures regularly.
- Retain backups according to journal data-retention policy.
- Back up object storage with database snapshots from the same time window.

## Object Storage

MinIO/S3 objects must be backed up with their metadata and mapped to `ManuscriptFile` records. Direct public bucket access is not permitted.
