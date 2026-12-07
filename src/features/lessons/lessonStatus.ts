import type { LessonStatus } from "@/data/types";
import type { BadgeTone } from "@/ui/StatusBadge";

/** Lesson status → badge label/tone (plan §4: honest states, "Basic" for no-AI lessons). */
export const LESSON_STATUS: Record<LessonStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: "Queued", tone: "neutral" },
  processing: { label: "Processing", tone: "accent" },
  ready: { label: "Ready", tone: "success" },
  basic: { label: "Basic", tone: "warning" },
  failed: { label: "Failed", tone: "danger" },
};
