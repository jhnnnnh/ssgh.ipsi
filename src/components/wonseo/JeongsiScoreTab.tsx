"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/providers/ToastProvider";
import { CsatScoresButton } from "@/components/wonseo/CsatScoresButton";
import { ForecastYears, JeongsiChanceTable, type Row } from "@/components/wonseo/JeongsiChanceTable";
import {
  buildJeongsiForecaster,
  formatProbability,
  probabilityColor,
  type JeongsiForecaster,
} from "@/lib/jeongsi-forecast";
import { addJeongsiCard, fetchJeongsiChanceData } from "@/lib/jeongsi-lookup";
import { createClient } from "@/lib/supabase/client";
import {
  JEONGSI_SCORE_YEAR,
  SCORE_UNIVERSITIES,
  calcJeongsiScore,
  compareWithCuts,
  findScoreProgram,
  findScoreUniversity,
  parseScore,
  type ScoreProgram,
  type ScoreUniversity,
} from "@/lib/jeongsi-score";
import { buildJeongsiSections } from "@/lib/wonseo-rank";
import type { Roster, StudentCsatScores, WonseoCard } from "@/lib/database.types";

const FIELD_CLASS =
  "min-w-0 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500";
const BUTTON_CLASS =
  "shrink-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-60";

/** 정시 계산기: 수능 성적을 대학별 환산점수로 바꾸고 학과별 합격 가능성을 보여준다. */
export function JeongsiScoreTab({
  studentId,
  roster,
}: {
  studentId?: string;
  roster?: Pick<Roster, "student_id" | "name">[];
}) {
  const [pickedStudentId, setPickedStudentId] = useState("");
  const target = studentId ?? pickedStudentId;
  const picker = roster && (
    <select
      value={pickedStudentId}
      onChange={(e) => setPickedStudentId(e.target.value)}
      aria-label="학생 선택"
      className={FIELD_CLASS}
    >
      <option value="">학생 선택</option>
      {roster.map((r) => (
        <option key={r.student_id} value={r.student_id}>
          {r.student_id} {r.name}
        </option>
      ))}
    </select>
  );
  return target ? (
    // 학생을 바꾸면 이전 학생의 성적과 카드가 남지 않게 통째로 새로 만든다.
    <StudentScores key={target} studentId={target} picker={picker} />
  ) : (
    <Card>{picker}</Card>
  );
}

function StudentScores({ studentId, picker }: { studentId: string; picker?: React.ReactNode }) {
  const showToast = useToast();
  const [scores, setScores] = useState<StudentCsatScores | null>(null);
  const [cards, setCards] = useState<WonseoCard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchJeongsiChanceData>> | null>(null);
  const [dataFailed, setDataFailed] = useState(false);
  const forecaster = useMemo(() => data && buildJeongsiForecaster(data.cuts), [data]);
  const receiveScores = useCallback((_: string, next: StudentCsatScores | null) => setScores(next), []);

  useEffect(() => {
    let active = true;
    fetchJeongsiChanceData(
      SCORE_UNIVERSITIES.map((u) => u.name),
      JEONGSI_SCORE_YEAR,
    )
      .then((next) => active && setData(next))
      .catch(() => active && setDataFailed(true));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    createClient()
      .from("wonseo_cards")
      .select("*")
      .eq("student_id", studentId)
      .eq("admission_period", "정시")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return;
        setFailed(!!error);
        setCards(data ? buildJeongsiSections(data).flatMap((s) => s.cards) : []);
      });
    return () => {
      active = false;
    };
  }, [studentId]);

  async function addCard({ university, offering, score }: Row) {
    try {
      const card = await addJeongsiCard(studentId, university, offering, score, cards?.length ?? 0);
      setCards((list) => buildJeongsiSections([...(list ?? []), card]).flatMap((s) => s.cards));
      showToast("정시원서에 카드를 추가했습니다.", "success");
    } catch {
      showToast("카드를 추가하지 못했습니다. 다시 시도해 주세요.", "error");
    }
  }

  async function saveScore(card: WonseoCard, text: string) {
    const { data, error } = await createClient()
      .from("wonseo_cards")
      .update({ calculated_grade: text || null })
      .eq("id", card.id)
      .select("id");
    if (error || !data?.length) {
      showToast("저장하지 못했습니다. 다시 시도해 주세요.", "error");
      return;
    }
    setCards((list) => list?.map((c) => (c.id === card.id ? { ...c, calculated_grade: text || null } : c)) ?? null);
    showToast("원서 카드에 저장했습니다.", "success");
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {picker}
          <CsatScoresButton studentId={studentId} onScores={receiveScores} />
        </div>
        {!scores ? (
          <p className="text-sm text-slate-500">수능 성적을 입력하면 학과별 합격률이 나와요.</p>
        ) : dataFailed ? (
          <p className="text-sm text-slate-500">모집요강과 지난 입결을 불러오지 못했어요. 새로고침해 주세요.</p>
        ) : data && forecaster ? (
          <JeongsiChanceTable
            offerings={data.offerings}
            forecaster={forecaster}
            scores={scores}
            cards={failed ? null : cards}
            onAdd={addCard}
          />
        ) : (
          <p className="text-sm text-slate-500">불러오는 중이에요.</p>
        )}
      </Card>
      <Card className="space-y-4">
        <h3 className="text-sm font-bold text-slate-800">내 원서 카드</h3>
        {failed ? (
          <p className="text-sm text-slate-500">원서 카드를 불러오지 못했어요. 새로고침해 주세요.</p>
        ) : cards === null ? (
          <p className="text-sm text-slate-500">불러오는 중이에요.</p>
        ) : cards.length === 0 ? (
          <p className="text-sm text-slate-500">정시원서에 카드를 추가하면 여기에 점수가 나와요.</p>
        ) : (
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {cards.map((card) => (
              <CardScore key={card.id} card={card} scores={scores} forecaster={forecaster} onSave={saveScore} />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function CardScore({
  card,
  scores,
  forecaster,
  onSave,
}: {
  card: WonseoCard;
  scores: StudentCsatScores | null;
  forecaster: JeongsiForecaster | null;
  onSave: (card: WonseoCard, text: string) => Promise<void>;
}) {
  const university = findScoreUniversity(card.university ?? "");
  const found = university && findScoreProgram(university, card.department ?? "");
  const [manualLabel, setManualLabel] = useState("");
  const program =
    found === "unsupported" ? null : (found ?? university?.programs.find((p) => p.label === manualLabel) ?? null);
  const result = university && program ? calcJeongsiScore(university, program, scores) : null;
  const computed = result?.ok ? result.total : null;

  const savedText = card.calculated_grade ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const text = draft ?? savedText;
  const typed = parseScore(text);
  // 적어 둔 점수가 있으면 그것을, 없으면 계산한 점수를 지난 컷과 비교한다. 수능 일부만 계산한 점수는 비교하지 않는다.
  const mine = typed
    ? { score: typed.score, max: typed.max ?? (program && !program.partial ? program.max : null) }
    : text.trim() === "" && computed !== null && program && !program.partial
      ? { score: computed, max: program.max }
      : null;
  const forecast =
    mine && university && program && !(result?.ok && result.warning) && (mine.max === null || mine.max === program.max)
      ? (forecaster?.(university, program, card.department ?? "", card.sub_category?.trim() || "일반전형", mine.score) ?? null)
      : null;
  const comparisons = mine ? compareWithCuts(mine, card.recent_results ?? []) : [];

  async function save(value: string) {
    setSaving(true);
    await onSave(card, value.trim());
    setSaving(false);
    setDraft(null);
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <h4 className="text-sm font-bold text-slate-900">
          {card.recruitment_group} {card.university} {card.department}
        </h4>
        {forecast && (
          <span className={`ml-auto text-lg font-bold ${probabilityColor(forecast.probability)}`}>
            {formatProbability(forecast.probability)}
          </span>
        )}
      </div>

      {!university || found === "unsupported" ? (
        <p className="text-xs leading-relaxed text-slate-500">
          {university
            ? "실기나 학생부가 함께 반영되는 모집단위라 자동으로 계산하지 않아요."
            : "이 대학은 아직 자동으로 계산하지 못해요."}{" "}
          대학 공식 계산기에서 나온 점수를 아래에 적으면 지난 합격선과 비교해 드려요.
        </p>
      ) : (
        <>
          {found === null && (
            <label className="block space-y-1 text-xs text-slate-500">
              <span>요강에서 같은 이름의 모집단위를 찾지 못했어요. 계열을 골라 주세요.</span>
              <select
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                className={`${FIELD_CLASS} w-full`}
              >
                <option value="">계열 선택</option>
                {university.programs.map((p) => (
                  <option key={p.label} value={p.label}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {program && <ScoreDetail university={university} program={program} scores={scores} />}
        </>
      )}

      <div className="space-y-1">
        <label className="block text-xs font-bold text-slate-600" htmlFor={`score-${card.id}`}>
          카드에 저장할 나의 환산점수
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={`score-${card.id}`}
            value={text}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={computed !== null ? String(computed) : "예: 843.6"}
            className={`${FIELD_CLASS} w-32 flex-1`}
          />
          {draft !== null && draft.trim() !== savedText ? (
            <button type="button" disabled={saving} onClick={() => void save(draft)} className={BUTTON_CLASS}>
              저장
            </button>
          ) : (
            computed !== null &&
            !program?.partial &&
            savedText !== String(computed) && (
              <button type="button" disabled={saving} onClick={() => void save(String(computed))} className={BUTTON_CLASS}>
                계산한 점수로 저장
              </button>
            )
          )}
        </div>
        {text.trim() !== "" && !typed && <p className="text-xs text-rose-700">숫자로 적어야 비교할 수 있어요.</p>}
        {typed && computed !== null && !program?.partial && typed.score !== computed && (
          <p className="text-xs text-amber-700">위에서 계산한 점수와 달라요. 아래 비교에는 여기 적은 점수를 써요.</p>
        )}
      </div>

      {forecast && <ForecastYears forecast={forecast} scores={scores} />}
      {mine &&
        !forecast &&
        (comparisons.length === 0 ? (
          <p className="text-xs text-slate-500">카드에 지난 입결의 환산 컷을 적으면 차이를 보여줘요.</p>
        ) : (
          <div className="space-y-1.5">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="text-slate-500">
                  <th className="py-1 text-left font-bold">학년도</th>
                  <th className="py-1 text-right font-bold">50% 컷과 차이</th>
                  <th className="py-1 text-right font-bold">70% 컷과 차이</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((c, i) => (
                  <tr key={`${c.year}-${i}`} className="border-t border-slate-100">
                    <td className="py-1.5 text-slate-700">
                      {c.year || "-"}
                      {c.unknownMax && <span className="block font-bold text-amber-700">만점 확인 필요</span>}
                    </td>
                    {c.differentMax && c.diff50 === null && c.diff70 === null ? (
                      <td colSpan={2} className="py-1.5 text-right text-slate-500">
                        만점이 달라 비교하지 않아요
                      </td>
                    ) : (
                      [c.diff50, c.diff70].map((d, j) => <Diff key={j} value={d} />)
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {comparisons.some((c) => c.unknownMax) && (
              <p className="text-xs text-slate-500">만점이 지금과 다르면 이 차이는 맞지 않아요.</p>
            )}
          </div>
        ))}
    </section>
  );
}

function Diff({ value }: { value: number | null }) {
  if (value === null) return <td className="py-1.5 text-right text-slate-400">-</td>;
  const label = value === 0 ? "같음" : `${Math.abs(value)}점 ${value > 0 ? "높음" : "낮음"}`;
  return (
    <td className={`py-1.5 text-right font-bold ${value >= 0 ? "text-indigo-700" : "text-rose-700"}`}>{label}</td>
  );
}

function ScoreDetail({
  university,
  program,
  scores,
}: {
  university: ScoreUniversity;
  program: ScoreProgram;
  scores: StudentCsatScores | null;
}) {
  const result = calcJeongsiScore(university, program, scores);
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-xs">
      {result.ok ? (
        <>
          <p className="text-slate-600">
            <b className="text-xl text-slate-900">{result.total}</b>
점
          </p>
          <p className="leading-relaxed text-slate-600">
            {result.parts.map((p) => `${p.label} ${Math.round(p.value * 10000) / 10000}`).join(" + ")}
          </p>
          {[result.warning, program.partial].filter(Boolean).map((w) => (
            <p key={w} className="font-bold text-amber-700">
              {w}
            </p>
          ))}
        </>
      ) : (
        <p className="leading-relaxed text-slate-600">
          {scores
            ? `수능 성적에서 ${result.missing.join(", ")} 칸을 채우면 계산해요.`
            : "수능 성적을 입력하면 계산해요."}
        </p>
      )}
    </div>
  );
}

