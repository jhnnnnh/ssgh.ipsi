"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/providers/ToastProvider";
import { CascadingPickerModal } from "@/components/wonseo/CascadingPickerModal";
import { createClient } from "@/lib/supabase/client";
import {
  fetchJeongsiCutoffs,
  fetchJeongsiOfferings,
  listJeongsiDepartments,
  listJeongsiUniversities,
} from "@/lib/jeongsi-lookup";
import type { AdmissionCutoff, AdmissionOffering, Roster, WonseoCard } from "@/lib/database.types";

type MyCard = Pick<
  WonseoCard,
  "id" | "university" | "department" | "category" | "sub_category" | "level" | "recruitment_group"
>;

const CUTOFF_COLUMNS: { label: string; value: (r: AdmissionCutoff) => string | number | null; strong?: boolean }[] = [
  { label: "학년도", value: (r) => r.year },
  { label: "모집군", value: (r) => r.recruitment_group },
  { label: "전형", value: (r) => r.admission_type },
  { label: "모집인원", value: (r) => r.enrollment },
  { label: "경쟁률", value: (r) => r.competition_rate },
  { label: "충원인원", value: (r) => r.additional_pass },
  { label: "환산 50% 컷", value: (r) => r.converted_50, strong: true },
  { label: "환산 70% 컷", value: (r) => r.converted_70, strong: true },
  { label: "환산 만점", value: (r) => r.max_score },
  { label: "국어", value: (r) => r.korean },
  { label: "수학", value: (r) => r.math },
  { label: "탐구", value: (r) => r.inquiry },
  { label: "평균", value: (r) => r.average },
  { label: "영어", value: (r) => r.english },
  { label: "출처", value: (r) => r.source },
];

async function listTypes(university: string, department: string | null): Promise<string[]> {
  if (!department) return [];
  const [offerings, cutoffs] = await Promise.all([
    fetchJeongsiOfferings(university, department),
    fetchJeongsiCutoffs(university, department),
  ]);
  return [...new Set([...offerings, ...cutoffs].map((r) => r.admission_type).filter((t): t is string => !!t))].sort(
    (a, b) => a.localeCompare(b, "ko"),
  );
}

/** 정시 대입정보: 가장 최근 학년도 모집요강과 지난 입결을 학과별로 보여준다. */
export function JeongsiLookupTab({
  studentId,
  roster,
}: {
  studentId?: string;
  roster?: Pick<Roster, "student_id" | "name">[];
}) {
  const showToast = useToast();
  const [teacherStudentId, setTeacherStudentId] = useState("");
  const [cards, setCards] = useState<MyCard[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasData, setHasData] = useState<boolean | null>(null);
  const [result, setResult] = useState<{
    title: string;
    offerings: AdmissionOffering[];
    cutoffs: AdmissionCutoff[];
  } | null>(null);
  const cardStudentId = studentId ?? teacherStudentId;

  useEffect(() => {
    let active = true;
    listJeongsiUniversities()
      .then((list) => active && setHasData(list.length > 0))
      .catch(() => active && showToast("정시 대학 목록을 불러오지 못했습니다.", "error"));
    return () => {
      active = false;
    };
  }, [showToast]);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCards([]);
    if (cardStudentId) {
      createClient()
        .from("wonseo_cards")
        .select("id, university, department, category, sub_category, level, recruitment_group")
        .eq("student_id", cardStudentId)
        .eq("admission_period", "정시")
        .order("sort_order", { ascending: true })
        .then(({ data }) => active && setCards(data ?? []));
    }
    return () => {
      active = false;
    };
  }, [cardStudentId]);

  /** 선택 창이 쓰는 목록. 실패를 "일치하는 항목 없음"으로 오해하지 않게 알린다. */
  function orNotify<T>(promise: Promise<T>, empty: T): Promise<T> {
    return promise.catch(() => {
      showToast("목록을 불러오지 못했습니다. 다시 시도해 주세요.", "error");
      return empty;
    });
  }

  async function search(university: string, department: string | null, type: string) {
    if (!department) return;
    setLoading(true);
    try {
      const [offerings, cutoffs] = await Promise.all([
        fetchJeongsiOfferings(university, department),
        fetchJeongsiCutoffs(university, department),
      ]);
      const matches = (r: { admission_type: string | null }) => !type || r.admission_type === type;
      setResult({
        title: [university, department, type].filter(Boolean).join(" · "),
        offerings: offerings.filter(matches),
        cutoffs: cutoffs.filter(matches),
      });
    } catch {
      showToast("조회에 실패했습니다.", "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <h3 className="text-sm font-bold text-slate-800">정시 모집요강 및 입결 조회</h3>
        {hasData === false ? (
          <p className="text-sm text-slate-500">
            아직 등록된 정시 자료가 없어요. 전체관리자가 데이터 관리에서 정시 모집요강이나 입결을 올리면 여기서 조회할 수
            있어요.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {roster && (
              <select
                value={teacherStudentId}
                onChange={(e) => setTeacherStudentId(e.target.value)}
                aria-label="카드를 불러올 학생"
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">학생 선택(내 카드 불러오기)</option>
                {roster.map((r) => (
                  <option key={r.student_id} value={r.student_id}>
                    {r.student_id} {r.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              disabled={loading || hasData === null}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold transition flex items-center gap-1.5 disabled:opacity-60"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              {loading ? "조회 중..." : "조회하기"}
            </button>
          </div>
        )}
      </Card>

      {result && (
        <Card className="space-y-5">
          <h3 className="text-base font-bold text-slate-900">{result.title}</h3>

          <section className="space-y-3">
            <h4 className="text-sm font-bold text-slate-800">
              {result.offerings[0] ? `${result.offerings[0].year}학년도 모집요강` : "모집요강"}
            </h4>
            {result.offerings.length === 0 ? (
              <p className="text-sm text-slate-500">등록된 올해 정시 모집요강이 없어요.</p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {result.offerings.map((o) => (
                  <OfferingItem key={o.id} offering={o} />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h4 className="text-sm font-bold text-slate-800">지난 입결</h4>
            {result.cutoffs.length === 0 ? (
              <p className="text-sm text-slate-500">등록된 지난 정시 입결이 없어요.</p>
            ) : (
              <>
                <CutoffTable rows={result.cutoffs} />
                <p className="text-xs leading-relaxed text-slate-500">
                  환산점수는 대학이 정한 만점과 반영 방식에 따라 달라져요. 만점이나 모집군이 다른 해끼리는 그대로 비교하지
                  마세요. 만점이 비어 있으면 원본에 없는 것이에요. 국어·수학·탐구·평균·영어는 출처에 적힌 값을 그대로 옮긴
                  것이에요.
                </p>
              </>
            )}
          </section>
        </Card>
      )}

      <CascadingPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onComplete={(u, d, t) => void search(u, d, t)}
        fetchUniversities={() => orNotify(listJeongsiUniversities(), [])}
        fetchDepartments={async (u) => ({ list: await orNotify(listJeongsiDepartments(u), []), hasSummary: false })}
        fetchAdmissionTypes={(u, d) => orNotify(listTypes(u, d), [])}
        admissionTypeAllLabel="전체 전형 보기"
        cards={cards}
      />
    </div>
  );
}

function OfferingItem({ offering: o }: { offering: AdmissionOffering }) {
  const rows: [string, string | null][] = [
    ["전형방법", [o.selection_model === "일괄합산" ? null : o.selection_model, o.method_text].filter(Boolean).join(" ")],
    ["수능 반영", o.csat_text],
    ["수능최저", o.min_standard_applied === "Y" ? o.min_standard_text : null],
    ["지원자격", o.eligibility],
  ];
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">{o.recruitment_group}</span>
        <span className="text-sm font-bold text-slate-800">{o.admission_type}</span>
        <span className="text-xs font-semibold text-slate-500">{[o.track, o.plan_kind].filter(Boolean).join(" · ")}</span>
      </div>
      <p className="text-sm text-slate-700">
        {o.final_enrollment != null ? (
          <>
            최종 모집인원 <b className="text-slate-900">{o.final_enrollment}명</b>
            <span className="text-xs text-slate-500"> (수시 이월 반영, 처음 공고 {o.enrollment ?? "-"}명)</span>
          </>
        ) : (
          <>
            공고된 모집인원 <b className="text-slate-900">{o.enrollment != null ? `${o.enrollment}명` : "-"}</b>
            <span className="text-xs text-slate-500"> (수시 이월을 반영한 최종 인원은 아직 등록되지 않았어요)</span>
          </>
        )}
      </p>
      <dl className="space-y-1 text-xs">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <dt className="w-14 shrink-0 text-slate-500">{label}</dt>
              <dd className="min-w-0 whitespace-pre-line break-words font-semibold text-slate-700">{value}</dd>
            </div>
          ))}
      </dl>
      <p className="border-t border-slate-100 pt-2 text-xs text-slate-500">
        출처 {o.source ?? "기록 없음"} · 기준일 {o.source_date ?? "기록 없음"}
      </p>
    </div>
  );
}

function CutoffTable({ rows }: { rows: AdmissionCutoff[] }) {
  // 원본에 아예 없는 지표는 빈 열로 두지 않는다.
  const columns = CUTOFF_COLUMNS.filter(({ value }) => rows.some((r) => value(r) !== null && value(r) !== ""));
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-slate-50">
            {columns.map((c) => (
              <th key={c.label} className="whitespace-nowrap px-3 py-2 text-left font-bold text-slate-600">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-slate-100">
              {columns.map((c) => (
                <td
                  key={c.label}
                  className={`whitespace-nowrap px-3 py-2 ${c.strong ? "font-bold text-indigo-700" : "text-slate-700"}`}
                >
                  {c.value(r) ?? "-"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
