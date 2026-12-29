import { todayDateString } from "@/lib/time";
import type { Workbook } from "exceljs";
import { resultText } from "@/lib/wonseo-result";
import type { AdmissionMode, Roster, SupportLevel, WonseoCard, WonseoCardGroup } from "@/lib/database.types";
import {
  WONSEO_SUBMITTED_TABLE_ROW_LABELS,
  WONSEO_TABLE_ROW_LABELS,
  buildChoiceColumns,
  buildSubmittedWonseoTableData,
  buildWonseoListColumns,
  buildWonseoTableData,
  scheduleText,
  wonseoSubmittedTableCellValue,
  wonseoTableCellValue,
  type WonseoListRow,
} from "@/lib/wonseo-table-data";

const LEVEL_COLORS: Record<SupportLevel, { font: string; bg: string }> = {
  상향: { font: "FFB91C1C", bg: "FFFEE2E2" },
  소신: { font: "FFB45309", bg: "FFFEF3C7" },
  적정: { font: "FF047857", bg: "FFD1FAE5" },
  하향: { font: "FF1D4ED8", bg: "FFDBEAFE" },
};

const HEADER_BG = "FF1E293B";
const ID_NAME_BG = "FFEEF2FF";
const BORDER = { style: "thin" as const, color: { argb: "FFCBD5E1" } };

/**
 * variant가 "submitted"면 "접수한 원서 보기" 화면과 같은 데이터(접수 표시된 카드만,
 * submitted_sort_order 순)와 행 구성(수험번호·일정 포함)으로 내보낸다 — 화면의
 * WonseoTableView와 동일한 구분이다.
 */
export async function exportWonseoExcel(
  roster: Roster[],
  cards: WonseoCard[],
  variant: "all" | "submitted" = "all",
  mode: AdmissionMode = "수시",
  groups: WonseoCardGroup[] = [],
) {
  const ExcelJS = (await import("exceljs")).default;
  const rowLabels: readonly string[] = variant === "submitted" ? WONSEO_SUBMITTED_TABLE_ROW_LABELS : WONSEO_TABLE_ROW_LABELS;
  const cellValue: (card: WonseoCard | undefined, label: string) => string =
    variant === "submitted"
      ? (card, label) => wonseoSubmittedTableCellValue(card, label as (typeof WONSEO_SUBMITTED_TABLE_ROW_LABELS)[number])
      : (card, label) => wonseoTableCellValue(card, label as (typeof WONSEO_TABLE_ROW_LABELS)[number]);
  const { students } =
    variant === "submitted" ? buildSubmittedWonseoTableData(roster, cards) : buildWonseoTableData(roster, cards, groups);
  const columns = buildChoiceColumns(students, mode);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(`${mode} 원서 현황`);

  sheet.columns = [
    { header: "학번", width: 10 },
    { header: "이름", width: 12 },
    { header: "구분", width: 14 },
    ...columns.headers.map((header) => ({ header, width: 20 })),
  ];

  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_BG } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });
  headerRow.height = 22;

  for (const student of students) {
    const startRow = sheet.rowCount + 1;
    const cells = columns.cells(student.cards);

    for (const label of rowLabels) {
      const rowValues = [
        "",
        "",
        label,
        ...cells.map((card) => cellValue(card, label)),
      ];
      const row = sheet.addRow(rowValues);
      row.getCell(3).font = { bold: true };

      if (label === "지원정도") {
        cells.forEach((card, i) => {
          if (!card) return;
          const colors = LEVEL_COLORS[card.level];
          const cell = row.getCell(4 + i);
          cell.font = { bold: true, color: { argb: colors.font } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: colors.bg } };
          cell.alignment = { horizontal: "center" };
        });
      }
    }

    const endRow = sheet.rowCount;
    sheet.getCell(startRow, 1).value = student.studentId;
    sheet.getCell(startRow, 2).value = student.name;
    if (endRow > startRow) {
      sheet.mergeCells(startRow, 1, endRow, 1);
      sheet.mergeCells(startRow, 2, endRow, 2);
    }
    for (let r = startRow; r <= endRow; r++) {
      for (const col of [1, 2]) {
        const cell = sheet.getCell(r, col);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ID_NAME_BG } };
        cell.font = { bold: true };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      }
    }
  }

  const totalCols = 3 + columns.headers.length;
  for (let r = 1; r <= sheet.rowCount; r++) {
    for (let c = 1; c <= totalCols; c++) {
      sheet.getCell(r, c).border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
    }
  }

  await downloadWorkbook(workbook, variant === "submitted" ? `${mode === "정시" ? "정시" : ""}접수한원서현황` : `${mode}원서현황`);
}

/**
 * "원서 목록" 화면에 보이는 줄(필터·정렬 적용된 rows)을 같은 열 구성으로, 원서 1장 = 1줄로 내보낸다.
 * groupByStudent면 화면처럼 학생이 바뀌는 줄 위에 굵은 선을 긋는다.
 */
export async function exportWonseoListExcel(
  roster: Roster[],
  cards: WonseoCard[],
  rows: WonseoListRow[],
  variant: "all" | "submitted",
  groupByStudent: boolean,
  mode: AdmissionMode = "수시",
  groups: WonseoCardGroup[] = [],
) {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("원서 목록", { views: [{ state: "frozen", xSplit: 1, ySplit: 1 }] });
  // 엑셀 열 너비는 숫자 한 글자 폭 기준이라 em(한글 한 글자)의 약 2배다.
  sheet.columns = buildWonseoListColumns(roster, cards, variant, mode, groups).map((c) => ({
    header: c.label,
    width: Math.round(c.widthEm * 1.8),
  }));

  for (const { card, studentId, name, rankLabel } of rows) {
    sheet.addRow([
      `${studentId} ${name}`,
      rankLabel,
      card.level,
      card.university ?? "",
      card.department ?? "",
      card.category ?? "",
      card.sub_category ?? "",
      // 원서 목록 화면은 접수 여부와 상관없이 결과를 보여주므로 엑셀도 똑같이 적는다.
      resultText({ ...card, is_submitted: true }),
      ...(variant === "submitted" ? [card.application_number ?? "", scheduleText(card)] : []),
    ]);
  }

  sheet.eachRow((row, r) => {
    const newStudent = groupByStudent && r > 2 && rows[r - 2].studentId !== rows[r - 3].studentId;
    row.eachCell({ includeEmpty: true }, (cell, c) => {
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.border = {
        top: newStudent ? { style: "medium", color: { argb: "FF596579" } } : BORDER,
        bottom: BORDER,
        left: BORDER,
        right: BORDER,
      };
      if (r === 1) {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_BG } };
      } else if (c === 1) {
        cell.font = { bold: true };
      } else if (c === 3) {
        const colors = LEVEL_COLORS[rows[r - 2].card.level];
        cell.font = { bold: true, color: { argb: colors.font } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: colors.bg } };
      }
    });
  });

  await downloadWorkbook(workbook, variant === "submitted" ? `${mode === "정시" ? "정시" : ""}접수한원서목록` : `${mode}원서목록`);
}

async function downloadWorkbook(workbook: Workbook, fileNamePrefix: string) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileNamePrefix}_${todayDateString()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
