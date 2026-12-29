"use client";

import { cn } from "@/lib/cn";
import { CardFieldCell, type PatchCard } from "@/components/teacher/WonseoEditableCells";
import { CopyCell } from "@/components/teacher/CopyCell";
import {
  WONSEO_SUBMITTED_TABLE_ROW_LABELS,
  WONSEO_TABLE_ROW_LABELS,
  buildChoiceColumns,
  buildSubmittedWonseoTableData,
  buildWonseoTableData,
} from "@/lib/wonseo-table-data";
import type { AdmissionMode, Roster, WonseoCard, WonseoCardGroup } from "@/lib/database.types";

export function WonseoTableView({
  roster,
  cards,
  groups,
  mode,
  variant = "all",
  onPatch,
  onBirthChange,
}: {
  roster: Roster[];
  cards: WonseoCard[];
  groups: WonseoCardGroup[];
  /** 정시는 지망 대신 모집군별 열로 보여준다. */
  mode: AdmissionMode;
  /** "submitted"면 접수 표시(is_submitted)된 카드만, 수험번호·일정 행을 더해 보여준다. */
  variant?: "all" | "submitted";
  /** 칸에서 바로 고친 값을 카드에 저장한다. */
  onPatch: PatchCard;
  onBirthChange: (studentId: string, raw: string) => void;
}) {
  const births = new Map(roster.map((r) => [r.student_id, r.birth_date ?? ""]));
  const rowLabels: readonly string[] =
    variant === "submitted" ? WONSEO_SUBMITTED_TABLE_ROW_LABELS : WONSEO_TABLE_ROW_LABELS;
  const data = variant === "submitted" ? buildSubmittedWonseoTableData(roster, cards) : buildWonseoTableData(roster, cards, groups);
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
    <div className="overflow-x-auto isolate rounded-2xl border border-slate-200">
      {/* 이름·구분은 고정 폭, 남는 폭은 폭을 안 정한 지망 열만 나눠 갖는다. 지망 열은 최소 130px. */}
      <table
        className="text-xs border-collapse w-full table-fixed"
        style={{ minWidth: 64 + 80 + 130 * columns.headers.length }}
      >
        <colgroup>
          <col className="w-16" />
          <col className="w-20" />
          {columns.headers.map((h) => (
            <col key={h} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {["이름", "구분"].map((h, i) => (
              <th
                key={h}
                className={cn(
                  "bg-slate-900 text-white font-bold px-3 py-2.5 text-left whitespace-nowrap sticky top-0 z-20",
                  // 이름·구분 두 열은 좌우로 밀 때 고정한다(이름 열 너비 w-16 = 4rem).
                  i === 0 ? "left-0 text-center!" : "left-16",
                )}
              >
                {h}
              </th>
            ))}
            {columns.headers.map((h) => (
              <th
                key={h}
                className="bg-slate-900 text-white font-bold px-3 py-2.5 text-left whitespace-nowrap sticky top-0"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {students.map((student, i) => (
            <StudentRows
              key={student.studentId}
              first={i === 0}
              birth={births.get(student.studentId) ?? ""}
              onBirthChange={onBirthChange}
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
  first,
  birth,
  onBirthChange,
  student,
  cells,
  rowLabels,
  onPatch,
}: {
  first: boolean;
  birth: string;
  onBirthChange: (studentId: string, raw: string) => void;
  student: { studentId: string; name: string; cards: WonseoCard[] };
  cells: (WonseoCard | undefined)[];
  rowLabels: readonly string[];
  onPatch: PatchCard;
}) {
  return (
    <>
      {rowLabels.map((label, li) => (
        <tr
          key={label}
          // 학생 경계는 줄 테두리가 고정 칸·화면 배율에서 사라져서 칸마다 직접 긋는다.
          className={cn(
            li === 0 &&
              !first &&
              "[&>td]:shadow-[inset_0_2px_0_0_#cbd5e1] [&>td:nth-child(2)]:shadow-[inset_0_2px_0_0_#cbd5e1,1px_0_0_0_#e2e8f0]",
          )}
        >
          {li === 0 && (
            <td
              rowSpan={rowLabels.length}
              className="bg-white text-slate-900 font-bold text-center align-middle px-1 py-2 whitespace-nowrap sticky left-0 z-10"
            >
              {student.name}
              {/* -mr-4로 숨은 연필(12px+간격 4px)의 자리를 없앤다. 안 그러면 숫자가 이름보다 왼쪽에 선다. */}
              <span className="block text-[10px] font-normal text-slate-400">
                <CopyCell value={birth} label="생년월일" className="text-center [&>button:last-child]:-mr-4" onCommit={(v) => onBirthChange(student.studentId, v)} />
              </span>
            </td>
          )}
          <td className="text-slate-400 font-semibold px-3 py-2 whitespace-nowrap sticky left-16 z-10 bg-white shadow-[1px_0_0_0_#e2e8f0]">
            {label}
          </td>
          {cells.map((card, i) => (
            <td key={i} className="px-3 py-2 break-words text-slate-700">
              {card && <CardFieldCell card={card} label={label} onPatch={onPatch} />}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
