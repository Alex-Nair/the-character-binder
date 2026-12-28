import { defineRelations, sql } from "drizzle-orm";
import {
  check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

const id = () => integer("id").primaryKey({ autoIncrement: true });
const flag = (name: string) => integer(name, { mode: "boolean" }).notNull().default(false);
const required = (name: string) => text(name).notNull();
const blank = (name: string) => required(name).default("");
const cascade = { onDelete: "cascade" } as const;
const timestamps = () => ({
  createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`)
    .$onUpdate(() => new Date()),
});
const nonblank = (name: string, column: AnySQLiteColumn) =>
  check(name, sql`length(trim(${column})) > 0`);

export const users = sqliteTable("users", {
  id: id(),
  username: required("username"),
  email: required("email"),
  emailVerified: flag("email_verified"),
  image: text("image"),
  ...timestamps(),
}, t => [
  uniqueIndex("users_username").on(sql`${t.username} COLLATE NOCASE`),
  uniqueIndex("users_email").on(sql`${t.email} COLLATE NOCASE`),
  nonblank("username_required", t.username),
  nonblank("email_required", t.email),
]);

const userId = () => integer("user_id").notNull().references(() => users.id, cascade);

export const emailChallenges = sqliteTable("email_challenges", {
  id: id(),
  token: required("token_hash").unique(),
  proof: required("code_mac"),
  emailKey: text("email_key"),
  userId: integer("user_id").references(() => users.id, cascade),
  attempts: integer("attempts").notNull().default(0),
  expires: integer("expires_at").notNull(),
}, t => [index("email_expiry").on(t.expires), uniqueIndex("code_email").on(t.emailKey), uniqueIndex("code_user").on(t.userId)]);

export const passwordResets = sqliteTable("password_resets", {
  id: id(),
  userId: userId(),
  token: required("token_hash").unique(),
  binding: required("credential_binding"),
  expires: integer("expires_at").notNull(),
}, t => [index("reset_expiry").on(t.expires), uniqueIndex("one_reset").on(t.userId)]);

export const emailFactors = sqliteTable("email_factors", {
  userId: userId().primaryKey(),
});
export const authBuckets = sqliteTable("auth_buckets", {
  key: text("key").primaryKey(),
  started: integer("started").notNull(),
  hits: real("hits").notNull(),
  strikes: integer("strikes").notNull(),
  until: integer("blocked_until").notNull(),
  touched: integer("touched").notNull(),
}, t => [index("bucket_age").on(t.touched)]);
export const authAudit = sqliteTable("auth_audit", {
  id: id(),
  time: integer("time").notNull(),
  subject: required("subject"),
  network: required("network"),
  action: required("action"),
  outcome: required("outcome"),
}, t => [index("audit_age").on(t.time), index("audit_network").on(t.network, t.time)]);

export const accounts = sqliteTable("accounts", {
  id: id(),
  userId: userId(),
  accountId: required("account_id"),
  providerId: required("provider_id"),
  password: text("password_hash"),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  ...timestamps(),
}, t => [
  index("accounts_user").on(t.userId),
  uniqueIndex("accounts_provider").on(t.providerId, t.accountId),
]);

export const sessions = sqliteTable("sessions", {
  id: id(),
  userId: userId(),
  token: required("token").unique(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  ...timestamps(),
}, t => [index("sessions_user").on(t.userId)]);

export const verifications = sqliteTable("verifications", {
  id: id(),
  identifier: required("identifier"),
  value: required("value"),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  ...timestamps(),
}, t => [index("verifications_identifier").on(t.identifier)]);

const owned = () => ({
  id: id(),
  ownerId: integer("owner_id").notNull().references(() => users.id, cascade),
  name: required("name"),
  image: blank("image"),
});

export const sheets = sqliteTable("sheets", {
  ...owned(),
  revision: integer("revision").notNull().default(0),
  system: text("system"),
  isBlueprint: flag("is_blueprint"),
  ...timestamps(),
}, t => [
  index("sheets_owner").on(t.ownerId),
  check("valid_sheet", sql`length(trim(name)) > 0 AND is_blueprint = (system IS NULL) AND length(trim(system)) > 0`),
]);

export const categories = sqliteTable("categories", {
  id: id(),
  sheetId: integer("sheet_id").notNull().references(() => sheets.id, cascade),
  name: required("name"),
  icon: blank("icon"),
  sortOrder: integer("sort_order").notNull().default(0),
}, t => [
  index("categories_sheet").on(t.sheetId, t.sortOrder),
  nonblank("category_name", t.name),
]);

export const sections = sqliteTable("sections", {
  id: id(),
  categoryId: integer("category_id").notNull().references(() => categories.id, cascade),
  name: required("name"),
  colour: required("colour"),
  icon: blank("icon"),
  sortOrder: integer("sort_order").notNull().default(0),
}, t => [
  index("sections_category").on(t.categoryId, t.sortOrder),
  nonblank("section_name", t.name),
]);

const element = () => ({
  sortOrder: integer("sort_order").notNull().default(0),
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
  name: AnySQLiteColumn; identifier: AnySQLiteColumn; bar: AnySQLiteColumn;
  hasMaximum: AnySQLiteColumn; sectionId: AnySQLiteColumn;
}) {
  return [
    index(prefix + "_section").on(t.sectionId, t.name),
    nonblank(prefix + "_name", t.name),
    check(prefix + "_identifier", sql`${t.identifier} GLOB '[a-z_]*' AND ${t.identifier} NOT GLOB '*[^a-z0-9_]*'`),
    check(prefix + "_bar", sql`${t.bar} IN (0,1) AND ${t.hasMaximum} IN (0,1) AND ${t.bar} <= ${t.hasMaximum}`),
  ];
}

export const statistics = sqliteTable("statistics", {
  ...attribute(),
  value: real("value").notNull().default(0),
}, t => attributeChecks("statistics", t));

export const variables = sqliteTable("variables", {
  ...attribute(),
  hidden: flag("hidden"),
}, t => attributeChecks("variables", t));

const states = ["ALWAYS ENABLED", "ALWAYS DISABLED", "ENABLED", "DISABLED"] as const;

export const events = sqliteTable("events", {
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

export const features = sqliteTable("features", {
  ...element(),
  subtitle: blank("subtitle"),
  description: blank("description"),
  functionCode: blank("function_code"),
  hideDescription: flag("hide_description"),
  hidden: flag("hidden"),
  activationState: text("activation_state", { enum: states }).notNull().default(states[0]),
  executionOrder: integer("execution_order").notNull().default(0),
}, t => [
  index("features_section").on(t.sectionId, t.name),
  nonblank("feature_name", t.name),
  check("feature_state", sql`${t.activationState} IN ('ALWAYS ENABLED','ALWAYS DISABLED','ENABLED','DISABLED')`),
]);

export const sheetAccess = sqliteTable("sheet_access", {
  userId: integer("user_id").notNull().references(() => users.id, cascade),
  sheetId: integer("sheet_id").notNull().references(() => sheets.id, cascade),
  writeAccess: flag("write_access"),
}, t => [
  primaryKey({ columns: [t.userId, t.sheetId] }),
  index("access_sheet").on(t.sheetId),
]);

export const parties = sqliteTable("parties", {
  ...owned(),
  colour: required("colour"),
}, t => [
  index("parties_owner").on(t.ownerId),
  nonblank("party_name", t.name),
]);

export const characterPartyLinks = sqliteTable("character_party_links", {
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
