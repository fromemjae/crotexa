import { LIMITS } from "@/config/app";
import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";

import { db, type CortexaDB } from "../local/db";
import { deleteRowCascade, patchRow, putRows } from "../local/mutations";
import { getCurrentUserId } from "../session";
import type { Lesson, LessonStatus } from "../types";
import { cleanTitle } from "./subjects";

export async function createLesson(
  subjectId: string,
  title: string,
  status: LessonStatus = "basic",
  database: CortexaDB = db,
): Promise<Lesson> {
  const subject = await database.subjects.get(subjectId);
  if (!subject) throw new Error("That subject no longer exists.");
  const now = nowIso();
  const lesson: Lesson = {
    id: newId(),
    user_id: getCurrentUserId(),
    subject_id: subjectId,
    title: cleanTitle(title, LIMITS.lessonTitleMax),
    status,
    error_message: null,
    generation_mode: status === "basic" ? "no_ai" : null,
    created_at: now,
    updated_at: now,
  };
  await putRows("lessons", [lesson], database);
  // Touch the subject so it rises to the top of the list.
  await patchRow("subjects", subjectId, {}, database);
  return lesson;
}

export function renameLesson(id: string, title: string, database: CortexaDB = db) {
  return patchRow<Lesson>("lessons", id, { title: cleanTitle(title, LIMITS.lessonTitleMax) }, database);
}

export function deleteLesson(id: string, database: CortexaDB = db) {
  return deleteRowCascade("lessons", id, database);
}

export function listLessons(subjectId: string, database: CortexaDB = db) {
  return database.lessons.where("subject_id").equals(subjectId).sortBy("created_at");
}
