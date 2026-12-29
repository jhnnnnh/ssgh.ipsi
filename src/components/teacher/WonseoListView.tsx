"use client";

import { useEffect, useMemo, useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { LEVEL_EMPHASIS_STYLE, RECRUITMENT_GROUPS } from "@/lib/wonseo-constants";
import {
  buildWonseoListColumns,
  buildWonseoListRows,
  filterSortListRows,
  textWidthEm,
  type WonseoListFilter,
  type WonseoListResult,
  type WonseoListRow,
  type WonseoListSort,
} from "@/lib/wonseo-table-data";
import { resultBadge } from "@/lib/wonseo-result";
import {
  LevelCell,
  ResultCell,
  ScheduleCell,
  TextCell,
  ApplicationNumberCell,
  type PatchCard,
} from "@/components/teacher/WonseoEditableCells";
import { CopyCell } from "@/components/teacher/CopyCell";
import type { AdmissionMode, Roster, SupportLevel, WonseoCard, WonseoCardGroup } from "@/lib/database.types";

const LEVELS: SupportLevel[] = ["상향", "소신", "적정", "하향"];
const EMPTY_FILTER: WonseoListFilter = { query: "", levels: [], category: "", university: "", group: "", result: "", sort: "student" };
const SELECT_CLASS =
  "bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500";

/**
 * 교사 "전체 보기 / 접수한 원서 보기"의 원서 목록 모드: 반 학생 모두의 원서를 원서 1장 = 1줄로 나열하고 검색·지원정도·
 * 전형유형·대학·결과로 거르고 정렬한다. 엑셀 다운로드도 지금 보이는 줄과 순서 그대로 받는다.
 */
export function WonseoListView({
  roster,
  cards,
  groups,
  mode,
  variant = "all",
  onPatch,
  onShownChange,
  onBirthChange,
}: {
  roster: Roster[];
  cards: WonseoCard[];
  groups: WonseoCardGroup[];
  mode: AdmissionMode;
  /** "submitted"면 접수 표시(is_submitted)된 카드만, 지망·수험번호·일정 열을 더해 보여준다. */
  variant?: "all" | "submitted";
  /** 칸에서 바로 고친 값을 카드에 저장한다. */
  onPatch: PatchCard;
  /** 지금 보이는 줄(필터·정렬 적용)을 알린다. 엑셀 다운로드가 쓴다. */
  onShownChange: (shown: { rows: WonseoListRow[]; sort: WonseoListSort }) => void;
  onBirthChange: (studentId: string, raw: string) => void;
}) {
  const [filter, setFilter] = useState<WonseoListFilter>(EMPTY_FILTER);
  // 수시에서 고른 필터가 정시 목록을 비워 보이게 하지 않도록, 모드가 바뀌면 처음부터 고른다.
  const [filterMode, setFilterMode] = useState(mode);
  if (filterMode !== mode) {
    setFilterMode(mode);
    setFilter(EMPTY_FILTER);
  }
  const submitted = variant === "submitted";
  const births = useMemo(() => new Map(roster.map((r) => [r.student_id, r.birth_date ?? ""])), [roster]);
  const rows = useMemo(() => buildWonseoListRows(roster, cards, variant, groups), [roster, cards, variant, groups]);
  // 열 너비는 반 전체 원서 기준이라 탭·정렬·필터를 바꿔도 표가 흔들리지 않는다.
  const columns = useMemo(() => buildWonseoListColumns(roster, cards, variant, mode, groups), [roster, cards, variant, mode, groups]);
  const shown = useMemo(() => filterSortListRows(rows, filter), [rows, filter]);
  useEffect(() => onShownChange({ rows: shown, sort: filter.sort }), [onShownChange, shown, filter.sort]);
  const categories = useMemo(() => uniqueSorted(rows.map((r) => r.card.category)), [rows]);
  const universities = useMemo(() => uniqueSorted(rows.map((r) => r.card.university)), [rows]);
  const set = (patch: Partial<WonseoListFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const filtered = JSON.stringify(filter) !== JSON.stringify(EMPTY_FILTER);

  if (rows.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-xs font-semibold text-slate-500">
          {submitted ? "접수 표시된 원서가 없습니다." : "등록된 원서 카드가 없습니다."}
        </p>
      </div>
    );
  }

  // 화면의 결과 칸은 칩("예비 6 ▾ 등록")만 보이므로 그 글자에 맞춘다. 공용 너비는 경로까지 적는 엑셀용이라 넓다.
  // 4.7 = 칸 여백 2 + 칩 테두리·여백·화살표 2.7
  const resultWidthEm =
    4.7 + Math.max(2, ...rows.map((r) => textWidthEm(resultBadge(r.card).label + (r.card.enrolled ? " 등록" : ""))));
  // 생년월일은 화면에서만 수험번호 뒤에 둔다(합격자 조회에 둘이 같이 필요하다). 엑셀 열은 그대로다.
  const viewColumns = columns.flatMap((c) => {
    if (c.label === "결과") return [{ ...c, widthEm: resultWidthEm }];
    if (submitted && c.label === "수험번호") return [c, { label: "생년월일", widthEm: 8 }];
    return [c];
  });
  const tableWidthEm = viewColumns.reduce((sum, c) => sum + c.widthEm, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
        <label className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            value={filter.query}
            onChange={(e) => set({ query: e.target.value })}
            placeholder="이름·학번·대학·학과 검색"
            aria-label="검색"
            className={cn(SELECT_CLASS, "w-56 pl-8 font-normal")}
          />
        </label>
        <div className="flex gap-1" role="group" aria-label="지원정도">
          {LEVELS.map((level) => {
            const on = filter.levels.includes(level);
            return (
              <button
                key={level}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  set({ levels: on ? filter.levels.filter((l) => l !== level) : [...filter.levels, level] })
                }
                className={cn(
                  "px-2.5 py-1.5 rounded-lg text-xs font-bold transition",
                  on
                    ? LEVEL_EMPHASIS_STYLE[level].badge
                    : "bg-white border border-slate-200 text-slate-500 hover:border-slate-300",
                )}
              >
                {level}
              </button>
            );
          })}
        </div>
        {mode === "정시" && (
          <select
            value={filter.group}
            onChange={(e) => set({ group: e.target.value })}
            aria-label="모집군"
            className={SELECT_CLASS}
          >
            <option value="">모집군 전체</option>
            {RECRUITMENT_GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        )}
        <select
          value={filter.category}
          onChange={(e) => set({ category: e.target.value })}
          aria-label="전형유형"
          className={SELECT_CLASS}
        >
          <option value="">전형유형 전체</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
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
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <select
          value={filter.result}
          onChange={(e) => set({ result: e.target.value as WonseoListResult | "" })}
          aria-label="결과"
          className={SELECT_CLASS}
        >
          <option value="">결과 전체</option>
          <option value="합격">합격</option>
          <option value="예비">예비</option>
          <option value="불합격">불합격</option>
        </select>
        <select
          value={filter.sort}
          onChange={(e) => set({ sort: e.target.value as WonseoListSort })}
          aria-label="정렬"
          className={SELECT_CLASS}
        >
          <option value="student">학번순</option>
          <option value="university">대학순</option>
          <option value="department">학과순</option>
          <option value="level">지원정도순</option>
          {submitted && <option value="date">날짜순</option>}
        </select>
        {/* 건수와 초기화는 한 덩어리로 줄바꿈한다. 따로 두면 안 보이는 버튼만 빈 줄에 남는다. */}
        <div className="ml-auto flex items-center gap-2">
          <span className="text-xs text-slate-500">
            <b className="text-slate-800">{shown.length}</b>건 / 전체 {rows.length}건
          </span>
          {/* 필터가 없을 때도 자리를 차지해 필터 줄이 움직이지 않게 한다. */}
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
      </div>

      {shown.length === 0 ? (
        <p className="text-center py-12 text-xs font-semibold text-slate-500">조건에 맞는 원서가 없습니다.</p>
      ) : (
        <div className="overflow-x-auto isolate rounded-2xl border border-slate-200">
          <table className="text-xs border-collapse table-fixed" style={{ width: `${tableWidthEm}em` }}>
            <colgroup>
              {viewColumns.map((c) => (
                <col key={c.label} style={{ width: `${c.widthEm}em` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {viewColumns.map(({ label: h }, i) => (
                  <th
                    key={h}
                    className={cn(
                      "bg-slate-900 text-white font-bold px-3 py-2.5 text-left whitespace-nowrap sticky top-0 overflow-hidden",
                      // 첫 열(학생)은 좌우로 밀 때 고정한다.
                      i === 0 && "left-0 z-20",
                    )}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, i) => {
                const { card } = row;
                // 학번순일 때만 같은 학생의 원서가 붙어 있으므로 그때만 학생 경계를 긋는다.
                const newStudent = filter.sort === "student" && i > 0 && shown[i - 1].studentId !== row.studentId;
                return (
                  <tr
                    key={card.id}
                    className={cn(
                      "border-t border-slate-100",
                      // 줄(tr) 테두리는 고정 칸 아래에서 끊기거나 화면 배율에 따라 흐려져서, 칸마다 직접 긋는다.
                      newStudent &&
                        "[&>td]:shadow-[inset_0_2px_0_0_#596579] [&>td:first-child]:shadow-[inset_0_2px_0_0_#596579,1px_0_0_0_#e2e8f0]",
                    )}
                  >
                    <td className="px-3 py-2 font-bold text-slate-800 break-words sticky left-0 z-10 bg-white shadow-[1px_0_0_0_#e2e8f0]">
                      <span className="text-slate-400 font-semibold mr-1.5">{row.studentId}</span>
                      {row.name}
                    </td>
                    <td className="px-3 py-2 text-slate-700">{row.rankLabel}</td>
                    <td className="px-3 py-2">
                      <LevelCell card={card} onPatch={onPatch} />
                    </td>
                    <td className="px-3 py-2">
                      <TextCell card={card} field="university" onPatch={onPatch} />
                    </td>
                    <td className="px-3 py-2">
                      <TextCell card={card} field="department" onPatch={onPatch} />
                    </td>
                    <td className="px-3 py-2">
                      <TextCell card={card} field="category" onPatch={onPatch} />
                    </td>
                    <td className="px-3 py-2">
                      <TextCell card={card} field="sub_category" onPatch={onPatch} />
                    </td>
                    <td className="px-3 py-2">
                      <ResultCell card={card} onPatch={onPatch} />
                    </td>
                    {submitted && (
                      <>
                        <td className="px-3 py-2">
                          <ApplicationNumberCell card={card} onPatch={onPatch} />
                        </td>
                        <td className="px-3 py-2 text-[10px] text-slate-500">
                          <CopyCell value={births.get(row.studentId) ?? ""} label="생년월일" onCommit={(v) => onBirthChange(row.studentId, v)} />
                        </td>
                        <td className="px-3 py-2">
                          <ScheduleCell card={card} onPatch={onPatch} />
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function uniqueSorted(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v?.trim())))].sort((a, b) => a.localeCompare(b, "ko"));
}
