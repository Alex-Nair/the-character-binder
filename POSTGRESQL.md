# PostgreSQL release checklist

## Provisioning

Use an empty PostgreSQL 18 database with UTF-8 and the built-in pg_c_utf8 collation. Use DATABASE_URL only. Secrets, passwords and connection strings stay out of source control. Ensure the server authenticates connections and use verified TLS for remote connections. Keep BETTER_AUTH_SECRET consistent across application instances. Configure BETTER_AUTH_URL, RESEND_API and RESEND_FROM as before.

- For a fresh development database use `npx drizzle-kit push`.
- For a fresh deployment with migration history use `npx drizzle-kit migrate`. Never apply the foundation migration over existing tables.
- Run `node --env-file=.env --import tsx scripts/maintenance.mjs` once with schema-owner privileges to initialize procedural guards and the storage meter. First application access does this automatically if necessary. Only serve requests after both versions appear in binder_infrastructure.
- For production use a restricted runtime role after provisioning, supplied through the same DATABASE_URL variable. Reserve schema changes for deployment. Keep search_path restricted to trusted schemas. Include application replicas, workers and operator jobs when sizing the connection limit.
- Use [STORAGE.md](STORAGE.md) for maintenance, private upload staging and reconciliation. Stop application writers before offline repairs. Back up with PostgreSQL tooling or provider snapshots, rehearse restoring into an isolated database, and keep a matching application release. Restoring a snapshot discards newer writes.

## Review map

| Area | Files | Invariant |
| --- | --- | --- |
| Connectivity | drizzle.config.ts, src/db/index.ts, pool.ts | Each process reuses a bounded pool. Missing DATABASE_URL fails on database access. |
| Schema | drizzle/, src/db/schema.ts, id.ts | 19 domain tables, seven supporting tables. Identity references use int4. Date fields use timestamptz. Epoch milliseconds and logical byte totals use bigint. Game numbers and fractional debt use double precision. |
| Integrity | src/db/guards.ts | A unique sheet and identifier pair covers statistics and variables. Parent moves refresh registrations. Access revocation removes invalid party links. |
| Authentication | src/db/auth-storage.ts, src/lib/auth.ts, recovery.ts, factors.ts, account-sessions.ts, users.ts, account and signup actions | Lock accounts before revalidation. Claim proofs transactionally. Publish session cookies after commit. Provider calls remain outside the transaction. Rate buckets use concurrent upserts. |
| Sheets | src/lib/sheet/, src/lib/parties.ts | Repeatable read for multi-query displays. Protected writes lock sheets in ID order before checking roles and saved input. Deterministic element ordering. No automatic replay of events. |
| Storage | src/db/storage.ts, src/lib/storage.ts, server-policy.ts | Per-row logical charges. Per-transaction net changes, owner totals applied in ID order, actor budgets locked separately for creation and export. No VM disk probe. |
| Operations | scripts/maintenance.mjs, scripts/capacity.mjs | Expiry, audit retention, logical capacity, offline repair and trusted ingress checks. |
| Regression | tests/fixtures/, tests/postgres.mjs, tests/browser/collaboration.mjs | Private temporary clusters, independent clients and child processes. The Chrome test supplies its own generated URL to the application. |

## QA gates

1. Run `pnpm test`. Test setup uses native PostgreSQL binaries and a disposable loopback server. It needs no configured database. Run as an ordinary user. Verify no orphan processes or temporary clusters remain.
2. Run the two-context Chrome checks in [STORAGE.md](STORAGE.md) with no competing Next development server.
3. Check `pnpm build`. Run the sample sizes with `node --import tsx tests/fixtures/measure.mjs` and compare with the documented logical and JSON byte totals.
4. On staging verify trusted ingress headers, live mail delivery, session rotation, revocation, slow uploads, near-limit restore and download streaming. Test database connection exhaustion and provider failover with the actual hosting configuration. Do not replay an operation with an uncertain commit outcome.
5. Following a schema change verify both procedural versions, triggers, account usage and budgets. Application content writes must pass through meteredWrite. Raw SQL and administrative access bypass application quota checks.

