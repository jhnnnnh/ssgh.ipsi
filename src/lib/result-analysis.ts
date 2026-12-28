import { admissionTypeSimilarity } from "./admission-cutoff-lookup";
import type { Forecast, ForecastLink, SchoolAdmissionResult as Result } from "./database.types";

export function summarize(rows: Result[]) {
  const known = rows.filter(r => r.final_stage);
  const first = known.filter(r => r.final_stage === "합격").length;
  const extra = known.filter(r => r.final_stage === "충원합격").length;
  const winners = known.filter(r => r.final_stage !== "불합격");
  const grades = winners.flatMap(r => r.gpa && r.gpa <= 9 && r.gpa >= 1 ? [r.gpa] : []);
  const students = new Set(rows.flatMap(r => r.school_id ? [r.school_id] : []));
  const wins = new Map<string, number>();
  for (const r of winners) if (r.school_id) wins.set(r.school_id, (wins.get(r.school_id) ?? 0) + 1);
  return {
    total: rows.length, known: known.length, first, extra, students: students.size, passed: wins.size,
    multiple: [...wins.values()].filter(n => n >= 2).length,
    minimum: rows.filter(r => r.fail_reason?.replace(/\s/g, "").includes("최저미충족")).length,
    rate: known.length ? 100 * (first + extra) / known.length : null,
    meanGrade: grades.length ? grades.reduce((s,g) => s + g,0) / grades.length : null,
  };
}

export function universityKey(s: string) {
  return s.normalize("NFKC").replace(/\s/g, "").replace(/\((서울|부산|경기|경남|경북|강원|인천|대구|대전|광주|울산|세종|충남|충북|전남|전북|제주)\)$/, "").replace(/대학교$/, "대");
}
const compact = (s: string) => s.normalize("NFKC").replace(/\s/g,"").toLowerCase();
export function sameType(a: string, b: string | null) {
  if (!a.trim() || !b?.trim()) return false;
  const clean = (s: string) => compact(s).replace(/^학생부(?:위주)?교과\((.+)\)$/, "$1");
  return admissionTypeSimilarity(a,b) === 2 || clean(a) === clean(b) || admissionTypeSimilarity(clean(a), clean(b)) === 2;
}

type Identity = Pick<Forecast, "student_id" | "university" | "department" | "admission_type">;
export function sameApplication(f: Identity, r: Result) {
  return r.result_year === 2026 && r.category?.includes("교과") && r.school_id === f.student_id &&
    universityKey(f.university) === universityKey(r.university) && compact(f.department) === compact(r.department) &&
    sameType(f.admission_type, r.admission_type || r.main_type);
}

export function matchForecasts(saved: Forecast[], rows: Result[], links: ForecastLink[]) {
  const eligible = rows.filter(r => r.result_year === 2026 && r.confirmed && r.category?.includes("교과") && r.school_id);
  const manual = new Map(links.map(l => [l.source_id, l.result_id]));
  const occupied = new Set(manual.values());
  const counts = new Map<string,number>();
  const matches = saved.map(f => {
    const choices = eligible.filter(r => r.school_id === f.student_id);
    const selected = manual.get(f.source_id);
    const auto = choices.filter(r => !occupied.has(r.id) && sameApplication(f, r));
    const result = selected ? choices.find(r => r.id === selected) : auto.length === 1 ? auto[0] : undefined;
    if (result) counts.set(result.id, (counts.get(result.id) ?? 0) + 1);
    return { f, choices, result, selected };
  });
  return matches.map(m => m.result && counts.get(m.result.id) !== 1 ? { ...m, result: undefined } : m);
}

export type BandSize = 5 | 10 | 20;
export function probabilityBands(matches: ReturnType<typeof matchForecasts>, size: BandSize = 10) {
  const length = 100 / size;
  return Array.from({length}, (_, i) => {
    const group = matches.filter(m => Math.min(length - 1, Math.floor(m.f.probability / size)) === i);
    const paired = group.filter(m => m.result?.final_stage);
    const passed = paired.filter(m => m.result!.final_stage !== "불합격").length;
    const n = paired.length;
    return { start: i*size, end: (i+1)*size, count: group.length, n, passed,
      mean: n ? paired.reduce((s,m) => s + m.f.probability, 0)/n : null,
      actual: n ? 100*passed/n : null };
  });
}
