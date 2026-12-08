import { z } from "zod";

import { BACKUP } from "@/config/app";

import { newId } from "@/lib/id";

import { db, getMeta, setMeta, type CortexaDB } from "../local/db";
import { putBatch } from "../local/mutations";
import { getCurrentUserId } from "../session";
import { isNewer } from "../sync/syncEngine";
import { SYNC_TABLES, strategyOf } from "../sync/tables";
import { LOCAL_USER_ID, type SyncTableName } from "../types";

/**
 * Export everything / restore from a file (plan §8.G). The file is checked row by row against
 * the same limits as the database, so a damaged or edited backup can't jam sync later.
 */
const id = z.uuid();
const ts = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s)), "not a date");
const str = (max: number, min = 0) => z.string().min(min).max(max);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const owned = { id, user_id: z.string().max(64) };
const stamps = { created_at: ts, updated_at: ts };
const big = 2_147_483_647;

/** Unknown columns are dropped (z.object strips them). Profile settings aren't imported. */
const ROWS = {
  subjects: z.object({ ...owned, ...stamps, title: str(120, 1), color_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/), icon: str(40).nullable() }),
  lessons: z.object({
    ...owned, ...stamps, subject_id: id, title: str(160, 1), status: z.enum(["queued", "processing", "ready", "basic", "failed"]),
    error_message: str(1000).nullable(), generation_mode: z.enum(["ai", "byok", "no_ai"]).nullable(),
  }),
  sources: z.object({
    ...owned, ...stamps, lesson_id: id, source_type: z.enum(["pdf", "docx", "pptx", "txt", "image", "manual", "web", "youtube"]),
    file_hash: z.string().regex(/^[0-9a-f]{64}$/).nullable(), storage_path: str(512).nullable(),
    source_url: z.string().max(2048).regex(/^https?:\/\//).nullable().optional(), page_count: int(0, 50).nullable(), word_count: int(0, 15_000).nullable(),
  }),
  source_chunks: z.object({ ...owned, ...stamps, source_id: id, chunk_index: int(0, 999), heading: str(300).nullable(), text: str(20_000) }),
  reviewers: z.object({
    ...owned, ...stamps, lesson_id: id, summary_markdown: str(100_000),
    key_terms_json: z.array(z.object({ term: str(500), definition: str(4000) })).max(500), edited: z.boolean(),
  }),
  flashcards: z.object({
    ...owned, ...stamps, lesson_id: id, source_chunk_id: id.nullable(), front_text: str(2000, 1), back_text: str(4000, 1),
    fsrs_state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]), stability: z.number().min(0), difficulty: z.number().min(0),
    due_at: ts, reps: int(0, big), lapses: int(0, big), learning_steps: int(0, 100).optional(), last_reviewed_at: ts.nullable(),
    edited: z.boolean(), flagged: z.boolean(),
  }),
  flashcard_reviews: z.object({ ...owned, flashcard_id: id, rating: int(1, 4), reviewed_at: ts, elapsed_days: z.number() }),
  questions: z.object({
    ...owned, ...stamps, lesson_id: id, source_chunk_id: id.nullable(), subtopic: str(160).nullable(), question_type: z.enum(["mcq", "tf", "identification"]),
    prompt: str(2000, 1), options_json: z.array(str(1000)).max(20), correct_answer: str(1000), explanation: str(4000).nullable(),
    source_quote: str(1000).nullable(), edited: z.boolean(), flagged: z.boolean(),
  }),
  quiz_attempts: z.object({
    ...owned, subject_id: id, lesson_id: id.nullable(), mode: z.enum(["lesson_instant", "lesson_exam", "subject_exam", "weak_topics"]),
    score: int(0, big), total_questions: int(0, 200), started_at: ts, completed_at: ts.nullable(), updated_at: ts,
  }),
  quiz_attempt_answers: z.object({ ...owned, attempt_id: id, question_id: id, answer: str(1000).nullable(), is_correct: z.boolean(), time_ms: int(0, big).nullable(), created_at: ts }),
  flags: z.object({ ...owned, ...stamps, item_type: z.enum(["flashcard", "question", "reviewer"]), item_id: id, reason: str(500).nullable() }),
} satisfies Partial<Record<SyncTableName, z.ZodType>>;

type BackupTable = keyof typeof ROWS;
type Row = { id: string; user_id: string } & Record<string, unknown>;
const TABLES = SYNC_TABLES.map((t) => t.name).filter((n): n is BackupTable => n in ROWS); // parents first

/** Columns that point at another row: [column, table, required]. A dangling required link drops the row. */
const LINKS: Partial<Record<BackupTable, [string, BackupTable, boolean][]>> = {
  lessons: [["subject_id", "subjects", true]],
  sources: [["lesson_id", "lessons", true]],
  source_chunks: [["source_id", "sources", true]],
  reviewers: [["lesson_id", "lessons", true]],
  flashcards: [["lesson_id", "lessons", true], ["source_chunk_id", "source_chunks", false]],
  flashcard_reviews: [["flashcard_id", "flashcards", true]],
  questions: [["lesson_id", "lessons", true], ["source_chunk_id", "source_chunks", false]],
  quiz_attempts: [["subject_id", "subjects", true], ["lesson_id", "lessons", false]],
  quiz_attempt_answers: [["attempt_id", "quiz_attempts", true], ["question_id", "questions", true]],
};
const FLAG_TABLE = { flashcard: "flashcards", question: "questions", reviewer: "reviewers" } as const;

export type Backup = { format: string; version: number; exported_at: string; user_id: string; profile: Record<string, unknown> | null; tables: Record<BackupTable, Row[]> };

export async function exportBackup(database: CortexaDB = db): Promise<Backup> {
  const tables = {} as Backup["tables"];
  for (const t of TABLES) tables[t] = (await database.table(t).toArray()).map(({ synced_at, ...row }) => row as Row);
  const profile = (await database.profiles.toArray())[0] ?? null;
  return { format: BACKUP.format, version: BACKUP.version, exported_at: new Date().toISOString(), user_id: getCurrentUserId(), profile, tables };
}

export class BackupError extends Error {}

export type ImportSummary = { added: number; updated: number; unchanged: number; skipped: number; subjects: number };

/** Same input → same UUID, so importing a file twice never duplicates anything. */
async function derivedId(owner: string, oldId: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${owner}:${oldId}`))).slice(0, 16);
  h[6] = (h[6]! & 0x0f) | 0x80; // version 8 (custom), RFC 9562
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

export async function importBackup(text: string, database: CortexaDB = db): Promise<ImportSummary> {
  let file: Partial<Backup>;
  try {
    file = JSON.parse(text) as Partial<Backup>;
  } catch {
    throw new BackupError("This file isn't a Cortexa backup.");
  }
  if (!file || file.format !== BACKUP.format || typeof file.tables !== "object" || !file.tables) throw new BackupError("This file isn't a Cortexa backup.");
  if (typeof file.version !== "number" || file.version > BACKUP.version) throw new BackupError("This backup was made by a newer version of Cortexa. Reload the app, then try again.");

  const me = getCurrentUserId();
  const summary: ImportSummary = { added: 0, updated: 0, unchanged: 0, skipped: 0, subjects: 0 };

  // --- 1. Check every row ---
  const rows = {} as Record<BackupTable, Row[]>;
  for (const t of TABLES) {
    rows[t] = [];
    const list: unknown = file.tables[t] ?? [];
    for (const raw of Array.isArray(list) ? list : []) {
      const r = ROWS[t].safeParse(raw);
      if (r.success) rows[t].push(r.data as Row);
      else summary.skipped++;
    }
  }

  // --- 2. Ids. Another account's ids can't be reused (the server already has them under that
  // account), so its rows get new ids; your own backup, or one whose subjects are already here
  // (made before you signed in), keeps its ids and merges. Without an account the new ids are
  // per device: two friends importing one file must not collide when they sign in later. ---
  const here = (await database.subjects.bulkGet(rows.subjects.map((s) => s.id))).some(Boolean);
  const keepIds = here || (file.user_id === me && me !== LOCAL_USER_ID);
  const newIds = new Map<string, string>();
  let owner = me;
  if (!keepIds && me === LOCAL_USER_ID) {
    owner = await getMeta<string>("device.importSalt", newId(), database);
    await setMeta("device.importSalt", owner, database);
  }
  if (!keepIds) for (const t of TABLES) for (const r of rows[t]) newIds.set(r.id, await derivedId(owner, r.id));
  const mapId = (x: unknown) => newIds.get(x as string) ?? (x as string);

  // --- 3. Merge: newest edit wins; logs are only ever added ---
  const present = {} as Record<BackupTable, Set<string>>;
  const batch: { table: SyncTableName; rows: Row[] }[] = [];
  for (const t of TABLES) {
    const existing = new Map(((await database.table(t).toArray()) as Row[]).map((r) => [r.id, r]));
    present[t] = new Set(existing.keys());
    // The server allows one reviewer per lesson and one chunk per position.
    const slot = (r: Row) => (t === "reviewers" ? String(r.lesson_id) : t === "source_chunks" ? `${r.source_id}:${r.chunk_index}` : null);
    const slots = new Map([...existing.values()].map((r) => [slot(r), r.id]));
    const out: Row[] = [];
    for (const raw of rows[t]) {
      const row: Row = { ...raw, id: mapId(raw.id), user_id: me };
      let dangling = false;
      for (const [col, parent, required] of LINKS[t] ?? []) {
        if (row[col] === null) continue;
        row[col] = mapId(row[col]);
        if (present[parent].has(row[col] as string)) continue;
        if (required) dangling = true;
        else row[col] = null;
      }
      if (t === "flags") {
        row.item_id = mapId(row.item_id);
        dangling = !present[FLAG_TABLE[row.item_type as keyof typeof FLAG_TABLE]].has(row.item_id as string);
      }
      const s = slot(row);
      if (dangling || (s !== null && slots.has(s) && slots.get(s) !== row.id)) {
        summary.skipped++;
        continue;
      }
      if (t === "sources" && !keepIds) row.storage_path = null; // the original file stays with the other account
      if (t === "lessons" && (row.status === "queued" || row.status === "processing")) {
        // The waiting job lives on the device that queued it, not in the file.
        row.status = "basic";
        row.error_message = "Restored from a backup before it was finished. Upgrade it with AI when you're ready.";
      }
      const old = existing.get(row.id);
      if (old && (strategyOf(t) === "append" || !isNewer(row.updated_at, old.updated_at))) summary.unchanged++;
      else {
        out.push(row);
        if (old) summary.updated++;
        else {
          summary.added++;
          if (t === "subjects") summary.subjects++;
        }
      }
      present[t].add(row.id);
      if (s !== null) slots.set(s, row.id);
    }
    batch.push({ table: t, rows: out });
  }
  await putBatch(batch, database); // one transaction: all or nothing
  return summary;
}
