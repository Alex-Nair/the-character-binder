# Storage and availability

Tune [server-policy.ts](src/lib/server-policy.ts) on the server and rebuild all workers together. Values are provisional. There is no client policy update API. A change to a threshold takes effect on the next operation after rollout. Existing balances and cooldowns persist.

## What counts

The 500 MB allowance uses decimal bytes. A logical row costs 24 bytes plus eight per scalar or null, and four plus the UTF-8 length per text field. A URL costs its stored length. Remote images, indexes, database pages, logs, replicas and backups have separate physical costs. A sheet includes categories, sections, statistics, variables, features and events. Parties, sheet access grants (sheet owner) and party links (party owner) are content records. Access to somebody else's sheet does not duplicate its charge. All profile, authentication, audit and metering records are excluded. The first startup after this change retires old account triggers and rebuilds totals.

The first connection installs SQLite triggers and backfills existing records. Use meteredWrite or sheetTransaction for every content mutation. Triggers mark affected sheets and account for independent rows, including cascades. The transaction remeasures changed sheets, checks positive net growth and stores the acting user's updated burst budget before commit. The owner pays for persistent content even when a collaborator saves it. Authentication, recovery, viewing, downloads, no-growth edits and deletion remain available at quota. A growth-producing edit can hit capacity even though gameplay never needs burst tokens.

Whole-sheet creation, imports, conversion, cloning and subtree copies cost one token from the acting user. Ten tokens refill continuously over ten seconds. All positive net growth contributes to debt. Each 20 MB drains over 90 seconds. A single bulk write may cross 20 MB up to 50 MB. At or above 20 MB, copies over 5 MB wait and the burst drops to two tokens per ten seconds. Deletion never replenishes tokens. The stored timestamp drives lazy refill, including across restarts. Rejections do not change the timestamp. Early read-only checks use current balances and conservative size estimates for authorized copies. Final transactional checks are authoritative.

## Backups

Exports have an independent per-user budget in storage_exports. POST /api/export checks the authenticated user's current access and reserves the logical source size and one token before loading a consistent snapshot. The native browser attachment streams version 1 JSON and calculates the checksum incrementally. The database snapshot still resides in memory, but the server no longer constructs a complete JSON string for HTTP exports or holds the database lock while the browser downloads. Cancelling a transfer does not refund work. An oversized sheet can still be downloaded from an empty bucket. The server checks both the logical size and exact encoded byte count before a standard download. If either exceeds the ceiling, the user must explicitly select a separate offline archive. These files carry the .offline-archive.json suffix and cannot be restored through the website. A size check that fails after encoding costs one export token and no byte debt.

POST /api/restore accepts same-origin authenticated raw JSON, validates its checksum and contents and creates a new sheet. Both budgets and the upload ceiling use storagePolicy.hardBytes, initially 50,000,000 bytes (about 47.68 MiB). The creation budget charges the larger of body bytes and resulting logical growth once. Only persistent growth counts toward owner quota. Body length is checked during reading even when the Content-Length header is missing. The server parses incoming JSON incrementally and stages validated rows in private temporary files. It checks references and checksum before inserting batches in one transaction. Temporary files are removed on success or failure. Provision writable private temporary storage for concurrent uploads and arrange cleanup after abrupt process termination. Memory still scales with the largest individual record and the number of IDs and names. Do not delete the original until a test restore succeeds.

## Browser and hosting verification

Install isolated test tooling and run from the project root with Chrome available and no other Next dev server for this workspace.

```sh
npm install --prefix .next/qa-browser --ignore-scripts --no-audit --no-fund playwright-core@1.56.1
node --import tsx tests/browser/collaboration.mjs
```

The test creates a temporary SQLite database under .next/qa-browser and two verified Better Auth sessions. It launches local Next.js and headless Chrome with isolated browser contexts. Reinstall the test dependency after clearing .next. Set QA_BROWSER=msedge to use Edge. The exercise covers permission updates, conflicting drafts, automatic redirection, attachment download, browser restore navigation, guest and expired credentials, invalid origins and media types.

Before rollout set BETTER_AUTH_URL to the public origin. Repeat a small and near-limit restore on staging through the actual ingress, including chunked uploads and a request one byte too large. Check proxy body and timeout settings, confirm downloads start before the whole file is transferred, disable response buffering for the export route, and verify the restored content and destination. The local browser test cannot validate the host's proxy or CDN.

## Scheduled operations

Run one supervised process per database with `node --env-file=.env --import tsx scripts/maintenance.mjs --watch`. It runs immediately, then every five minutes. It prunes expired and exhausted challenges, expired audit history and inactive auth counters. Forward stdout to metrics collection and stderr to alerting. Alert on a missing heartbeat for two cycles. Without --watch it runs once and exits with code 1 if the optional aggregate quota is reached or 2 on maintenance failure. Supply Node, tsx and the source files in the maintenance environment.

For an offline reconciliation run the same command with --reconcile instead of --watch. It rebuilds totals from content and preserves both activity budgets. Back up and stop application writers first. Avoid scheduling full remeasurement during play.

## Measurement

Run `node --import tsx tests/fixtures/measure.mjs`. Three synthetic level-20 [2024 Barbarian](https://dnd2024.wikidot.com/barbarian:main) sheets vary notes and descriptions, using the same attributes, inventory, features and actions. Each goes through creation and JSON backup round-trip. This is a sizing model, not a sample of real players.

| Detail | Logical bytes | Backup bytes |
| --- | ---: | ---: |
| Short | 19,872 | 27,491 |
| Medium | 26,309 | 33,928 |
| Detailed | 38,078 | 45,697 |
| Mean | 28,086 | 35,705 |
| Mean × 1.5 | 42,130 | 53,558 |

Collect distributions from representative campaigns and measure normal GM bursts before locking production thresholds. Run `node --env-file=.env --import tsx scripts/capacity.mjs` after installation on a SQLite host for a read-only snapshot of logical usage, sheet sizes, database page bytes and volume headroom. Schedule that command in deployment monitoring. Alert on nonzero exit. Also monitor WAL, backups, disk growth and recovery time. Free space is a metric only. There is no low-space warning. Positive net content growth stops at 5% free with a generic save failure. The optional aggregate logical ceiling is unset pending deployment sizing. Reserve space for recovery and maintenance. The free-space check cannot guarantee safety against simultaneous external disk users.

## Database changes

Back up first and stop writers before schema changes. The adapter owns the storage_* tables, storage_measure view and meter_* triggers outside Drizzle's domain schema. Review generated migration SQL. Preserve storage_budget and storage_exports across changes. Drop the measurement view before rebuilding referenced SQLite tables and invalidate storage_version after an offline data import to force remeasurement on startup. Never run direct content SQL while serving requests. Compare balances against a clean backfill before reopening traffic.

For PostgreSQL replace src/db/storage.ts and the SQLite writer adapter. Use transaction-local changed rows, lock affected owner totals and budgets in consistent order and serialize the global ceiling check. Do not port SQLite's shared dirty table or delta reset directly to a multi-writer database. Use byte lengths for text, bigint for bytes and millisecond times, and fractional counters. Move physical capacity monitoring to database infrastructure. Require separate PostgreSQL clients and application processes to demonstrate one winner at the last available byte, one winner for each challenge, and no double-spending of the final write or export token. Re-run the independent process races, rollback, cascade, retention, authorization and backup tests against the new adapter before switching traffic.
