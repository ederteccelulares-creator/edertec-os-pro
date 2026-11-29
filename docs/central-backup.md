# Central backup and disaster recovery

## Scope
The workflow in `.github/workflows/central-daily-backup.yml` is a first implementation scaffold. It creates a PostgreSQL 17 custom-format dump and downloads every object in every Supabase Storage bucket, then encrypts the archive with GPG AES-256 and uploads it to a private Backblaze B2 bucket. It is designed for the active Supabase project configured through GitHub secrets; it does not automatically discover or back up other Supabase projects.

## Schedule
GitHub Actions runs daily at 05:00 UTC, which is 02:00 in America/Sao_Paulo while the region is UTC-03:00. It can also be started manually from Actions. GitHub scheduled workflows can be delayed during high load; this is a daily target, not a guaranteed exact execution time.

## GitHub Environment
Create a protected GitHub Environment named `backup`. Add these environment secrets:

- `SUPABASE_DB_URL`: direct or session-pooler PostgreSQL connection string for the intended project, using a database role permitted to read all required schemas. Prefer SSL.
- `SUPABASE_URL`: project URL.
- `SUPABASE_SERVICE_ROLE_KEY`: service-role key for server-side Storage enumeration/download only. Never expose it to browser code.
- `B2_KEY_ID` and `B2_APPLICATION_KEY`: restricted Backblaze application key with write access only to the backup bucket.
- `B2_BUCKET`: private B2 bucket name.
- `B2_ENDPOINT`: S3-compatible endpoint for the bucket's B2 region, e.g. `https://s3.us-west-004.backblazeb2.com`.
- `B2_REGION`: matching B2 region identifier, e.g. `us-west-004`.
- `BACKUP_ENCRYPTION_PASSPHRASE`: long random passphrase stored separately from the backup bucket and GitHub account.

Use the endpoint and region shown in the Backblaze account; do not copy the example unless it matches the bucket.

## Important scope limitations
- The database dump contains the configured PostgreSQL database, including schemas and database metadata readable by the configured role. It does not export Supabase Auth user passwords/secrets or provider-managed control-plane settings.
- Storage objects are copied from all buckets visible to the service role. Object metadata is represented by the object bytes and path; bucket configuration and Storage policies are database-side and should be included in the SQL dump where accessible.
- This workflow backs up one Supabase project per run. A central backup across multiple projects requires one separately configured target per project and a platform-level manifest/orchestrator.
- It does not restore production. Restore must be rehearsed in an isolated Supabase project, including database restore, Storage upload, Auth identity strategy, and application smoke tests.
- Retention, immutability/Object Lock, and lifecycle rules must be configured in B2 after confirming the account's capabilities. Do not delete older backups as part of this workflow.
- The first successful run must be checked for database dump size, bucket/object counts, checksum, and successful decryption. A green workflow alone is not proof of recoverability.

## Recovery outline
1. Create an isolated Supabase project with a compatible PostgreSQL major version.
2. Download the encrypted archive from B2 and verify the SHA-256 checksum.
3. Decrypt with the separately stored passphrase.
4. Restore the database using PostgreSQL 17 tools after reviewing extension and Supabase-managed schema constraints.
5. Recreate/verify Storage buckets and policies, then upload the object files while preserving paths.
6. Reconcile Auth users and application secrets through supported Supabase procedures.
7. Run tenant isolation, Eparts, finance, POS, OS, image and login smoke tests.
8. Only after sign-off, plan a controlled production recovery.

## Release gate
This scaffold is not active until all secrets are configured, the workflow is merged into the default branch, and a manual backup run succeeds. Do not claim data is protected until the encrypted archive has been downloaded, decrypted, and restored successfully in an isolated environment.
