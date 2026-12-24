import type ExcelJS from "exceljs";
import { cleanFields, downloadTemplate, errorCollector, toNumber, validImportScope, type ParsedImport } from "@/lib/data-import-excel";
import type { SchoolAdmissionResult } from "@/lib/database.types";

/** 저장하는 열만 있다. 반·번호·이름·수험번호 같은 식별정보는 여기에 추가하지 않는다. */
export const schoolResultColumns = {
  result_year: "지원 연도", region: "지역", university: "대학명", admission_type: "세부유형", track: "계열",
  department: "모집단위", enrollment: "모집인원", final_stage: "최종단계", fail_reason: "불합격사유",
  waitlist_rank: "최초후보순위", gpa: "전교과",
} as const;

export type ParsedSchoolResultRow = Omit<SchoolAdmissionResult, "id" | "created_at" | "uploaded_at">;

const REQUIRED_HEADERS = ["대학명", "모집단위", "최종단계"] as const;
const FINAL_STAGES = ["합격", "충원합격", "불합격"];

/** 서버와 브라우저가 같이 쓰는 검증. 아는 열만 남기므로 식별정보가 섞여 와도 저장되지 않는다. */
export function cleanSchoolResultRow(input: unknown): ParsedSchoolResultRow {
  const text = cleanFields(input, schoolResultColumns);
  const result_year = Number(text.result_year);
  if (!validImportScope(result_year, "수시")) throw new Error("지원 연도를 확인해 주세요.");
  if (!text.university || !text.department) throw new Error("대학명과 모집단위는 필수입니다.");
  if (text.final_stage && !FINAL_STAGES.includes(text.final_stage)) {
    throw new Error(`최종단계는 ${FINAL_STAGES.join(", ")} 중 하나여야 합니다.`);
  }
  return {
    ...text,
    result_year,
    university: text.university,
    department: text.department,
    enrollment: toNumber(text.enrollment, "모집인원", true),
    waitlist_rank: toNumber(text.waitlist_rank, "최초후보순위", true),
    gpa: toNumber(text.gpa, "전교과"),
  };
}

function cellToString(v: ExcelJS.CellValue): string | null {
  if (v == null) return null;
  if (typeof v === "object") {
    if ("result" in v) return v.result == null ? null : String(v.result).trim() || null;
    if ("richText" in v)
      return (
        (v as { richText: { text: string }[] }).richText
          .map((p) => p.text)
          .join("")
          .trim() || null
      );
    if ("text" in v) return String((v as { text: unknown }).text).trim() || null;
    return null;
  }
  const s = String(v).trim();
  return s === "" ? null : s;
}

/**
 * 학교 수시 결과 엑셀(첫 시트, 1행 헤더)을 읽는다. 열 순서가 파일마다 조금 달라도 되도록 헤더 이름으로
 * 열을 찾는다. 원본 파일을 그대로 골라도 되지만, 반·번호·이름 열은 읽지 않고 오류에도 셀 값을 적지 않는다.
 * "최초후보순위"는 병합 헤더 두 칸(유형·순위) 중 뒤 칸이 실제 순위 숫자다.
 */
export async function parseSchoolResultsExcel(file: File, year: number): Promise<ParsedImport<ParsedSchoolResultRow>> {
  if (!validImportScope(year, "수시")) throw new Error("지원 연도를 4자리 숫자로 입력해 주세요.");
  const ExcelJSLib = (await import("exceljs")).default;
  const workbook = new ExcelJSLib.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("시트를 찾을 수 없습니다.");

  const headers: (string | null)[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col] = cellToString(cell.value);
  });
  for (const name of REQUIRED_HEADERS) {
    if (!headers.includes(name)) throw new Error(`1행에서 ‘${name}’ 열을 찾을 수 없습니다. 파일 형식을 확인해 주세요.`);
  }
  const get = (row: ExcelJS.Row, name: string) => {
    const col = name === "최초후보순위" ? headers.lastIndexOf(name) : headers.indexOf(name);
    return col < 0 ? null : cellToString(row.getCell(col).value);
  };

  const rows: ParsedSchoolResultRow[] = [];
  const collector = errorCollector();
  let skipped = 0;
  let badEnrollment = 0;
  let nonNumeric = 0;
  /** 숫자가 아닌 순위·내신("-" 등)은 예전처럼 빈칸으로 두되, 몇 건인지 알려준다. */
  const numberOrBlank = (text: string | null) => {
    const value = toNumericText(text);
    if (text !== null && value === null) nonNumeric++;
    return value;
  };
  sheet.eachRow((line, index) => {
    if (index === 1) return;
    const data = Object.fromEntries(Object.entries(schoolResultColumns).map(([key, name]) => [key, get(line, name)]));
    if (Object.values(data).every((value) => value === null)) return;
    try {
      if (!data.university || !data.department) {
        skipped++;
        return;
      }
      if (data.result_year !== null && Number(data.result_year) !== year) {
        throw new Error("지원 연도가 위에 입력한 연도와 다릅니다.");
      }
      // 원본에 음수(예: -20) 같은 잘못된 모집인원이 섞여 있어 빈칸으로 둔다.
      const enrollment = Number(data.enrollment);
      if (data.enrollment !== null && !(enrollment > 0)) badEnrollment++;
      rows.push(cleanSchoolResultRow({
        ...data,
        result_year: year,
        enrollment: enrollment > 0 ? Math.round(enrollment) : null,
        waitlist_rank: numberOrBlank(data.waitlist_rank),
        gpa: numberOrBlank(data.gpa),
      }));
    } catch (error) {
      collector.add(index, error);
    }
  });
  const result = collector.result();
  if (!rows.length && !result.errorCount) throw new Error("읽을 수 있는 결과 행이 없습니다.");
  const notes: string[] = [];
  if (skipped) notes.push(`대학명이나 모집단위가 없는 ${skipped.toLocaleString()}행은 제외했습니다.`);
  if (badEnrollment) notes.push(`0 이하이거나 숫자가 아닌 모집인원 ${badEnrollment.toLocaleString()}건은 빈칸으로 두었습니다.`);
  if (nonNumeric) notes.push(`숫자가 아닌 후보순위·내신 ${nonNumeric.toLocaleString()}건은 빈칸으로 두었습니다.`);
  return { rows, ...result, notes };
}

function toNumericText(text: string | null) {
  return text !== null && /^\d+(\.\d+)?$/.test(text) ? text : null;
}

export function downloadSchoolResultTemplate() {
  const base = { result_year: 2025, region: "부산", university: "예시대학교", admission_type: "학생부교과", track: "자연", department: "수학과" };
  return downloadTemplate({
    filename: "우리학교합불_표준양식.xlsx", sheetName: "합불 데이터", columns: schoolResultColumns,
    examples: [
      { ...base, enrollment: 12, final_stage: "충원합격", waitlist_rank: 5, gpa: 2.31 },
      { ...base, enrollment: 12, final_stage: "불합격", fail_reason: "최저 미충족", gpa: 2.87 },
    ],
    instructions: [
      "학생별 합불 원본은 AI에 올리지 말고 이 앱에서 바로 선택하세요. 앱이 필요한 열만 골라 읽습니다.",
      "직접 옮겨 적을 때만 ‘합불 데이터’ 시트를 쓰세요. 이름·반·번호·학번·수험번호 열을 추가하지 마세요.",
      "지원 연도는 원서를 접수한 해입니다. 2025년 3학년의 결과는 2025입니다(2026학년도 입시).",
      "대학명과 모집단위는 필수입니다. 최종단계는 합격·충원합격·불합격 중 하나로 적고, 모르면 비워 두세요.",
      "등록은 해당 지원 연도의 결과 전체를 교체합니다.",
    ],
  });
}

/**
 * 조회 결과를 전부 읽는다. Supabase는 한 번에 최대 1,000행만 돌려줘서 1년치 결과(1~2천 행)나
 * 학년 전체 원서 카드도 잘리므로 1,000행씩 나눠 읽는다.
 */
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const PAGE = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await fetchPage(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...(data ?? []));
    if (!data || data.length < PAGE) return all;
  }
}
