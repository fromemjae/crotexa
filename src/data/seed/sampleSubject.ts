import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";

import { db, getMeta, setMeta, type CortexaDB } from "../local/db";
import { putRows } from "../local/mutations";
import { getCurrentUserId } from "../session";
import type { Flashcard, Lesson, Question, Reviewer, Source, SourceChunk, Subject } from "../types";

/**
 * Preloaded sample subject (plan §8.H): one subject, two lessons with a short source text,
 * a reviewer, flashcards and questions, so a new student can try every study mode before
 * uploading anything. Every question's `source_quote` appears verbatim in its chunk, as the
 * citation check will require of AI output.
 */

const SEED_KEY = "seed.sample.v1";

type LessonSeed = {
  title: string;
  heading: string;
  text: string;
  summary: string;
  terms: { term: string; definition: string }[];
  cards: [string, string][];
  questions: Omit<Question, "id" | "user_id" | "lesson_id" | "source_chunk_id" | "edited" | "flagged" | "created_at" | "updated_at">[];
};

const LESSONS: LessonSeed[] = [
  {
    title: "The cell",
    heading: "Cell structure",
    text:
      "The cell is the basic unit of life. All living things are made of one or more cells. " +
      "The nucleus is the organelle that stores the cell's DNA and controls its activities. " +
      "The mitochondrion is the site of cellular respiration, where glucose is broken down to release energy as ATP. " +
      "The cell membrane is a selectively permeable barrier that controls what enters and leaves the cell. " +
      "Ribosomes are the structures that assemble proteins from amino acids.",
    summary: [
      "## Cell structure",
      "",
      "The **cell** is the basic unit of life: every living thing is made of one or more cells.",
      "",
      "- **Nucleus**: stores the cell's DNA and controls its activities.",
      "- **Mitochondrion**: site of cellular respiration; breaks down glucose to release energy as ATP.",
      "- **Cell membrane**: a selectively permeable barrier that controls what enters and leaves.",
      "- **Ribosomes**: assemble proteins from amino acids.",
    ].join("\n"),
    terms: [
      { term: "Nucleus", definition: "Organelle that stores DNA and controls cell activities." },
      { term: "Mitochondrion", definition: "Site of cellular respiration; releases energy as ATP." },
      { term: "Cell membrane", definition: "Selectively permeable barrier around the cell." },
      { term: "Ribosome", definition: "Structure that assembles proteins from amino acids." },
    ],
    cards: [
      ["What is the basic unit of life?", "The cell. All living things are made of one or more cells."],
      ["What does the nucleus do?", "It stores the cell's DNA and controls the cell's activities."],
      ["Where does cellular respiration happen?", "In the mitochondrion, where glucose is broken down to release energy as ATP."],
      ["What do ribosomes do?", "They assemble proteins from amino acids."],
    ],
    questions: [
      {
        subtopic: "Organelles",
        question_type: "mcq",
        prompt: "Which organelle is the site of cellular respiration?",
        options_json: ["Nucleus", "Mitochondrion", "Ribosome", "Cell membrane"],
        correct_answer: "Mitochondrion",
        explanation: "Cellular respiration breaks down glucose in the mitochondrion to release ATP.",
        source_quote: "The mitochondrion is the site of cellular respiration",
      },
      {
        subtopic: "Organelles",
        question_type: "tf",
        prompt: "Ribosomes store the cell's DNA.",
        options_json: ["True", "False"],
        correct_answer: "False",
        explanation: "The nucleus stores DNA; ribosomes assemble proteins.",
        source_quote: "Ribosomes are the structures that assemble proteins from amino acids.",
      },
      {
        subtopic: "Cell basics",
        question_type: "identification",
        prompt: "What barrier controls what enters and leaves the cell?",
        options_json: [],
        correct_answer: "Cell membrane",
        explanation: "The cell membrane is selectively permeable.",
        source_quote: "The cell membrane is a selectively permeable barrier",
      },
    ],
  },
  {
    title: "Photosynthesis",
    heading: "Photosynthesis",
    text:
      "Photosynthesis is the process by which plants use light energy to make glucose from carbon dioxide and water. " +
      "It takes place in the chloroplast, which contains the green pigment chlorophyll. " +
      "Oxygen is released as a by-product of photosynthesis. " +
      "The light-dependent reactions occur in the thylakoid membranes, and the Calvin cycle occurs in the stroma.",
    summary: [
      "## Photosynthesis",
      "",
      "**Photosynthesis** is how plants turn light energy, carbon dioxide and water into glucose.",
      "",
      "- Happens in the **chloroplast**, which holds the pigment **chlorophyll**.",
      "- **Oxygen** is released as a by-product.",
      "- Light-dependent reactions: **thylakoid membranes**. Calvin cycle: **stroma**.",
    ].join("\n"),
    terms: [
      { term: "Photosynthesis", definition: "Using light energy to make glucose from carbon dioxide and water." },
      { term: "Chlorophyll", definition: "Green pigment in the chloroplast that absorbs light." },
      { term: "Calvin cycle", definition: "Stage of photosynthesis that occurs in the stroma." },
    ],
    cards: [
      ["What is photosynthesis?", "The process by which plants use light energy to make glucose from carbon dioxide and water."],
      ["Where does photosynthesis take place?", "In the chloroplast, which contains chlorophyll."],
      ["Where does the Calvin cycle occur?", "In the stroma."],
    ],
    questions: [
      {
        subtopic: "Photosynthesis",
        question_type: "mcq",
        prompt: "What gas is released as a by-product of photosynthesis?",
        options_json: ["Carbon dioxide", "Nitrogen", "Oxygen", "Hydrogen"],
        correct_answer: "Oxygen",
        explanation: "Plants release oxygen while making glucose.",
        source_quote: "Oxygen is released as a by-product of photosynthesis.",
      },
      {
        subtopic: "Photosynthesis",
        question_type: "identification",
        prompt: "Which green pigment does the chloroplast contain?",
        options_json: [],
        correct_answer: "Chlorophyll",
        explanation: "Chlorophyll absorbs the light energy used in photosynthesis.",
        source_quote: "the green pigment chlorophyll",
      },
    ],
  },
];

/** Seeds the sample once per device/account, and only into an empty library. */
export async function seedSampleSubjectIfEmpty(database: CortexaDB = db): Promise<boolean> {
  if (await getMeta<boolean>(SEED_KEY, false, database)) return false;
  if ((await database.subjects.count()) > 0) {
    await setMeta(SEED_KEY, true, database);
    return false;
  }
  await seedSampleSubject(database);
  await setMeta(SEED_KEY, true, database);
  return true;
}

export async function seedSampleSubject(database: CortexaDB = db): Promise<Subject> {
  const user_id = getCurrentUserId();
  const now = nowIso();
  const subject: Subject = {
    id: newId(),
    user_id,
    title: "Sample: Intro to Biology",
    color_hex: "#00805C",
    icon: null,
    created_at: now,
    updated_at: now,
  };

  const lessons: Lesson[] = [];
  const sources: Source[] = [];
  const chunks: SourceChunk[] = [];
  const reviewers: Reviewer[] = [];
  const cards: Flashcard[] = [];
  const questions: Question[] = [];

  for (const seed of LESSONS) {
    const at = nowIso(); // monotonic: keeps lessons in syllabus order
    const lesson: Lesson = {
      id: newId(),
      user_id,
      subject_id: subject.id,
      title: seed.title,
      status: "ready",
      error_message: null,
      generation_mode: "no_ai",
      created_at: at,
      updated_at: at,
    };
    const source: Source = {
      id: newId(),
      user_id,
      lesson_id: lesson.id,
      source_type: "manual",
      file_hash: null,
      storage_path: null,
      page_count: 1,
      word_count: seed.text.split(/\s+/).length,
      created_at: now,
      updated_at: now,
    };
    const chunk: SourceChunk = {
      id: newId(),
      user_id,
      source_id: source.id,
      chunk_index: 0,
      heading: seed.heading,
      text: seed.text,
      created_at: now,
      updated_at: now,
    };
    lessons.push(lesson);
    sources.push(source);
    chunks.push(chunk);
    reviewers.push({
      id: newId(),
      user_id,
      lesson_id: lesson.id,
      summary_markdown: seed.summary,
      key_terms_json: seed.terms,
      edited: false,
      created_at: now,
      updated_at: now,
    });
    for (const [front, back] of seed.cards) {
      cards.push({
        id: newId(),
        user_id,
        lesson_id: lesson.id,
        source_chunk_id: chunk.id,
        front_text: front,
        back_text: back,
        fsrs_state: 0,
        stability: 0,
        difficulty: 0,
        due_at: now,
        reps: 0,
        lapses: 0,
        last_reviewed_at: null,
        edited: false,
        flagged: false,
        created_at: now,
        updated_at: now,
      });
    }
    for (const q of seed.questions) {
      questions.push({
        ...q,
        id: newId(),
        user_id,
        lesson_id: lesson.id,
        source_chunk_id: chunk.id,
        edited: false,
        flagged: false,
        created_at: now,
        updated_at: now,
      });
    }
  }

  await putRows("subjects", [subject], database);
  await putRows("lessons", lessons, database);
  await putRows("sources", sources, database);
  await putRows("source_chunks", chunks, database);
  await putRows("reviewers", reviewers, database);
  await putRows("flashcards", cards, database);
  await putRows("questions", questions, database);
  return subject;
}
