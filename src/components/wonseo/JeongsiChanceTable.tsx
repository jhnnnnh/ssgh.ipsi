"use client";

import { useMemo, useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import {
  formatProbability,
  probabilityColor,
  studentPercentile,
  type JeongsiForecast,
  type JeongsiForecaster,
} from "@/lib/jeongsi-forecast";
import { calcJeongsiScore, findScoreProgram, findScoreUniversity } from "@/lib/jeongsi-score";
import { RECRUITMENT_GROUPS } from "@/lib/wonseo-constants";
import type { ChanceOffering } from "@/lib/jeongsi-lookup";
import type { StudentCsatScores } from "@/lib/database.types";

const SELECT_CLASS =
  "bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500";
const TH = "bg-slate-900 text-white font-bold px-3 py-2.5 whitespace-nowrap sticky top-0 z-10 max-sm:!px-2";
const TD = "px-3 py-2 text-slate-700 max-sm:!px-2";
const NUM = "text-right tabular-nums whitespace-nowrap";

const PROBABILITY_RANGES: Record<string, [number, number]> = {
  "80% 이상": [80, 100],
  "50~79%": [50, 79],
  "20~49%": [20, 49],
  "20% 미만": [0, 19],
};
const EMPTY_FILTER = { query: "", group: "", university: "", range: "" };

type Row = {
  offering: ChanceOffering;
  university: string;
  score: number;
  max: number | null;
  /** 이 학생의 선택과목으로는 지원할 수 없는 학과. */
  blocked: boolean;
  forecast: JeongsiForecast | null;
};

const tidy = (value: number | string | null, digits: number) =>
  value === null || value === "" ? "-" : Number.isFinite(Number(value)) ? Number(Number(value).toFixed(digits)) : value;

/** 지난 3개 학년도 합격자의 백분위·경쟁률·충원인원. 점수는 해마다 난이도가 달라 올해 점수와 나란히 두지 않는다. */
export function ForecastYears({ forecast, scores }: { forecast: JeongsiForecast; scores: StudentCsatScores | null }) {
  const mine = scores && studentPercentile(scores);
  const rows = [
    ...forecast.years.map((y) => [y.year, tidy(y.percentile, 1), tidy(y.competitionRate, 2), tidy(y.additionalPass, 0)]),
    ...(mine === null ? [] : [["내 백분위", tidy(mine, 1), "", ""]]),
  ];
  return (
    <table className="text-xs border-collapse w-full">
      <thead>
        <tr>
          {["학년도", "합격자 백분위", "경쟁률", "충원인원"].map((h) => (
            <th key={h} className="p-1.5 text-center font-bold text-slate-600 bg-slate-50 border border-slate-200">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells) => (
          <tr key={cells[0]}>
            {cells.map((v, i) => (
              <td key={i} className="p-1.5 text-center font-semibold text-slate-800 border border-slate-200">
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const difference = (row: Row) => (row.forecast ? Math.round((row.score - row.forecast.line) * 100) / 100 : null);

/** 한 학생의 수능 성적으로 계산할 수 있는 모든 학과의 합격 확률. */
export function JeongsiChanceTable({
  offerings,
  forecaster,
  scores,
}: {
  offerings: ChanceOffering[];
  forecaster: JeongsiForecaster;
  scores: StudentCsatScores;
}) {
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [opened, setOpened] = useState<Row | null>(null);
  const set = (patch: Partial<typeof EMPTY_FILTER>) => setFilter((f) => ({ ...f, ...patch }));
  const filtered = Object.values(filter).some(Boolean);

  const { rows, missing } = useMemo(() => {
    const missing = new Set<string>();
    const rows = offerings.flatMap((offering): Row[] => {
      const university = findScoreUniversity(offering.university);
      const program = university && findScoreProgram(university, offering.department);
      if (!program || program === "unsupported" || program.partial) return [];
      const result = calcJeongsiScore(university, program, scores);
      if (!result.ok) {
        result.missing.forEach((m) => missing.add(m));
        return [];
      }
      const blocked = result.warning !== null;
      return [
        {
          offering,
          university: university.name,
          score: result.total,
          max: program.max,
          blocked,
          forecast: blocked
            ? null
            : forecaster(university, program, offering.department, offering.admission_type, result.total),
        },
      ];
    });
    // 확률이 높은 순. 화면에 같은 %로 적히면 합격선에 가까운 학과를 먼저, 확률이 없는 학과는 맨 아래에 둔다.
    const order = (r: Row) =>
      r.forecast ? Math.min(95, Math.max(5, Math.round(r.forecast.probability * 100))) : r.blocked ? -2 : -1;
    const gap = (r: Row) => Math.abs(difference(r) ?? 0) / (r.max ?? 1);
    return { rows: rows.sort((a, b) => order(b) - order(a) || gap(a) - gap(b)), missing: [...missing] };
  }, [offerings, forecaster, scores]);

  const universities = useMemo(
    () => [...new Set(rows.map((r) => r.university))].sort((a, b) => a.localeCompare(b, "ko")),
    [rows],
  );
  const word = filter.query.replace(/\s/g, "");
  const range = PROBABILITY_RANGES[filter.range];
  const shown = rows.filter((r) => {
    const percent = r.forecast && Math.round(r.forecast.probability * 100);
    return (
      (!filter.group || r.offering.recruitment_group === filter.group) &&
      (!filter.university || r.university === filter.university) &&
      (!range || (percent !== null && percent >= range[0] && percent <= range[1])) &&
      (!word || `${r.university}${r.offering.department}`.replace(/\s/g, "").includes(word))
    );
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
        <label className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            value={filter.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder="대학·학과 검색"
            aria-label="검색"
            className={cn(SELECT_CLASS, "w-48 pl-8 font-normal")}
          />
        </label>
        <select value={filter.range} onChange={(e) => set({ range: e.target.value })} aria-label="합격 확률" className={SELECT_CLASS}>
          <option value="">확률 전체</option>
          {Object.keys(PROBABILITY_RANGES).map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <select value={filter.group} onChange={(e) => set({ group: e.target.value })} aria-label="모집군" className={SELECT_CLASS}>
          <option value="">모집군 전체</option>
          {RECRUITMENT_GROUPS.filter((g) => rows.some((r) => r.offering.recruitment_group === g)).map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select
          value={filter.university}
          onChange={(e) => set({ university: e.target.value })}
          aria-label="대학"
          className={SELECT_CLASS}
        >
          <option value="">대학 전체</option>
          {universities.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
        <span className="ml-auto text-xs text-slate-500">
          <b className="text-slate-800">{shown.length}</b>건 / 전체 {rows.length}건
        </span>
        <button
          type="button"
          onClick={() => setFilter(EMPTY_FILTER)}
          tabIndex={filtered ? 0 : -1}
          aria-hidden={!filtered}
          className={cn(
            "flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-500 hover:bg-white hover:text-slate-800",
            !filtered && "invisible",
          )}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          초기화
        </button>
      </div>

      {missing.length > 0 && (
        <p className="text-xs font-bold text-amber-700">
          수능 성적에서 {missing.join(", ")} 칸이 비어 있어 일부 학과가 빠졌어요.
        </p>
      )}
      {shown.length === 0 ? (
        <p className="text-center py-12 text-xs font-semibold text-slate-500">조건에 맞는 학과가 없습니다.</p>
      ) : (
        <div className="max-h-[70vh] overflow-auto isolate rounded-2xl border border-slate-200">
          <table className="text-xs border-collapse w-full">
            <thead>
              <tr>
                <th className={cn(TH, "text-right")}>합격 확률</th>
                <th className={cn(TH, "text-left hidden sm:table-cell")}>모집군</th>
                <th className={cn(TH, "text-left hidden sm:table-cell")}>대학</th>
                <th className={cn(TH, "text-left")}>학과</th>
                <th className={cn(TH, "text-left hidden md:table-cell")}>전형</th>
                <th className={cn(TH, "text-right hidden sm:table-cell")}>모집인원</th>
                <th className={cn(TH, "text-right")}>내 점수</th>
                <th className={cn(TH, "text-right hidden sm:table-cell")}>예상 합격선</th>
                <th className={cn(TH, "text-right")}>차이</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const diff = difference(r);
                const seats = r.offering.final_enrollment ?? r.offering.enrollment;
                return (
                  <tr
                    key={r.offering.id}
                    onClick={() => setOpened(r)}
                    className="border-t border-slate-100 cursor-pointer hover:bg-slate-50"
                  >
                    <td className={cn(TD, NUM)}>
                      {r.forecast ? (
                        <span className={cn("text-sm font-bold", probabilityColor(r.forecast.probability))}>
                          {formatProbability(r.forecast.probability)}
                        </span>
                      ) : r.blocked ? (
                        "지원 불가"
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className={cn(TD, "whitespace-nowrap hidden sm:table-cell")}>{r.offering.recruitment_group}</td>
                    <td className={cn(TD, "whitespace-nowrap hidden sm:table-cell")}>{r.university}</td>
                    <td className={cn(TD, "font-bold text-slate-800 [overflow-wrap:anywhere]")}>
                      <button type="button" onClick={() => setOpened(r)} className="text-left">
                        <span className="block font-normal text-slate-500 sm:hidden">
                          {r.offering.recruitment_group} {r.university}
                        </span>
                        {r.offering.department}
                      </button>
                    </td>
                    <td className={cn(TD, "hidden md:table-cell")}>{r.offering.admission_type}</td>
                    <td className={cn(TD, NUM, "hidden sm:table-cell")}>{seats === 0 ? "이월 시" : (seats ?? "-")}</td>
                    <td className={cn(TD, NUM)}>{r.score}</td>
                    <td className={cn(TD, NUM, "hidden sm:table-cell")}>{r.forecast?.line ?? "-"}</td>
                    <td className={cn(TD, NUM)}>{diff === null ? "-" : diff > 0 ? `+${diff}` : diff}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={opened !== null}
        onClose={() => setOpened(null)}
        title={opened ? `${opened.university} ${opened.offering.department}` : ""}
      >
        {opened && <RowDetail row={opened} scores={scores} />}
      </Modal>
    </div>
  );
}

function RowDetail({ row, scores }: { row: Row; scores: StudentCsatScores }) {
  const { offering, forecast } = row;
  const seats = offering.final_enrollment ?? offering.enrollment;
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <p className="text-xs text-slate-500">
          {[offering.recruitment_group, offering.admission_type, seats === 0 ? "수시 이월이 있을 때만 모집" : seats && `${seats}명 모집`]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="text-right">
          <p className={cn("text-3xl font-bold", forecast ? probabilityColor(forecast.probability) : "text-slate-400")}>
            {forecast ? formatProbability(forecast.probability) : "-"}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">합격 확률</p>
        </div>
      </div>
      {forecast ? (
        <>
          <div className="grid grid-cols-2 gap-px bg-slate-200 border border-slate-200">
            {[
              ["내 점수", row.score],
              ["예상 합격선", forecast.line],
            ].map(([label, value]) => (
              <div key={label} className="bg-white p-3">
                <p className="text-xs text-slate-400">{label}</p>
                <p className="text-base font-bold text-slate-800">{value}</p>
              </div>
            ))}
          </div>
          <ForecastYears forecast={forecast} scores={scores} />
        </>
      ) : (
        <p className="text-xs text-slate-500">
          {row.blocked ? "이 학생의 선택과목으로는 지원할 수 없는 학과예요." : "최근 3년 입결이 없어 확률을 계산하지 못했어요."}
        </p>
      )}
    </div>
  );
}
