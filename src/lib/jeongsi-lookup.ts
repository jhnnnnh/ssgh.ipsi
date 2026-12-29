import { createClient } from "@/lib/supabase/client";
import { altUniversity, findOfferingMatch, latestOfferingYear } from "@/lib/admission-offering-lookup";
import { admissionTypeSimilarity } from "@/lib/admission-cutoff-lookup";
import { emptyResultYear } from "@/components/wonseo/RecentResultsTable";
import type { PastCut } from "@/lib/jeongsi-forecast";
import type { AutocompleteOption } from "@/components/ui/AutocompleteInput";
import type { AdmissionCutoff, AdmissionOffering, RecentResultYear, WonseoCard } from "@/lib/database.types";

// 정시 모집요강·입결 조회. 정시 원서 카드와 정시 대입정보가 함께 쓴다.

/** 모집요강은 "부경대", 입결은 "국립부경대"처럼 표기가 갈릴 수 있어 항상 두 이름으로 찾는다. "동아대학교"는 "동아대"로 본다. */
const bothNames = (university: string) => {
  const name = university.trim().replace(/대학교$/, "대");
  return [name, altUniversity(name)];
};

/** "부경대"와 "국립부경대"가 둘 다 있으면 같은 대학이므로 짧은 쪽만 남긴다. */
export function mergeUniversityNames(names: string[]): string[] {
  const all = new Set(names);
  return names.filter((name) => !(name.startsWith("국립") && all.has(name.slice(2))));
}

/** 한 번 받은 목록은 새로고침 전까지 다시 묻지 않는다. 실패는 기억하지 않는다. */
const cache = new Map<string, Promise<string[]>>();
function cached(key: string, load: () => Promise<string[]>): Promise<string[]> {
  let promise = cache.get(key);
  if (!promise) {
    promise = load();
    cache.set(key, promise);
    promise.catch(() => cache.delete(key));
  }
  return promise;
}

export const listJeongsiUniversities = () =>
  cached("", async () => {
    const { data, error } = await createClient().rpc("jeongsi_universities");
    if (error) throw error;
    return mergeUniversityNames((data ?? []).map((r) => r.university));
  });

export const listJeongsiDepartments = (university: string) =>
  cached(university, async () => {
    const { data, error } = await createClient().rpc("jeongsi_departments", { p_universities: bothNames(university) });
    if (error) throw error;
    return (data ?? []).map((r) => r.department);
  });

const toOptions = (names: string[], query: string): AutocompleteOption[] => {
  const q = query.trim();
  return q ? names.filter((n) => n.includes(q)).map((n) => ({ value: n, label: n })) : [];
};

/** 자동완성은 보조 기능이라 목록을 못 받으면 추천 없이 직접 입력하게 둔다. */
export const searchJeongsiUniversities = async (query: string) =>
  toOptions(await listJeongsiUniversities().catch(() => []), query);

export const searchJeongsiDepartments = async (query: string, university: string) =>
  university.trim() ? toOptions(await listJeongsiDepartments(university.trim()).catch(() => []), query) : [];

/** 가장 최근 학년도의 정시 모집요강. */
export async function fetchJeongsiOfferings(university: string, department: string): Promise<AdmissionOffering[]> {
  const year = await latestOfferingYear("정시");
  if (year === null) return [];
  const { data, error } = await createClient()
    .from("admission_offerings")
    .select("*")
    .eq("admission_period", "정시")
    .eq("year", year)
    .in("university", bothNames(university))
    .eq("department", department)
    .order("recruitment_group", { ascending: true })
    .order("admission_type", { ascending: true })
    .order("selection_model", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/** 과거 정시 입결. 최신 학년도부터. */
export async function fetchJeongsiCutoffs(university: string, department: string): Promise<AdmissionCutoff[]> {
  const { data, error } = await createClient()
    .from("admission_cutoffs")
    .select("*")
    .eq("admission_period", "정시")
    .in("university", bothNames(university))
    .eq("department", department)
    .order("year", { ascending: false })
    .order("recruitment_group", { ascending: true })
    .order("admission_type", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export type JeongsiCutoffRow = Pick<
  AdmissionCutoff,
  | "year"
  | "admission_type"
  | "recruitment_group"
  | "enrollment"
  | "competition_rate"
  | "additional_pass"
  | "converted_50"
  | "converted_70"
  | "max_score"
>;

/** 환산점수는 만점이 해마다 다를 수 있어 만점을 붙여 적는다(예: "843.6/1000"). */
export const scoreWithMax = (score: string | null, max: string | null) =>
  score ? (max ? `${score}/${max}` : score) : "";

/**
 * 카드에 채울 최근 3개 학년도 입결. 전형명이 같거나 비슷한 행을 해마다 하나씩 고른다.
 * 같은 이름이 여러 군에 있으면 이번 군과 같은 것을 쓰고, 그래도 하나로 정해지지 않으면 그해는 비워 둔다.
 */
export function pickJeongsiResultYears(
  rows: JeongsiCutoffRow[],
  admissionType: string,
  group: string | null,
): RecentResultYear[] {
  const years = [...new Set(rows.map((r) => r.year))].sort((a, b) => b - a).slice(0, 3);
  return years.flatMap((year) => {
    const scored = rows
      .filter((r) => r.year === year)
      .map((r) => ({ r, score: admissionTypeSimilarity(r.admission_type ?? "", admissionType) }))
      .filter((x) => x.score > 0);
    const best = Math.max(0, ...scored.map((x) => x.score));
    const same = scored.filter((x) => x.score === best).map((x) => x.r);
    const inGroup = same.filter((r) => r.recruitment_group === group);
    const row = same.length === 1 ? same[0] : inGroup.length === 1 ? inGroup[0] : null;
    if (!row) return [];
    return [
      {
        ...emptyResultYear(String(year)),
        group: row.recruitment_group ?? "",
        enrollment: row.enrollment ?? "",
        competitionRate: row.competition_rate ?? "",
        fillCount: row.additional_pass ?? "",
        cut50: scoreWithMax(row.converted_50, row.max_score),
        cut70: scoreWithMax(row.converted_70, row.max_score),
      },
    ];
  });
}

/**
 * 카드의 입결 표에 새로 찾은 학년도를 채운다. 앞서 자동으로 채운 뒤 손대지 않은 학년도는 새 자료가 없으면 비우고,
 * 직접 적은 학년도와 '나의 위치'는 그대로 둔다.
 */
export function replaceAutoFilled(
  current: RecentResultYear[],
  previous: RecentResultYear[],
  next: RecentResultYear[],
): RecentResultYear[] {
  const same = (a: RecentResultYear, b: RecentResultYear) =>
    JSON.stringify([a.year, a.group, a.enrollment, a.competitionRate, a.fillCount, a.cut50, a.cut70]) ===
    JSON.stringify([b.year, b.group, b.enrollment, b.competitionRate, b.fillCount, b.cut50, b.cut70]);
  const byYear = new Map(
    current.map((y) => [y.year, previous.some((p) => same(p, y)) ? { ...emptyResultYear(y.year), myPosition: y.myPosition } : y]),
  );
  for (const y of next) byYear.set(y.year, { ...y, myPosition: byYear.get(y.year)?.myPosition ?? "" });
  return [...byYear.values()].sort((a, b) => Number(b.year) - Number(a.year));
}

export type ChanceOffering = Pick<
  AdmissionOffering,
  "id" | "university" | "department" | "admission_type" | "recruitment_group" | "enrollment" | "final_enrollment"
>;

/** 환산점수를 계산할 수 있는 대학의 올해 모집단위(일반·지역인재전형)와 지난 합격선을 한 번에 받는다. */
export async function fetchJeongsiChanceData(
  universities: string[],
  year: number,
): Promise<{ offerings: ChanceOffering[]; cuts: PastCut[] }> {
  const names = universities.flatMap(bothNames);
  const supabase = createClient();
  const [offerings, cuts] = await Promise.all([
    fetchAllRows<ChanceOffering>((from, to) =>
      supabase
        .from("admission_offerings")
        .select("id, university, department, admission_type, recruitment_group, enrollment, final_enrollment")
        .eq("admission_period", "정시")
        .eq("year", year)
        .in("university", names)
        .in("admission_type", ["일반전형", "지역인재전형", "지역인재"])
        .neq("selection_model", "1단계")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<PastCut>((from, to) =>
      supabase
        .from("admission_cutoffs")
        .select(
          "university, department, admission_type, year, converted_50, converted_70, max_score, korean, math, inquiry, average, competition_rate, additional_pass",
        )
        .eq("admission_period", "정시")
        .eq("track", "수능")
        .lt("year", year)
        .in("university", names)
        .not("converted_70", "is", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  return { offerings, cuts };
}

/** 표에서 고른 모집단위를 정시 원서 카드로 저장한다. 원서 등록 창에서 불러오기를 했을 때와 같은 칸을 채운다. */
export async function addJeongsiCard(
  studentId: string,
  university: string,
  offering: ChanceOffering,
  score: number,
  sortOrder: number,
): Promise<WonseoCard> {
  const [match, cutoffs] = await Promise.all([
    findOfferingMatch(offering.university, offering.department, offering.admission_type, "정시"),
    fetchJeongsiCutoffs(offering.university, offering.department),
  ]);
  // 같은 이름이 여러 군이나 정원 구분에 있으면 표에서 고른 것과 군·인원이 같은 것을 쓴다.
  const detail = (match.kind === "matched" ? [match.offering] : match.kind === "ambiguous" ? match.options : []).find(
    (o) => o.recruitmentGroup === offering.recruitment_group && o.enrollment === offering.enrollment,
  );
  if (!detail) throw new Error("모집요강을 찾지 못했습니다.");
  const lastYear = ((await latestOfferingYear("정시")) ?? new Date().getFullYear()) - 1;
  const { data, error } = await createClient()
    .from("wonseo_cards")
    .insert({
      student_id: studentId,
      admission_period: "정시",
      recruitment_group: detail.recruitmentGroup,
      level: "적정",
      university,
      department: offering.department,
      enrollment: detail.finalEnrollment ?? detail.enrollment,
      category: detail.track,
      sub_category: detail.admissionType,
      selection_mode: detail.selectionMode,
      stage_single: detail.methodSingle || null,
      stage_1: detail.methodStage1 || null,
      stage_2: detail.methodStage2 || null,
      calculated_grade: String(score),
      min_standard: detail.minStandard === "없음" ? null : detail.minStandard || null,
      recent_results: replaceAutoFilled(
        [lastYear, lastYear - 1, lastYear - 2].map((y) => emptyResultYear(String(y))),
        [],
        pickJeongsiResultYears(cutoffs, detail.admissionType, detail.recruitmentGroup),
      ),
      sort_order: sortOrder,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/** 한 번에 1,000행까지만 오므로 끝까지 나눠 받는다. */
async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}
