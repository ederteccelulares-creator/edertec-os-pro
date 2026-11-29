# Central backup and disaster recovery

## Scope
The workflow in `.github/workflows/central-daily-backup.yml` backs up both active Supabase projects separately:
- `edertec-os-pro` — main Edertec OS Pro platform.
- `edertec-finance` — separate finance project.

For each project, it exports database roles, schema, and data using the Supabase CLI's filtered `db dump` command, then downloads every object in every Storage bucket visible to that project's service role. Each project archive is encrypted with GPG AES-256 and uploaded to the private Backblaze B2 bucket under a separate prefix.

This is a coordinated two-project backup set, not one atomic cross-database transaction. The two projects may be captured at slightly different moments. A truly consistent point-in-time recovery across both projects requires application-level write quiescence or coordinated snapshots.

## Schedule
GitHub Actions runs daily at 05:00 UTC, targeting 02:00 in America/Sao_Paulo (UTC-03:00). It can also be started manually from Actions. GitHub scheduled workflows can be delayed during high load; this is a daily target, not a guaranteed exact execution time.

## GitHub Environment
Create a protected GitHub Environment named `backup`. Add these environment secrets:

### Main Edertec OS Pro project
- `MAIN_SUPABASE_DB_URL`: PostgreSQL connection string for the main project, SSL enabled.
- `MAIN_SUPABASE_URL`: main project URL.
- `MAIN_SUPABASE_SERVICE_ROLE_KEY`: service-role key used only by the runner to enumerate/download Storage objects.

### Separate Edertec Finance project
- `FINANCE_SUPABASE_DB_URL`: PostgreSQL connection string for the finance project, SSL enabled.
- `FINANCE_SUPABASE_URL`: finance project URL.
- `FINANCE_SUPABASE_SERVICE_ROLE_KEY`: finance service-role key used only by the runner to enumerate/download Storage objects.

### Backblaze B2
- `B2_KEY_ID` and `B2_APPLICATION_KEY`: restricted Backblaze application key with write access only to the backup bucket.
- `B2_BUCKET`: private B2 bucket name.
- `B2_ENDPOINT`: S3-compatible endpoint shown for the bucket's region.
- `B2_REGION`: matching B2 region identifier.
- `BACKUP_ENCRYPTION_PASSPHRASE`: long random passphrase stored separately from the backup bucket and GitHub account.

Never put service-role keys or database URLs in frontend variables. Never commit secrets to the repository or paste them into chat. Use the exact URLs, connection strings, and endpoint shown in each provider dashboard.

## What's included and what's separate
- Database roles, schema, and data are exported separately with Supabase CLI filtering. The dump includes database objects/data accessible to the configured database connection, including application schemas and Auth database tables where included by Supabase's dump tooling.
- Storage objects are downloaded from all buckets visible to each project's service role. Paths are preserved under each bucket folder.
- Auth provider settings, JWT signing secrets, SMTP settings, OAuth credentials, Edge Function secrets, custom domains, and other Supabase control-plane configuration are not exported as ordinary database rows. Document and configure these separately in the disaster-recovery runbook.
- Edge Function source code is versioned in GitHub; deployment secrets must be restored separately from the protected secret manager.
- This workflow backs up the two currently identified projects only. If another Supabase project is added later, it must be explicitly added to the workflow and tested.
- The two projects are backed up one after the other, not in one atomic transaction. For cross-project consistency, pause writes or schedule a maintenance window before a coordinated manual backup.

## Retention and immutability
The workflow does not delete older backups. Configure lifecycle/retention and Object Lock in B2 only after verifying the bucket settings and recovery policy. Keep the encryption passphrase outside the backup bucket. Do not rely on a single copy or a single credential account.

## Recovery rehearsal
1. Create isolated recovery projects with compatible PostgreSQL versions.
2. Download each encrypted archive from B2 and verify its SHA-256 checksum.
3. Decrypt with the separately stored passphrase.
4. Restore roles, schema, and data using the Supabase-supported restore procedure, checking extensions and managed-schema constraints.
5. Recreate/verify Storage buckets and policies, then upload object files while preserving paths.
6. Reconcile Auth identities, JWT secrets, provider settings, SMTP, OAuth, Edge Functions, and application secrets through supported Supabase procedures.
7. Run tenant isolation, Eparts, finance, POS, OS, image, and login smoke tests in the isolated environment.
8. Record row counts, object counts, checksums, and sign-off before planning any production recovery.

## Release gate
This scaffold is not active until all required secrets are configured, the pull request is merged into the default branch, and a manual run succeeds for both projects. A green workflow alone is not proof of recoverability. Download, decrypt, and restore both archives in isolated environments before claiming the system is protected.
