import { defineRelations, sql } from "drizzle-orm";
import {
  check, index, integer, primaryKey, doublePrecision, boolean, timestamp, bigint, pgTable, text, uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const id = () => integer("id").primaryKey().generatedByDefaultAsIdentity();
const flag = (name: string) => boolean(name).notNull().default(false);
const required = (name: string) => text(name).notNull();
const blank = (name: string) => required(name).default("");
const cascade = { onDelete: "cascade" } as const;
const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow()
    .$onUpdate(() => new Date()),
});
const nonblank = (name: string, column: AnyPgColumn) =>
  check(name, sql`length(trim(${column})) > 0`);

export const users = pgTable("users", {
  id: id(),
  username: required("username"),
  email: required("email"),
  emailVerified: flag("email_verified"),
  image: text("image"),
  ...timestamps(),
}, t => [
  uniqueIndex("users_username").on(sql`lower(${t.username} collate "pg_c_utf8")`),
  uniqueIndex("users_email").on(sql`lower(${t.email} collate "pg_c_utf8")`),
  nonblank("username_required", t.username),
  nonblank("email_required", t.email),
]);

const userId = () => integer("user_id").notNull().references(() => users.id, cascade);

export const emailChallenges = pgTable("email_challenges", {
  id: id(),
  token: required("token_hash").unique(),
  proof: required("code_mac"),
  emailKey: text("email_key"),
  userId: integer("user_id").references(() => users.id, cascade),
  attempts: integer("attempts").notNull().default(0),
  expires: bigint("expires_at", { mode: "number" }).notNull(),
}, t => [index("email_expiry").on(t.expires), uniqueIndex("code_email").on(t.emailKey), uniqueIndex("code_user").on(t.userId)]);

export const passwordResets = pgTable("password_resets", {
  id: id(),
  userId: userId(),
  token: required("token_hash").unique(),
  binding: required("credential_binding"),
  expires: bigint("expires_at", { mode: "number" }).notNull(),
}, t => [index("reset_expiry").on(t.expires), uniqueIndex("one_reset").on(t.userId)]);

export const emailFactors = pgTable("email_factors", {
  userId: userId().primaryKey(),
});
export const authBuckets = pgTable("auth_buckets", {
  key: text("key").primaryKey(),
  started: bigint("started", { mode: "number" }).notNull(),
  hits: doublePrecision("hits").notNull(),
  strikes: integer("strikes").notNull(),
  until: bigint("blocked_until", { mode: "number" }).notNull(),
  touched: bigint("touched", { mode: "number" }).notNull(),
}, t => [index("bucket_age").on(t.touched)]);
export const authAudit = pgTable("auth_audit", {
  id: id(),
  time: bigint("time", { mode: "number" }).notNull(),
  subject: required("subject"),
  network: required("network"),
  action: required("action"),
  outcome: required("outcome"),
}, t => [index("audit_age").on(t.time), index("audit_network").on(t.network, t.time)]);

export const accounts = pgTable("accounts", {
  id: id(),
  userId: userId(),
  accountId: required("account_id"),
  providerId: required("provider_id"),
  password: text("password_hash"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true, precision: 3 }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true, precision: 3 }),
  scope: text("scope"),
  ...timestamps(),
}, t => [
  index("accounts_user").on(t.userId),
  uniqueIndex("accounts_provider").on(t.providerId, t.accountId),
]);

export const sessions = pgTable("sessions", {
  id: id(),
  userId: userId(),
  token: required("token").unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true, precision: 3 }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  ...timestamps(),
}, t => [index("sessions_user").on(t.userId)]);

export const verifications = pgTable("verifications", {
  id: id(),
  identifier: required("identifier"),
  value: required("value"),
  expiresAt: timestamp("expires_at", { withTimezone: true, precision: 3 }).notNull(),
  ...timestamps(),
}, t => [index("verifications_identifier").on(t.identifier)]);

const owned = () => ({
  id: id(),
  ownerId: integer("owner_id").notNull().references(() => users.id, cascade),
  name: required("name"),
  image: blank("image"),
});

export const sheets = pgTable("sheets", {
  ...owned(),
  revision: bigint("revision", { mode: "number" }).notNull().default(0),
  system: text("system"),
  isBlueprint: flag("is_blueprint"),
  ...timestamps(),
}, t => [
  index("sheets_owner").on(t.ownerId),
  check("valid_sheet", sql`length(trim(name)) > 0 AND ((is_blueprint AND system IS NULL) OR (NOT is_blueprint AND system IS NOT NULL AND length(trim(system)) > 0))`),
]);

export const categories = pgTable("categories", {
  id: id(),
  sheetId: integer("sheet_id").notNull().references(() => sheets.id, cascade),
  name: required("name"),
  icon: blank("icon"),
  sortOrder: bigint("sort_order", { mode: "number" }).notNull().default(0),
}, t => [
  index("categories_sheet").on(t.sheetId, t.sortOrder),
  nonblank("category_name", t.name),
]);

export const sections = pgTable("sections", {
  id: id(),
  categoryId: integer("category_id").notNull().references(() => categories.id, cascade),
  name: required("name"),
  colour: required("colour"),
  icon: blank("icon"),
  sortOrder: bigint("sort_order", { mode: "number" }).notNull().default(0),
}, t => [
  index("sections_category").on(t.categoryId, t.sortOrder),
  nonblank("section_name", t.name),
]);

const element = () => ({
  sortOrder: bigint("sort_order", { mode: "number" }).notNull().default(0),
  id: id(),
  sectionId: integer("section_id").notNull().references(() => sections.id, cascade),
  name: required("name"),
  colour: required("colour"),
  icon: blank("icon"),
});

// Variables and all maximums are recomputed on each sheet evaluation.
const attribute = () => ({
  ...element(),
  identifier: required("identifier"),
  hasMaximum: flag("has_maximum"),
  type: required("type").default("STANDARD"),
  bar: flag("bar"),
});

function attributeChecks(prefix: string, t: {
  name: AnyPgColumn; identifier: AnyPgColumn; bar: AnyPgColumn;
  hasMaximum: AnyPgColumn; sectionId: AnyPgColumn;
}) {
  return [
    index(prefix + "_section").on(t.sectionId, t.name),
    nonblank(prefix + "_name", t.name),
    check(prefix + "_identifier", sql`${t.identifier} COLLATE "C" ~ '^[a-z_][a-z0-9_]*$'`),
    check(prefix + "_bar", sql`NOT ${t.bar} OR ${t.hasMaximum}`),
  ];
}

export const statistics = pgTable("statistics", {
  ...attribute(),
  value: doublePrecision("value").notNull().default(0),
}, t => [...attributeChecks("statistics", t), check("finite_value", sql`value > '-Infinity' AND value < 'Infinity'`)]);

export const variables = pgTable("variables", {
  ...attribute(),
  hidden: flag("hidden"),
}, t => attributeChecks("variables", t));

const states = ["ALWAYS ENABLED", "ALWAYS DISABLED", "ENABLED", "DISABLED"] as const;

export const events = pgTable("events", {
  ...element(),
  subtitle: blank("subtitle"),
  description: blank("description"),
  functionCode: blank("function_code"),
  hideDescription: flag("hide_description"),
  hidden: flag("hidden"),
}, t => [
  index("events_section").on(t.sectionId, t.name),
  nonblank("event_name", t.name),
]);

export const features = pgTable("features", {
  ...element(),
  subtitle: blank("subtitle"),
  description: blank("description"),
  functionCode: blank("function_code"),
  hideDescription: flag("hide_description"),
  hidden: flag("hidden"),
  activationState: text("activation_state", { enum: states }).notNull().default(states[0]),
  executionOrder: bigint("execution_order", { mode: "number" }).notNull().default(0),
}, t => [
  index("features_section").on(t.sectionId, t.name),
  nonblank("feature_name", t.name),
  check("feature_state", sql`${t.activationState} IN ('ALWAYS ENABLED','ALWAYS DISABLED','ENABLED','DISABLED')`),
]);

export const sheetAccess = pgTable("sheet_access", {
  userId: integer("user_id").notNull().references(() => users.id, cascade),
  sheetId: integer("sheet_id").notNull().references(() => sheets.id, cascade),
  writeAccess: flag("write_access"),
}, t => [
  primaryKey({ columns: [t.userId, t.sheetId] }),
  index("access_sheet").on(t.sheetId),
]);

export const parties = pgTable("parties", {
  ...owned(),
  colour: required("colour"),
}, t => [
  index("parties_owner").on(t.ownerId),
  nonblank("party_name", t.name),
]);

export const characterPartyLinks = pgTable("character_party_links", {
  characterId: integer("character_id").notNull().references(() => sheets.id, cascade),
  partyId: integer("party_id").notNull().references(() => parties.id, cascade),
}, t => [
  primaryKey({ columns: [t.characterId, t.partyId] }),
  index("links_party").on(t.partyId),
]);

export const relations = defineRelations({
  emailChallenges, passwordResets,
  users, accounts, sessions, sheets, categories, sections, statistics, variables, features, events,
  sheetAccess, parties, characterPartyLinks,
}, r => ({
  emailChallenges: { user: r.one.users({ from: r.emailChallenges.userId, to: r.users.id }) },
  passwordResets: { user: r.one.users({ from: r.passwordResets.userId, to: r.users.id }) },
  accounts: {
    user: r.one.users({ from: r.accounts.userId, to: r.users.id, optional: false }),
  },
  sessions: {
    user: r.one.users({ from: r.sessions.userId, to: r.users.id, optional: false }),
  },
  users: {
    emailChallenges: r.many.emailChallenges(),
    passwordResets: r.many.passwordResets(),
    accounts: r.many.accounts(),
    sessions: r.many.sessions(),
    sheets: r.many.sheets(),
    parties: r.many.parties(),
    access: r.many.sheetAccess(),
  },
  sheets: {
    owner: r.one.users({ from: r.sheets.ownerId, to: r.users.id, optional: false }),
    categories: r.many.categories(),
    access: r.many.sheetAccess(),
    partyLinks: r.many.characterPartyLinks(),
  },
  categories: {
    sheet: r.one.sheets({ from: r.categories.sheetId, to: r.sheets.id, optional: false }),
    sections: r.many.sections(),
  },
  sections: {
    category: r.one.categories({ from: r.sections.categoryId, to: r.categories.id, optional: false }),
    statistics: r.many.statistics(),
    variables: r.many.variables(),
    features: r.many.features(),
    events: r.many.events(),
  },
  statistics: {
    section: r.one.sections({ from: r.statistics.sectionId, to: r.sections.id, optional: false }),
  },
  variables: {
    section: r.one.sections({ from: r.variables.sectionId, to: r.sections.id, optional: false }),
  },
  events: {
    section: r.one.sections({ from: r.events.sectionId, to: r.sections.id, optional: false }),
  },
  features: {
    section: r.one.sections({ from: r.features.sectionId, to: r.sections.id, optional: false }),
  },
  sheetAccess: {
    user: r.one.users({ from: r.sheetAccess.userId, to: r.users.id, optional: false }),
    sheet: r.one.sheets({ from: r.sheetAccess.sheetId, to: r.sheets.id, optional: false }),
  },
  parties: {
    owner: r.one.users({ from: r.parties.ownerId, to: r.users.id, optional: false }),
    characterLinks: r.many.characterPartyLinks(),
  },
  characterPartyLinks: {
    character: r.one.sheets({ from: r.characterPartyLinks.characterId, to: r.sheets.id, optional: false }),
    party: r.one.parties({ from: r.characterPartyLinks.partyId, to: r.parties.id, optional: false }),
  },
}));

// Derived data and rate budgets are excluded from logical content charges.
const amount = (name: string) => bigint(name, { mode: "number" }).notNull();
export const identifiers = pgTable("sheet_identifiers", {
  sheetId: integer("sheet_id").notNull().references(() => sheets.id, cascade),
  identifier: required("identifier"),
  kind: required("kind"),
  ref: integer("ref").notNull(),
}, t => [primaryKey({ columns: [t.sheetId, t.identifier] }),
  uniqueIndex("identifier_source").on(t.kind, t.ref)]);

export const storageItems = pgTable("storage_items", {
  kind: required("kind"), ref: required("ref"), sheet: integer("sheet"),
  owner: integer("owner").notNull(), bytes: amount("bytes"),
}, t => [primaryKey({ columns: [t.kind, t.ref] }), index("items_sheet").on(t.sheet)]);
export const storageChanges = pgTable("storage_changes", {
  xid: required("xid"), owner: integer("owner").notNull(), delta: amount("delta"),
}, t => [primaryKey({ columns: [t.xid, t.owner] })]);
export const storageTotals = pgTable("storage_totals", {
  owner: integer("owner").primaryKey(), bytes: amount("bytes"),
});
const budget = () => ({
  owner: integer("owner").primaryKey().references(() => users.id, cascade),
  debt: doublePrecision("debt").notNull(), tokens: doublePrecision("tokens").notNull(),
  touched: amount("touched"),
});
export const storageBudget = pgTable("storage_budget", budget());
export const storageExports = pgTable("storage_exports", budget());
export const infrastructure = pgTable("binder_infrastructure", { version: required("version").primaryKey() });
