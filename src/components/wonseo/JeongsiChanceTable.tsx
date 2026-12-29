"use client";

import { useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, RotateCcw, Search } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { DEPARTMENT_FIELDS, departmentFields } from "@/lib/department-field";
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
import type { StudentCsatScores, WonseoCard } from "@/lib/database.types";

const SELECT_CLASS =
  "bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500";
const TH = "bg-slate-900 text-white font-bold px-3 py-2.5 whitespace-nowrap sticky top-0 z-10 max-sm:!px-2";
const TD = "px-3 py-2 text-slate-700 max-sm:!px-2";
const NUM = "text-right tabular-nums whitespace-nowrap";

/** 합격률 구간. 고르면 옆 칸에 숫자가 들어가고, 숫자를 직접 고치면 '직접 지정'이 된다. */
const PROBABILITY_RANGES: Record<string, [string, string]> = {
  "80% 이상": ["80", ""],
  "50~79%": ["50", "79"],
  "20~49%": ["20", "49"],
  "20% 미만": ["", "19"],
};
const EMPTY_FILTER = {
  query: "",
  groups: [] as string[],
  fields: [] as string[],
  universities: [] as string[],
  min: "",
  max: "",
};

const REGIONS: Record<string, string[]> = {
  울산: ["울산대"],
  경남: ["가야대", "경남대", "경상국립대", "영산대", "인제대", "진주교대", "창신대", "창원대"],
};
const regionOf = (university: string) =>
  Object.keys(REGIONS).find((r) => REGIONS[r].includes(university.replace(/^국립/, ""))) ?? "부산";

const squash = (text: string) => text.toLowerCase().replace(/[^가-힣a-z0-9]/g, "");

/** 띄어쓰기는 모두 들어간 학과, 쉼표는 그중 하나라도 맞는 학과. 예: "부산대 경영, 간호" */
function matchesQuery(query: string, text: string): boolean {
  const choices = query
    .split(",")
    .map((part) => part.split(/\s+/).map(squash).filter(Boolean))
    .filter((words) => words.length > 0);
  return choices.length === 0 || choices.some((words) => words.every((w) => squash(text).includes(w)));
}

/** 여러 개를 고를 수 있는 필터. 묶음 이름이 있으면 그 묶음을 한 번에 고르고 푼다. */
function MultiFilter({
  label,
  groups,
  value,
  onChange,
}: {
  label: string;
  groups: { name?: string; options: string[] }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute("open");
  const toggle = (names: string[], on: boolean) =>
    onChange(on ? [...new Set([...value, ...names])] : value.filter((v) => !names.includes(v)));
  // 묶음 하나를 통째로 골랐으면 그 이름으로 짧게 보여준다(예: 부산).
  const whole = groups.find((g) => g.name && g.options.length === value.length && g.options.every((o) => value.includes(o)));
  return (
    <details
      ref={ref}
      className="relative"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        close();
        ref.current?.querySelector("summary")?.focus();
      }}
    >
      <summary
        aria-label={label}
        className={cn(SELECT_CLASS, "flex cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden")}
      >
        {whole?.name ?? (value.length === 0 ? label : value.length === 1 ? value[0] : `${value[0]} 외 ${value.length - 1}`)}
        <ChevronDown className="w-3.5 h-3.5" />
      </summary>
      <div
        tabIndex={-1}
        className="absolute left-0 z-20 mt-1 max-h-80 w-max min-w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-lg focus:outline-none"
      >
        {groups.map(({ name, options }) => (
          <div key={name ?? label}>
            {[...(name ? [name] : []), ...options].map((option, i) => {
              const heading = !!name && i === 0;
              const names = heading ? options : [option];
              return (
                <label
                  key={option}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50",
                    heading && "font-bold text-slate-900",
                    name && !heading && "pl-6",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={names.every((n) => value.includes(n))}
                    onChange={(e) => toggle(names, e.target.checked)}
                  />
                  {option}
                </label>
              );
            })}
          </div>
        ))}
      </div>
    </details>
  );
}

export type Row = {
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

const typeName = (type: string | null) => squash(type?.trim() || "일반전형").replace(/전형$/, "");
/** 이미 원서 카드로 만든 모집단위인지. 직접 만든 카드의 "부산대학교" 같은 표기도 같은 대학으로 본다. */
const hasCard = (cards: WonseoCard[], { university, offering }: Row) =>
  cards.some(
    (c) =>
      findScoreUniversity(c.university ?? "")?.name === university &&
      squash(c.department ?? "") === squash(offering.department) &&
      c.recruitment_group === offering.recruitment_group &&
      typeName(c.sub_category) === typeName(offering.admission_type),
  );

const seatsOf = (row: Row) => row.offering.final_enrollment ?? row.offering.enrollment;
const shownPercent = (row: Row) =>
  row.forecast && Math.min(95, Math.max(5, Math.round(row.forecast.probability * 100)));

const COLUMNS: { label: string; className?: string; value: (row: Row) => number | string | null }[] = [
  { label: "합격률", className: "text-right", value: shownPercent },
  { label: "모집군", className: "hidden sm:table-cell", value: (r) => r.offering.recruitment_group },
  { label: "대학", className: "hidden sm:table-cell", value: (r) => r.university },
  { label: "학과", value: (r) => r.offering.department },
  { label: "전형", className: "hidden md:table-cell", value: (r) => r.offering.admission_type },
  { label: "모집인원", className: "text-right hidden sm:table-cell", value: seatsOf },
  { label: "내 점수", className: "text-right", value: (r) => r.score },
  { label: "예상 합격선", className: "text-right hidden sm:table-cell", value: (r) => r.forecast?.line ?? null },
  { label: "차이", className: "text-right", value: difference },
];
const DEFAULT_SORT = { label: "합격률", descending: true };

/** 값이 같으면 원래 순서를 지키고, 값이 없는 학과는 방향과 상관없이 맨 아래에 둔다. */
function sortRows(rows: Row[], sort: typeof DEFAULT_SORT): Row[] {
  const { value } = COLUMNS.find((c) => c.label === sort.label)!;
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "ko");
    return sort.descending ? -order : order;
  });
}

/** 한 학생의 수능 성적으로 계산할 수 있는 모든 학과의 합격률. */
export function JeongsiChanceTable({
  offerings,
  forecaster,
  scores,
  cards,
  onAdd,
}: {
  offerings: ChanceOffering[];
  forecaster: JeongsiForecaster;
  scores: StudentCsatScores;
  /** 이 학생의 정시 원서 카드. 아직 못 받았으면 null이고 그동안은 추가할 수 없다. */
  cards: WonseoCard[] | null;
  onAdd: (row: Row) => Promise<void>;
}) {
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [adding, setAdding] = useState(false);
  /** 화면이 바뀌기 전에 연달아 눌러도 카드가 두 장 생기지 않게 한다. */
  const addingNow = useRef(false);
  const [opened, setOpened] = useState<Row | null>(null);
  const set = (patch: Partial<typeof EMPTY_FILTER>) => setFilter((f) => ({ ...f, ...patch }));
  const filtered = Object.values(filter).some((v) => v.length > 0);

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
    const order = (r: Row) => shownPercent(r) ?? (r.blocked ? -2 : -1);
    const gap = (r: Row) => Math.abs(difference(r) ?? 0) / (r.max ?? 1);
    return { rows: rows.sort((a, b) => order(b) - order(a) || gap(a) - gap(b)), missing: [...missing] };
  }, [offerings, forecaster, scores]);

  const universities = useMemo(
    () => [...new Set(rows.map((r) => r.university))].sort((a, b) => a.localeCompare(b, "ko")),
    [rows],
  );
  const low = filter.min === "" ? 0 : Number(filter.min);
  const high = filter.max === "" ? 100 : Number(filter.max);
  const range = Object.keys(PROBABILITY_RANGES).find(
    (r) => PROBABILITY_RANGES[r][0] === filter.min && PROBABILITY_RANGES[r][1] === filter.max,
  );
  const sorted = useMemo(() => sortRows(rows, sort), [rows, sort]);
  const shown = sorted.filter((r) => {
    const percent = shownPercent(r);
    // "95% 이상"은 95~100, "5% 이하"는 0~5를 뜻하므로 겹치기만 하면 보여준다.
    const inRange =
      percent !== null && (percent === 95 ? 100 : percent) >= low && (percent === 5 ? 0 : percent) <= high;
    return (
      (!filter.groups.length || filter.groups.includes(r.offering.recruitment_group ?? "")) &&
      (!filter.universities.length || filter.universities.includes(r.university)) &&
      (!filter.fields.length || departmentFields(r.offering.department).some((f) => filter.fields.includes(f))) &&
      ((filter.min === "" && filter.max === "") || inRange) &&
      matchesQuery(filter.query, `${r.university} ${r.offering.department}`)
    );
  });

  const added = !!(opened && cards && hasCard(cards, opened));
  async function add(row: Row) {
    if (addingNow.current) return;
    addingNow.current = true;
    setAdding(true);
    await onAdd(row);
    addingNow.current = false;
    setAdding(false);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
        <label className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            value={filter.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder="예: 부산대 경영, 간호"
            aria-label="검색"
            className={cn(SELECT_CLASS, "w-44 pl-8 font-normal")}
          />
        </label>
        <MultiFilter
          label="대학"
          groups={["부산", "울산", "경남"]
            .map((name) => ({ name, options: universities.filter((u) => regionOf(u) === name) }))
            .filter((g) => g.options.length > 0)}
          value={filter.universities}
          onChange={(universities) => set({ universities })}
        />
        <MultiFilter
          label="계열"
          groups={[{ options: [...DEPARTMENT_FIELDS] }]}
          value={filter.fields}
          onChange={(fields) => set({ fields })}
        />
        <MultiFilter
          label="모집군"
          groups={[{ options: RECRUITMENT_GROUPS.filter((g) => rows.some((r) => r.offering.recruitment_group === g)) }]}
          value={filter.groups}
          onChange={(groups) => set({ groups })}
        />
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <select
            value={range ?? (filter.min || filter.max ? "직접 지정" : "")}
            onChange={(e) => {
              const [min, max] = PROBABILITY_RANGES[e.target.value] ?? ["", ""];
              set({ min, max });
            }}
            aria-label="합격률"
            className={SELECT_CLASS}
          >
            <option value="">합격률</option>
            {Object.keys(PROBABILITY_RANGES).map((r) => (
              <option key={r}>{r}</option>
            ))}
            <option disabled hidden>
              직접 지정
            </option>
          </select>
          {(["min", "max"] as const).map((key) => (
            <span key={key} className="flex items-center gap-1.5">
              {key === "max" && "~"}
              <input
                value={filter[key]}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
                  set({ [key]: digits && String(Math.min(100, Number(digits))) });
                }}
                inputMode="numeric"
                placeholder={key === "min" ? "0" : "100"}
                aria-label={key === "min" ? "최저 합격률" : "최고 합격률"}
                className={cn(SELECT_CLASS, "w-12 !px-1 text-center")}
              />
            </span>
          ))}
          %
        </div>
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
                {COLUMNS.map(({ label, className }) => {
                  const active = sort.label === label;
                  const numeric = className?.includes("text-right") ?? false;
                  const Arrow = sort.descending ? ArrowDown : ArrowUp;
                  return (
                    <th
                      key={label}
                      aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}
                      className={cn(TH, "text-left", className)}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          // 숫자는 큰 값부터, 글자는 가나다순부터. 다시 누르면 반대로 바뀐다.
                          setSort({ label, descending: active ? !sort.descending : numeric });
                          e.currentTarget.closest("div")?.scrollTo({ top: 0 });
                        }}
                        className={cn("inline-flex items-center gap-1 font-bold", numeric && "flex-row-reverse")}
                      >
                        {label}
                        <Arrow aria-hidden className={cn("w-3 h-3", !active && "invisible")} />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const diff = difference(r);
                const seats = seatsOf(r);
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
                        {cards && hasCard(cards, r) && (
                          <Check aria-label="원서 카드에 있음" className="ml-1 inline w-3.5 h-3.5 text-indigo-600" />
                        )}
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
        footer={
          opened &&
          !opened.blocked && (
            <button
              type="button"
              disabled={!cards || added || adding}
              onClick={() => void add(opened)}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-60"
            >
              {added ? "추가됨" : adding ? "추가하는 중" : "원서 카드에 추가"}
            </button>
          )
        }
      >
        {opened && <RowDetail row={opened} scores={scores} />}
      </Modal>
    </div>
  );
}

function RowDetail({ row, scores }: { row: Row; scores: StudentCsatScores }) {
  const { offering, forecast } = row;
  const seats = seatsOf(row);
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
          <p className="text-xs text-slate-400 mt-0.5">합격률</p>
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
