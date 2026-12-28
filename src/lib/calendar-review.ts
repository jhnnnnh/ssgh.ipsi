import type { CalendarEvent, ScheduleEvent } from "./database.types";
import { normalizeDateInput } from "./time";

export type SavedSchedule = Pick<CalendarEvent, "id" | "updated_at" | "date" | "title" | "kept_source_date" | "kept_source_title">;

export function scheduleDate(raw: string) {
  const date = normalizeDateInput(raw);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !date.startsWith("0000") &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date ? date : null;
}

export function compareSchedule(saved: SavedSchedule | undefined, university: string, source: ScheduleEvent) {
  const date = scheduleDate(source.date);
  if (!date || !source.id) return null;
  const label = source.label || "일정";
  const title = university + " " + label;
  const status = !saved ? "new" : saved.date === date && saved.title === title ? "same"
    : saved.kept_source_date === date && saved.kept_source_title === title ? "kept" : "changed";
  return { kind: source.id, date, title, label, saved, status } as const;
}
