// Server build settings. Do not import from client components or accept overrides
// from forms. Edit here and rebuild all instances together. Times are milliseconds.
const second = 1000, minute = 60 * second, day = 1440 * minute;
const MB = 1_000_000; // Decimal MB, including the account display.
export const storagePolicy = {
  accountBytes: 500 * MB, // Sheets, blueprints, parties and their content links only.
  softBytes: 20 * MB, // Net growth accumulates even for edits, but only bulk work is throttled.
  hardBytes: 50 * MB, // Shared maximum debt and raw restore request size (decimal bytes).
  largeBytes: 5 * MB, // Reject larger copies while above the soft threshold.
  drainMs: 90 * second, // Time to drain one soft bucket.
  burst: 10, // Whole sheets and copied subtrees per full token bucket.
  refillMs: 10 * second, // Time to refill the entire action bucket.
  pressuredBurst: 2, // Same interval when over the soft threshold.
  // No physical disk size assumed. Keep a reserve relative to the SQLite volume.
  minimumFreeFraction: 0.05,
  warnFreeFraction: 0.15,
  warningInterval: 5 * minute, // Throttle repeated low-space messages per process.
  aggregateBytes: null as number | null, // Optional logical ceiling across all owners.
  streamChars: 16384, // Bound serialization chunks, including individual long descriptions.
  busyMs: 5000, // SQLite lock wait across processes.
} as const;

// Exports have their own ledger. A single oversized export can start from empty.
export const exportPolicy = { ...storagePolicy }; // Override burst, byte thresholds or timings here.
export const maintenanceInterval = 5 * minute; // Operator-run monitoring and cleanup loop
export const authPolicy = {
  ttl: 10 * minute, // Challenge lifetime
  codeAttempts: 3,
  window: 10 * second, // Identity and service window, first non-mail cooldown
  attempts: 3, verificationAttempts: 9,
  accountAttempts: 8, // Authenticated settings actions
  service: 300, mailService: 30, // Absolute checks per window, regardless of trust
  network: 30, networkWindow: 20 * second, // Shared, weighted across identities
  publicMail: 4, // Reserve remaining deliveries for password-verified flows.
  mail: 6, mailWindow: 2 * minute, // Shared recipient budget across all code and reset flows
  maxCooldown: 15 * minute, decay: 30 * minute, maxStrikes: 8,
  sprayWindow: 5 * minute, sprayTargets: 10, // Distinct failed login targets
  probeWindow: 5 * minute, // Maximum age of deployment check events
  trustWindow: 30 * minute, // Success credit is limited to this subject and source
  firstSuccessWeight: 0.5, mailNetworkWeight: 0.25, // Mail also has a separate hard recipient cap
  trustedWeight: 0.25, // Keep a nonzero cost even for known-good activity
  maxAuditRows: 100000, // Operational ceiling, tune against measured retention volume
  retention: 30 * day, bucketRetention: day, deviceSeconds: day / second,
  mailTimeout: 10 * second, breachTimeout: 5 * second, // Provider request deadlines
  minPassword: 15, maxPassword: 256, // Unicode code points
  minUsername: 3, maxIdentity: 100, // Username or email limit
} as const;
