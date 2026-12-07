import { DEFAULT_SUBJECT_COLOR } from "@/config/subjectColors";
import { LIMITS } from "@/config/app";
import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";

import { db, type CortexaDB } from "../local/db";
import { deleteRowCascade, patchRow, putRows } from "../local/mutations";
import { getCurrentUserId } from "../session";
import type { Subject } from "../types";

export type SubjectInput = { title: string; color_hex?: string; icon?: string | null };

export function cleanTitle(title: string, max: number): string {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) throw new Error("Give it a name first.");
  return t.slice(0, max);
}

export async function createSubject(input: SubjectInput, database: CortexaDB = db): Promise<Subject> {
  const now = nowIso();
  const subject: Subject = {
    id: newId(),
    user_id: getCurrentUserId(),
    title: cleanTitle(input.title, LIMITS.subjectTitleMax),
    color_hex: input.color_hex ?? DEFAULT_SUBJECT_COLOR,
    icon: input.icon ?? null,
    created_at: now,
    updated_at: now,
  };
  await putRows("subjects", [subject], database);
  return subject;
}

export async function updateSubject(id: string, input: Partial<SubjectInput>, database: CortexaDB = db) {
  const patch: Partial<Subject> = {};
  if (input.title !== undefined) patch.title = cleanTitle(input.title, LIMITS.subjectTitleMax);
  if (input.color_hex !== undefined) patch.color_hex = input.color_hex;
  if (input.icon !== undefined) patch.icon = input.icon;
  return patchRow<Subject>("subjects", id, patch, database);
}

export function deleteSubject(id: string, database: CortexaDB = db) {
  return deleteRowCascade("subjects", id, database);
}

export function listSubjects(database: CortexaDB = db) {
  return database.subjects.orderBy("updated_at").reverse().toArray();
}
