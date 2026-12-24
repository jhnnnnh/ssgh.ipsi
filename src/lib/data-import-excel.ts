import type ExcelJS from "exceljs";

/** 데이터 관리(입결·모집요강·합불)의 표준 엑셀을 만들고 읽는 공통 부분. 자료별 규칙은 각 파일의 clean 함수에 있다. */

export type ImportPeriod = "수시" | "정시";
export type ImportScope = { year: number; period: string };
export type ParsedImport<Row> = {
  rows: Row[];
  /** 처음 20건만 담는다. 전체 수는 errorCount. */
  errors: string[];
  errorCount: number;
  /** 등록을 막지는 않지만 관리자가 알아야 할 내용(제외한 행 수 등). */
  notes?: string[];
};

export const RECRUITMENT_GROUPS: readonly string[] = ["가군", "나군", "다군", "군 구분 없음"];
const MAX_ERRORS = 20;

export function validImportScope(year: unknown, period: unknown): period is ImportPeriod {
  return typeof year === "number" && Number.isInteger(year) && year >= 2000 && year <= 2100 &&
    (period === "수시" || period === "정시");
}

/** 아는 열만 골라 앞뒤 공백을 없앤 글자로 바꾼다. 빈칸은 null, 모르는 열은 버린다. */
export function cleanFields<K extends string>(input: unknown, columns: Record<K, string>): Record<K, string | null> {
  if (!input || typeof input !== "object") throw new Error("행 형식을 확인해 주세요.");
  const data = input as Record<string, unknown>;
  const entries = (Object.keys(columns) as K[]).map((key) => {
    const value = data[key];
    if (value == null) return [key, null];
    if (typeof value !== "string" && typeof value !== "number") throw new Error(`${columns[key]}은 값으로 입력해 주세요.`);
    const text = String(value).trim();
    if (text.length > 500) throw new Error(`${columns[key]}은 500자 이하여야 합니다.`);
    return [key, text || null];
  });
  return Object.fromEntries(entries);
}

/** 빈칸(미공개)은 null, 0은 0으로 둔다. */
export function toNumber(value: string | null, label: string, integer = false): number | null {
  if (value === null) return null;
  if (!(integer ? /^\d{1,9}$/ : /^\d{1,9}(\.\d+)?$/).test(value)) {
    throw new Error(`${label}은 단위 없이 ${integer ? "정수로" : "숫자로"} 입력해 주세요.`);
  }
  return Number(value);
}

function readValue(value: ExcelJS.CellValue) {
  if (value == null || typeof value === "string" || typeof value === "number") return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object" && "richText" in value) return value.richText.map((item) => item.text).join("");
  throw new Error("셀은 수식이나 링크 대신 값으로 붙여넣어 주세요.");
}

/** 행 번호가 붙은 오류를 모은다. 메시지에 셀 값은 넣지 않는다. */
export function errorCollector() {
  const errors: string[] = [];
  let errorCount = 0;
  return {
    add(rowNumber: number, error: unknown) {
      errorCount++;
      if (errors.length < MAX_ERRORS) errors.push(`${rowNumber}행 · ${(error as Error).message}`);
    },
    result: () => ({ errors, errorCount }),
  };
}

export async function parseStandardSheet<Row, K extends string>(options: {
  file: File;
  sheetName: string;
  columns: Record<K, string>;
  clean: (input: unknown) => Row;
  key: (row: Row) => string;
  scope: (row: Row) => ImportScope;
  duplicateMessage: string;
}): Promise<ParsedImport<Row>> {
  const { file, sheetName, columns, clean, key: rowKey, scope, duplicateMessage } = options;
  const fields = Object.keys(columns) as K[];
  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.getWorksheet(sheetName);
  if (!sheet) throw new Error(`표준 양식의 ‘${sheetName}’ 시트를 찾을 수 없습니다.`);
  fields.forEach((key, index) => {
    if (sheet.getRow(1).getCell(index + 1).text !== columns[key]) {
      throw new Error(`${index + 1}번째 열의 제목은 ‘${columns[key]}’이어야 합니다.`);
    }
  });
  const rows: Row[] = [];
  const collector = errorCollector();
  const seen = new Map<string, number>();
  sheet.eachRow((line, index) => {
    if (index === 1) return;
    try {
      const data = Object.fromEntries(fields.map((key, i) => [key, readValue(line.getCell(i + 1).value)]));
      if (Object.values(data).every((value) => value == null || String(value).trim() === "")) return;
      const row = clean(data);
      if (rows.length) {
        const first = scope(rows[0]);
        const current = scope(row);
        if (current.year !== first.year || current.period !== first.period) {
          throw new Error("한 파일에는 한 학년도의 수시 또는 정시 자료만 넣어 주세요.");
        }
      }
      const key = rowKey(row);
      const earlier = seen.get(key);
      if (earlier) throw new Error(`${duplicateMessage} (${earlier}행과 같음)`);
      seen.set(key, index);
      rows.push(row);
    } catch (error) {
      collector.add(index, error);
    }
  });
  const result = collector.result();
  if (!rows.length && !result.errorCount) throw new Error("등록할 데이터가 없습니다.");
  return { rows, ...result };
}

export async function downloadTemplate(options: {
  filename: string;
  sheetName: string;
  columns: Record<string, string>;
  examples: Record<string, string | number>[];
  instructions: string[];
  /** 첫 줄은 제목. 없으면 시트를 만들지 않는다. */
  aliases?: string[][];
}) {
  const { default: Excel } = await import("exceljs");
  const book = new Excel.Workbook();
  const data = book.addWorksheet(options.sheetName);
  const guide = book.addWorksheet("AI 작업 지침");
  const example = book.addWorksheet("입력 예시");
  for (const sheet of [data, example]) {
    sheet.columns = Object.entries(options.columns).map(([key, header]) => ({
      header, key, width: Math.max(15, header.length * 2 + 5), style: { font: { name: "Arial" } },
    }));
    sheet.getRow(1).font = { name: "Arial", bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF243B5A" } };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  }
  example.addRows(options.examples);
  guide.columns = [{ width: 110, style: { font: { name: "Arial" }, alignment: { wrapText: true, vertical: "middle" } } }];
  options.instructions.forEach((instruction, index) => { guide.addRow([`${index + 1}. ${instruction}`]).height = 30; });
  if (options.aliases) {
    const aliases = book.addWorksheet("확인된 이름 예시");
    aliases.columns = [16, 18, 16, 35, 35].map((width) => ({ width, style: { font: { name: "Arial" } } }));
    aliases.addRows(options.aliases);
    aliases.getRow(1).font = { name: "Arial", bold: true };
  }
  const buffer = await book.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = options.filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
