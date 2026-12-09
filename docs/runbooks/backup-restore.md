# PostgreSQL backup and restore

Use the managed database provider's scheduled backups and point-in-time recovery for production. Keep an encrypted independent backup in a different location. Restrict access and test restoration regularly. Database backups do not include objects in the private S3 bucket; configure bucket versioning/backup and keep object retention aligned with database recovery.

For a manual logical backup, set a connection URL from the secret store, then run `pg_dump --format=custom --no-owner --file=learning.backup "$DATABASE_URL"` from a PostgreSQL client matching the server's major version. Store the file encrypted and record the backup time and schema migration level. Never commit a backup.

Restore only to a **new, empty** database first: `createdb learning_restore_test`, then `pg_restore --no-owner --dbname=learning_restore_test learning.backup`. Point a temporary API instance at the restored database and check `schema_migrations`, a known school, course, account count, and a retained assignment submission. Confirm that the associated private object keys still open through the application. If the restore passes, follow the provider's recovery procedure for the production service and record the recovery time and data loss window. Do not overwrite the live database as a first test.

Test the whole operation after each schema change. Revocation or deletion requests may need replay after point-in-time recovery. Keep a written incident record of the backup chosen and the point restored.
