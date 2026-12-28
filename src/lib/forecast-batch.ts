import type { SupabaseClient } from "@supabase/supabase-js";
import type { SchoolAdmissionResult, Database, Forecast, AdmissionCutoff } from "./database.types";
import { estimateAdmission, type KernelModel, type EstimatorInput } from "./admission-probability-estimator";
import { sameApplication, sameType, universityKey } from "./result-analysis";
import { fetchAllRows } from "./school-results-excel";

export type Target = SchoolAdmissionResult;
export type History = Pick<AdmissionCutoff, "university" | "department" | "admission_type" | "year" | "grade_50" | "grade_70" | "enrollment" | "competition_rate" | "additional_pass">;
export type NewForecast = Omit<Forecast,"owner_id"|"saved_at">;
export type Attempt = { card: Target; value?: NewForecast; reason?: string };
export type BatchModel = KernelModel & { builtAt: string; years: number[] };

export function readTargets(rows: Target[]) {
  return rows.filter(r => r.result_year === 2026 && r.category?.includes("교과"));
}

export function pendingTargets(cards: Target[], saved: Forecast[], linked: Set<string>) {
  return cards.filter(c => !linked.has(c.id) && !saved.some(f=>f.source_id===c.id || sameApplication(f,c)));
}

export function duplicateTargets(cards: Target[]) {
  const seen = new Map<string,string>();
  const duplicates = new Set<string>();
  for (const row of cards) {
    if (!row.school_id) continue;
    const key = JSON.stringify([row.school_id,row.university,row.department,row.admission_type || row.main_type]);
    const first = seen.get(key);
    if (first) {
      duplicates.add(first);
      duplicates.add(row.id);
    }
    seen.set(key,row.id);
  }
  return duplicates;
}

export async function readHistory(db: SupabaseClient<Database>, targets: Target[]) {
  const universities = new Set(targets.flatMap(c => {
    if (!c.university) return [];
    const u = universityKey(c.university);
    return [c.university, u, u.replace(/대$/, "대학교")];
  }));
  const rows: History[] = [];
  const list = [...universities];
  for (let i=0; i<list.length; i+=18) {
    rows.push(...await fetchAllRows<History>((from,to) => db.from("admission_cutoffs")
      .select("university,department,admission_type,year,grade_50,grade_70,enrollment,competition_rate,additional_pass")
      .eq("track","교과").eq("admission_period","수시").in("year",[2024,2025,2026])
      .in("university",list.slice(i,i+18)).order("id").range(from,to)));
  }
  return rows;
}

const numeric = (s: string | null | undefined) => {
  const text = s?.trim().replace(/등급$/, "").trim();
  return text && /^\d+(\.\d+)?$/.test(text) ? Number(text) : 0;
};
export function forecast(card: Target, history: History[], model: BatchModel): Attempt {
  const userScore = card.converted_grade;
  const type = card.admission_type || card.main_type;
  if (!card.school_id) return { card, reason: "학번 누락" };
  if (!type) return { card, reason: "전형명 누락" };
  if (!userScore || userScore < 1 || userScore > 9) return { card, reason: "환산등급 누락" };
  const matchingHistory = history.filter(h => universityKey(h.university) === universityKey(card.university) &&
    h.department.replace(/\s/g,"") === card.department.replace(/\s/g,""));
  const input: EstimatorInput = {
    userScore, targetQuota: card.enrollment ?? 0, expectedCompetition: 0,
    c50: [0,0,0], c70: [0,0,0], quota: [0,0,0], turnover: [0,0,0], applicants: [0,0,0],
  };
  for (const [i, year] of [2026,2025,2024].entries()) {
    const yearRows = matchingHistory.filter(r => r.year === year);
    const exact = yearRows.filter(r => sameType(type, r.admission_type));
    const options = exact.length ? exact : yearRows.filter(r => sameType(card.main_type ?? "", r.admission_type));
    if (options.length !== 1) return {card, reason: year + (options.length ? " 입결 중복" : " 입결 미연결")};
    const past = options[0];
    input.c50[i] = numeric(past.grade_50);
    input.c70[i] = numeric(past.grade_70);
    input.quota[i] = numeric(past.enrollment);
    input.turnover[i] = numeric(past.additional_pass);
    input.applicants![i] = numeric(past.competition_rate);
  }
  if ([...input.c50,...input.c70].some(n => n < 1 || n > 9)) return { card, reason: "3개년 50·70%컷 확인" };
  if (!model.years.length || Math.max(...model.years) > 2026) throw new Error("2026학년도까지의 예측 모델이 필요합니다.");
  const result = estimateAdmission(input, model);
  if ("insufficient" in result) return { card, reason: result.reason };
  if (!Number.isFinite(result.prob)) return { card, reason: "계산 입력값 확인" };
  return { card, value: {
    source_id: card.id, student_id: card.school_id, university: card.university,
    department: card.department, admission_type: type,
    grade_source: "대교협 환산",
    retrospective: !!card.confirmed,
    inputs: input, probability: result.prob, model_date: model.builtAt,
  } };
}
