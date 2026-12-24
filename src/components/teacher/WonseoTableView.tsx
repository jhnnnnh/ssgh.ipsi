"use client";

import { cn } from "@/lib/cn";
import { CardFieldCell, type PatchCard } from "@/components/teacher/WonseoEditableCells";
import { LEVEL_TABLE_CELL_STYLE } from "@/lib/wonseo-constants";
import {
  WONSEO_SUBMITTED_TABLE_ROW_LABELS,
  WONSEO_TABLE_ROW_LABELS,
  buildChoiceColumns,
  buildSubmittedWonseoTableData,
  buildWonseoTableData,
} from "@/lib/wonseo-table-data";
import type { AdmissionMode, Roster, WonseoCard } from "@/lib/database.types";

export function WonseoTableView({
  roster,
  cards,
  mode,
  variant = "all",
  onPatch,
}: {
  roster: Roster[];
  cards: WonseoCard[];
  /** 정시는 지망 대신 모집군별 열로 보여준다. */
  mode: AdmissionMode;
  /** "submitted"면 접수 표시(is_submitted)된 카드만, 수험번호·일정 행을 더해 보여준다. */
  variant?: "all" | "submitted";
  /** 칸에서 바로 고친 값을 카드에 저장한다. */
  onPatch: PatchCard;
}) {
  const rowLabels: readonly string[] =
    variant === "submitted" ? WONSEO_SUBMITTED_TABLE_ROW_LABELS : WONSEO_TABLE_ROW_LABELS;
  const data = variant === "submitted" ? buildSubmittedWonseoTableData(roster, cards) : buildWonseoTableData(roster, cards);
  const { students } = data;
  // 탭마다 지망 칸 수가 달라 표 폭이 바뀌지 않도록 최소 6칸(수시 6회)으로 맞춘다.
  const columns = buildChoiceColumns(students, mode, 6);

  if (students.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-xs font-semibold text-slate-500">
          {variant === "submitted" ? "접수 표시된 원서가 없습니다." : "등록된 원서 카드가 없습니다."}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto isolate">
      <table className="text-xs border-collapse w-full table-fixed min-w-max">
        <colgroup>
          <col className="w-16" />
          <col className="w-16" />
          {columns.headers.map((h) => (
            <col key={h} className="w-[130px]" />
          ))}
        </colgroup>
        <thead>
          <tr>
            {["이름", "구분"].map((h, i) => (
              <th
                key={h}
                className={cn(
                  "bg-slate-900 text-white font-bold px-3 py-2.5 whitespace-nowrap sticky top-0 z-20",
                  // 이름·구분 두 열은 좌우로 밀 때 고정한다(열 너비 w-16 = 4rem).
                  i === 0 ? "left-0" : "left-16",
                )}
              >
                {h}
              </th>
            ))}
            {columns.headers.map((h) => (
              <th
                key={h}
                className="bg-slate-900 text-white font-bold px-3 py-2.5 whitespace-nowrap sticky top-0"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <StudentRows
              key={student.studentId}
              student={student}
              cells={columns.cells(student.cards)}
              rowLabels={rowLabels}
              onPatch={onPatch}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StudentRows({
  student,
  cells,
  rowLabels,
  onPatch,
}: {
  student: { studentId: string; name: string; cards: WonseoCard[] };
  cells: (WonseoCard | undefined)[];
  rowLabels: readonly string[];
  onPatch: PatchCard;
}) {
  return (
    <>
      {rowLabels.map((label, li) => (
        <tr key={label} className={cn("border-t", li === 0 ? "border-slate-400" : "border-slate-100")}>
          {li === 0 && (
            <td
              rowSpan={rowLabels.length}
              className="bg-indigo-50 text-slate-800 font-bold text-center align-middle px-2 py-2 border-r border-slate-200 whitespace-nowrap sticky left-0 z-10"
            >
              {student.name}
            </td>
          )}
          <td className="text-slate-500 font-bold px-3 py-2 whitespace-nowrap sticky left-16 z-10 bg-white shadow-[1px_0_0_0_#e2e8f0]">
            {label}
          </td>
          {cells.map((card, i) => {
            const isLevel = label === "지원정도" && card;
            return (
              <td
                key={i}
                className={cn(
                  "px-3 py-2 text-center break-words",
                  isLevel ? `font-bold ${LEVEL_TABLE_CELL_STYLE[card.level]}` : "text-slate-700",
                )}
              >
                {card ? <CardFieldCell card={card} label={label} onPatch={onPatch} /> : "-"}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
