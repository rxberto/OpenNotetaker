import { ERROR_KINDS, RECORDING_STATUSES, USAGE_KINDS } from "@opennotetaker/core";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Full-text search column (filled from transcript text; see docs/ARCHITECTURE.md → Chat). */
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const id = () => uuid().primaryKey().defaultRandom();
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** Money in EUR with enough precision for per-token costs. */
const eur = () => numeric({ precision: 12, scale: 6, mode: "number" });

export const recordingStatus = pgEnum("recording_status", RECORDING_STATUSES);
export const errorKind = pgEnum("error_kind", ERROR_KINDS);
export const recordingSource = pgEnum("recording_source", ["plaud", "upload", "api"]);
export const storageKind = pgEnum("storage_kind", ["drive", "local", "s3"]);
// "telegram" is a leftover value (dropped from the plan); Postgres enums can't easily remove values.
export const integrationProvider = pgEnum("integration_provider", ["google", "plaud", "telegram"]);
export const actionItemStatus = pgEnum("action_item_status", ["open", "done"]);
export const messageRole = pgEnum("message_role", ["system", "user", "assistant"]);
export const usageKind = pgEnum("usage_kind", USAGE_KINDS);

// ── Users & settings ────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: id(),
  email: text().notNull().unique(),
  name: text(),
  timezone: text().notNull().default("Europe/Madrid"),
  createdAt: createdAt(),
});

export const userSettings = pgTable("user_settings", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Free text: who I am, clients, jargon. Used as analysis context. */
  contextProfile: text().notNull().default(""),
  glossary: text().array().notNull().default(sql`'{}'::text[]`),
  analysisLanguage: text().notNull().default("es"),
  /** UI language: "es" | "en"; null = follow the browser. */
  locale: text(),
  /** student | executive | sales | calls | professional | creator | personal | other */
  persona: text(),
  /** What they mainly record (classes, client meetings, phone calls…), free tags. */
  useCases: text().array().notNull().default(sql`'{}'::text[]`),
  onboardedAt: timestamp({ withTimezone: true }),
  notifyOnDone: boolean().notNull().default(true),
  autoCalendar: boolean().notNull().default(false),
  /** SHA-256 of the private calendar subscription token (the URL is shown once). */
  calendarFeedHash: text().unique(),
  deleteFromSourceAfterArchive: boolean().notNull().default(false),
  /**
   * Plaud recordings are transcribed and analysed as soon as they arrive. Off: they are only
   * downloaded and wait for the user's "Generate" (nothing is spent until then).
   */
  autoProcessPlaud: boolean().notNull().default(true),
  /** Copy every finished recording to Google Drive (audio + .md + PDF). Off until enabled. */
  archiveToDrive: boolean().notNull().default(false),
  /** Admins only: also upload the nightly encrypted database backup to their Drive. */
  backupToDrive: boolean().notNull().default(false),
  /** The secondary "OpenNotetaker" calendar created with calendar.app.created. */
  googleCalendarId: text(),
  /**
   * The user's own voiceprint (speaker embedding), only with their explicit consent, to name
   * them automatically in new recordings. Biometric data: envelope-encrypted (context
   * `voice:<userId>`), computed and used only on this server, deleted on request.
   * Never created for anyone else.
   */
  voiceprint: text(),
  voiceprintAt: timestamp({ withTimezone: true }),
  updatedAt: updatedAt(),
});

export const integrations = pgTable(
  "integrations",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: integrationProvider().notNull(),
    /** AES-256-GCM ciphertext (APP_ENCRYPTION_KEY). Never store tokens in plain text. */
    encryptedTokens: text().notNull(),
    scopes: text().array().notNull().default(sql`'{}'::text[]`),
    status: text().notNull().default("active"),
    lastSyncAt: timestamp({ withTimezone: true }),
    cursor: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex().on(t.userId, t.provider)],
);

/** Tasks/deadlines the user confirmed into Google Calendar (one event per item, never twice). */
export const calendarLinks = pgTable(
  "calendar_links",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Calendar item uid: task-<id> | deadline-<recordingId>-<index>. */
    itemUid: text().notNull(),
    eventId: text().notNull(),
    htmlLink: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex().on(t.userId, t.itemUid)],
);

export const ingestTokens = pgTable("ingest_tokens", {
  id: id(),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  /** SHA-256 of the token; the token itself is shown once and never stored. */
  tokenHash: text().notNull().unique(),
  label: text().notNull(),
  /**
   * What the token can do, and nothing else: "ingest" uploads audio (iOS Shortcut, scripts),
   * "mcp" reads the user's recordings from Claude (read-only connector).
   */
  scope: text().$type<"ingest" | "mcp">().notNull().default("ingest"),
  lastUsedAt: timestamp({ withTimezone: true }),
  revokedAt: timestamp({ withTimezone: true }),
  createdAt: createdAt(),
});

// ── Recordings & pipeline outputs ───────────────────────────────────────────

export const recordings = pgTable(
  "recordings",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: recordingSource().notNull(),
    /** Source-side ID (Plaud file id) or the audio SHA-256 for uploads. */
    externalId: text().notNull(),
    title: text(),
    recordedAt: timestamp({ withTimezone: true }),
    durationS: real(),
    language: text(),
    status: recordingStatus().notNull().default("discovered"),
    errorKind: errorKind(),
    /** Short technical message only: never transcript or prompt content. */
    errorMsg: text(),
    audioSha256: text(),
    audioMime: text(),
    audioBytes: bigint({ mode: "number" }),
    storage: storageKind(),
    audioRef: text(),
    notifiedAt: timestamp({ withTimezone: true }),
    /** Last successful copy to Google Drive (null = never archived). */
    archivedAt: timestamp({ withTimezone: true }),
    /** Pinned to the top of the lists (null = not pinned). */
    pinnedAt: timestamp({ withTimezone: true }),
    /**
     * Imported while automatic processing was off: the audio is downloaded but nothing is
     * transcribed or analysed (nor paid for) until the user presses "Generate".
     */
    awaitingGenerate: boolean().notNull().default(false),
    /**
     * Names the user gave to speakers of this recording (label → name). They win over the AI's
     * suggestions everywhere (transcript, PDF, Drive notes, chat) and survive re-analysis.
     */
    speakerNames: jsonb().$type<Record<string, string>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex().on(t.userId, t.source, t.externalId),
    index().on(t.userId, t.recordedAt.desc()),
    index().on(t.status),
  ],
);

// ── Sharing (like Google Drive: people and/or anyone with the link) ─────────

/** What a shared recording shows. Audio is off unless the owner turns it on. */
export type SharePartsValue = {
  summary: boolean;
  report: boolean;
  tasks: boolean;
  infographic: boolean;
  transcript: boolean;
  audio: boolean;
};

export const shareAccess = pgEnum("share_access", ["restricted", "anyone"]);

/**
 * One share per recording. The link token is never stored: it is an HMAC of `linkNonce` with
 * a key derived from APP_ENCRYPTION_KEY, and only its SHA-256 is kept to look it up. New link
 * = new nonce (the old link stops working).
 */
export const recordingShares = pgTable("recording_shares", {
  id: id(),
  recordingId: uuid()
    .notNull()
    .unique()
    .references(() => recordings.id, { onDelete: "cascade" }),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  linkNonce: text().notNull(),
  tokenHash: text().notNull().unique(),
  access: shareAccess().notNull().default("restricted"),
  parts: jsonb().$type<SharePartsValue>().notNull(),
  /** After this moment nobody but the owner can open it (null = no expiry). */
  expiresAt: timestamp({ withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** People the owner added (they sign in with Google to prove who they are; no account). */
export const recordingSharePeople = pgTable(
  "recording_share_people",
  {
    shareId: uuid()
      .notNull()
      .references(() => recordingShares.id, { onDelete: "cascade" }),
    email: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.shareId, t.email] }), index().on(t.email)],
);

/**
 * Who opened the shared page and when: the email when the viewer signed in, otherwise an
 * anonymous random visitor id (cookie). No IP addresses or user agents are stored.
 */
export const recordingShareViews = pgTable(
  "recording_share_views",
  {
    id: id(),
    shareId: uuid()
      .notNull()
      .references(() => recordingShares.id, { onDelete: "cascade" }),
    email: text(),
    visitorId: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.shareId, t.createdAt.desc())],
);

export type Segment = { start: number; end: number; speaker: string; text: string };

export const transcripts = pgTable(
  "transcripts",
  {
    id: id(),
    recordingId: uuid()
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    provider: text().notNull(),
    model: text().notNull(),
    language: text(),
    text: text().notNull(),
    segments: jsonb().$type<Segment[]>().notNull(),
    /**
     * Why this provider transcribed it: primary, long_audio (routed to the provider that takes
     * the whole file), failover (the other one failed), quality (re-run after a defect), manual.
     */
    route: text(),
    /** Maintained by Postgres (stored generated column): always in sync, nothing to backfill. */
    search: tsvector().generatedAlwaysAs(sql`to_tsvector('spanish', coalesce("text", ''))`),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.recordingId, t.provider, t.model), index().using("gin", t.search)],
);

/**
 * Paid transcription chunks, written (with their ledger row) as soon as each provider call
 * succeeds, so a retry after a later chunk fails never pays for the same audio twice.
 * Deleted once the full transcript is stored.
 */
export const transcriptChunks = pgTable(
  "transcript_chunks",
  {
    id: id(),
    recordingId: uuid()
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    provider: text().notNull(),
    model: text().notNull(),
    startS: real().notNull(),
    durationS: real().notNull(),
    language: text(),
    segments: jsonb().$type<Segment[]>().notNull(),
    costEur: eur().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.recordingId, t.provider, t.model, t.startS, t.durationS)],
);

/**
 * Every paid speech-to-text call, written BEFORE the request and closed after it. A call that
 * never returns a transcript (timeout, crash, deploy, unparseable answer) may still be billed by
 * the provider: those rows are the "possible spend" the ledger can't see. They cap retries per
 * chunk and count towards the monthly budget (docs/ARCHITECTURE.md → Gasto).
 */
/** started → ok | rejected (provider said no: not billed) | lost (no usable answer: maybe billed). */
export const sttAttemptStatus = pgEnum("stt_attempt_status", ["started", "ok", "rejected", "lost"]);
export const sttAttempts = pgTable(
  "stt_attempts",
  {
    id: id(),
    recordingId: uuid().references(() => recordings.id, { onDelete: "set null" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text().notNull(),
    model: text().notNull(),
    startS: real().notNull(),
    durationS: real().notNull(),
    status: sttAttemptStatus().notNull().default("started"),
    /** List price of the request (what the provider would bill if it processed it). */
    estimatedCostEur: eur().notNull(),
    /** Short error message only (HTTP status, "network error"): never content. */
    error: text(),
    createdAt: createdAt(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index().on(t.recordingId, t.provider, t.model, t.startS, t.durationS),
    index().on(t.createdAt.desc()),
  ],
);

/** One transcription at a time per recording (pg-boss singleton keys don't deduplicate here). */
export const sttLocks = pgTable("stt_locks", {
  recordingId: uuid()
    .primaryKey()
    .references(() => recordings.id, { onDelete: "cascade" }),
  holder: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
});

/**
 * "Highlight": a moment the user marked while listening; the model found where that idea started
 * and ended and summed it up. Private to the owner (never shared, never in another user's view).
 */
export const highlights = pgTable(
  "highlights",
  {
    id: id(),
    recordingId: uuid()
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The second the user tapped. */
    t: real().notNull(),
    startS: real().notNull(),
    endS: real().notNull(),
    title: text().notNull(),
    summary: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.recordingId, t.startS)],
);

/**
 * Photos placed on the recording's timeline (a slide, a whiteboard): stored without metadata,
 * explained by the model in the context of what was being said at that minute. Owner-only.
 */
export const photos = pgTable(
  "photos",
  {
    id: id(),
    recordingId: uuid()
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Second of the recording it belongs to. */
    t: real().notNull(),
    ref: text().notNull(),
    mime: text().notNull(),
    bytes: integer().notNull(),
    /** EXIF orientation (1–8), kept as a number so the image can be shown upright. */
    orientation: integer().notNull().default(1),
    /** The model's explanation; null until the worker has written it. */
    caption: text(),
    /** pending → done | skipped (monthly cap, no vision model) | failed (no retry). */
    captionStatus: text()
      .$type<"pending" | "done" | "skipped" | "failed">()
      .notNull()
      .default("pending"),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.recordingId, t.t)],
);

export const analyses = pgTable(
  "analyses",
  {
    id: id(),
    recordingId: uuid()
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    model: text().notNull(),
    promptVersion: text().notNull(),
    /** AnalysisV1 (packages/prompts), validated with Zod before insert. */
    data: jsonb().notNull(),
    /** Computed locally from segments, never by the LLM. */
    speakerStats: jsonb(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.recordingId, t.promptVersion), index().using("gin", t.data)],
);

export const actionItems = pgTable(
  "action_items",
  {
    id: id(),
    recordingId: uuid()
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    text: text().notNull(),
    owner: text(),
    dueDate: date(),
    status: actionItemStatus().notNull().default("open"),
    calendarEventId: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.recordingId)],
);

export const people = pgTable(
  "people",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    aliases: text().array().notNull().default(sql`'{}'::text[]`),
    notes: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const speakers = pgTable(
  "speakers",
  {
    id: id(),
    recordingId: uuid()
      .notNull()
      .references(() => recordings.id, { onDelete: "cascade" }),
    /** Provider label: S1, S2… */
    label: text().notNull(),
    displayName: text(),
    personId: uuid().references(() => people.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex().on(t.recordingId, t.label)],
);

// ── Chat ────────────────────────────────────────────────────────────────────

export const chats = pgTable(
  "chats",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** null = global chat across all recordings. */
    recordingId: uuid().references(() => recordings.id, { onDelete: "cascade" }),
    /** Global chat limited to these recordings (null = all of them). */
    scope: uuid().array(),
    title: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt.desc())],
);

/** A recording the answer may cite as [R2] / [R2 12:31] (global chat). */
export type Citation = { ref: string; recordingId: string; title: string };

export const messages = pgTable(
  "messages",
  {
    id: id(),
    chatId: uuid()
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    role: messageRole().notNull(),
    content: text().notNull(),
    citations: jsonb().$type<Citation[]>(),
    model: text(),
    inputTokens: integer(),
    outputTokens: integer(),
    costEur: eur(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.chatId, t.createdAt)],
);

// ── Instance secrets ────────────────────────────────────────────────────────

/** Instance-wide generated secrets (e.g. VAPID keys). `value` is AES-256-GCM encrypted. */
export const appSecrets = pgTable("app_secrets", {
  key: text().primaryKey(),
  value: text().notNull(),
  /** Non-secret companion value (e.g. the VAPID public key), stored in clear. */
  publicValue: text(),
  createdAt: createdAt(),
});

// ── AI providers (managed from Settings by admins) ──────────────────────────

export const aiProvider = pgEnum("ai_provider", ["anthropic", "openai", "mistral", "elevenlabs"]);

/**
 * One API key per provider, envelope-encrypted (core/crypto sealSecret) with
 * APP_ENCRYPTION_KEY and bound to `provider:<name>`. Write-only: the UI only ever sees
 * `hint` (last 4 chars) and `fingerprint`.
 */
export const providerCredentials = pgTable("provider_credentials", {
  provider: aiProvider().primaryKey(),
  sealedKey: text().notNull(),
  hint: text().notNull(),
  fingerprint: text().notNull(),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
  lastVerifiedAt: timestamp({ withTimezone: true }),
  lastVerifiedOk: boolean(),
});

/** Instance-wide AI choices (single row, id = 1). Env vars still take precedence. */
export const aiSettings = pgTable("ai_settings", {
  id: integer().primaryKey().default(1),
  llmProvider: aiProvider().notNull().default("anthropic"),
  llmModel: text().notNull().default("claude-sonnet-5-5"),
  transcriptionProvider: aiProvider().notNull().default("mistral"),
  transcriptionModel: text().notNull().default("voxtral-small-transcribe-3"),
  /**
   * single: only the chosen provider. hybrid (needs both Mistral and ElevenLabs keys): long
   * recordings go to the provider that takes the whole file, the other one is the failover,
   * and an objectively broken transcript is redone once.
   */
  transcriptionMode: text().notNull().default("single"),
  /** Monthly spend cap in EUR across providers; null = no cap. */
  monthlyBudgetEur: eur(),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});

/**
 * Where the real (billed) spend comes from. Today only Anthropic exposes it to non-Enterprise
 * accounts, through its Usage and Cost Analytics API with an Admin API key (read-only use).
 * The key is envelope-encrypted like provider keys (context `billing:<provider>`).
 */
export const billingSources = pgTable("billing_sources", {
  provider: text().primaryKey(),
  sealedAdminKey: text().notNull(),
  hint: text().notNull(),
  /** The API key whose spend we read (matched to the key OpenNotetaker uses). */
  apiKeyId: text(),
  apiKeyName: text(),
  lastSyncAt: timestamp({ withTimezone: true }),
  lastSyncOk: boolean(),
  /** Short, content-free reason when the last sync failed. */
  lastError: text(),
  /** Billed data is complete up to here (the provider's `data_refreshed_at`). */
  dataRefreshedAt: timestamp({ withTimezone: true }),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});

/** Billed spend per UTC day, as reported by the provider (USD, after discounts). */
export const billingDays = pgTable(
  "billing_days",
  {
    provider: text().notNull(),
    day: date({ mode: "string" }).notNull(),
    amountUsd: numeric({ precision: 14, scale: 6, mode: "number" }).notNull(),
    listAmountUsd: numeric({ precision: 14, scale: 6, mode: "number" }).notNull(),
    fetchedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.day] })],
);

/** Daily USD→EUR reference rate (ECB), used to convert provider charges. */
export const fxRates = pgTable("fx_rates", {
  day: date({ mode: "string" }).primaryKey(),
  usdToEur: numeric({ precision: 10, scale: 6, mode: "number" }).notNull(),
  source: text().notNull(),
  fetchedAt: createdAt(),
});

/** Nightly encrypted pg_dump runs (local volume, optionally the admin's Drive). */
export const backupRuns = pgTable(
  "backup_runs",
  {
    id: id(),
    /** File name: opennotetaker-AAAA-MM-DD.dump.enc */
    name: text().notNull(),
    status: text().notNull(), // ok | failed
    bytes: bigint({ mode: "number" }),
    /** Also uploaded to Drive (admin's account). */
    drive: boolean().notNull().default(false),
    /** Short technical message only. */
    error: text(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    finishedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.finishedAt.desc())],
);

/** Security-relevant changes (who/what/when). Never stores secret values. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    action: text().notNull(),
    target: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt.desc())],
);

// ── Costs & notifications ───────────────────────────────────────────────────

export const usageLedger = pgTable(
  "usage_ledger",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recordingId: uuid().references(() => recordings.id, { onDelete: "set null" }),
    provider: text().notNull(),
    kind: usageKind().notNull(),
    units: numeric({ precision: 14, scale: 3, mode: "number" }).notNull(),
    unit: text().notNull(),
    costEur: eur().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt.desc()), index().on(t.recordingId)],
);

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: id(),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text().notNull().unique(),
  keys: jsonb().$type<{ p256dh: string; auth: string }>().notNull(),
  createdAt: createdAt(),
});
