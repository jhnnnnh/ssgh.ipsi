import { cleanFields, downloadTemplate, parseStandardSheet, toNumber, validImportScope } from "@/lib/data-import-excel";
import { RECRUITMENT_GROUPS } from "@/lib/wonseo-constants";
import type { AdmissionCutoff } from "@/lib/database.types";

export const cutoffColumns = {
  year: "학년도", admission_period: "모집시기", university: "대학명", department: "모집단위",
  track: "전형유형", admission_type: "전형명", recruitment_group: "모집군", region: "지역",
  humanities_science: "계열", enrollment: "모집인원", competition_rate: "경쟁률",
  additional_pass: "충원인원", converted_50: "환산점수 50%컷", converted_70: "환산점수 70%컷",
  max_score: "환산 만점", grade_50: "내신 50%컷", grade_70: "내신 70%컷",
  korean: "국어", math: "수학", inquiry: "탐구", average: "평균", english: "영어",
  total_applicants: "지원인원", passers: "합격인원", actual_competition_rate: "실질경쟁률",
  admission_department: "대계열", sub_category: "소계열", source: "출처",
  original_university: "원본 대학명", original_department: "원본 모집단위", original_admission_type: "원본 전형명",
} as const;

const required = ["year", "admission_period", "university", "department", "track", "admission_type"] as const;
// 어디가 원본의 지원·충원·합격인원에는 경쟁률로 역산한 소수(52.11 등)가 많아 원본 값을 그대로 받는다.
const decimals = ["additional_pass", "total_applicants", "passers", "competition_rate", "actual_competition_rate", "converted_50", "converted_70", "max_score", "grade_50", "grade_70"] as const;
export type ParsedAdmissionCutoffRow = Pick<AdmissionCutoff, keyof typeof cutoffColumns>;

export function cleanCutoffRow(input: unknown): ParsedAdmissionCutoffRow {
  const row = cleanFields(input, cutoffColumns) as unknown as ParsedAdmissionCutoffRow;
  row.year = Number(row.year);
  if (!validImportScope(row.year, row.admission_period)) throw new Error("학년도 또는 모집시기를 확인해 주세요.");
  for (const key of required) {
    if (!row[key]) throw new Error(`${cutoffColumns[key]}은 필수입니다.`);
  }
  if (row.admission_period === "정시" && !(RECRUITMENT_GROUPS as readonly string[]).includes(row.recruitment_group ?? "")) {
    throw new Error("정시 모집군은 가군, 나군, 다군, 군 구분 없음 중 하나로 입력해 주세요.");
  }
  if (row.admission_period === "수시" && row.recruitment_group) throw new Error("수시 모집군은 빈칸으로 남겨 주세요.");
  toNumber(row.enrollment, cutoffColumns.enrollment, true);
  for (const key of decimals) toNumber(row[key], cutoffColumns[key]);
  for (const key of ["grade_50", "grade_70"] as const) {
    if (row[key] !== null && (Number(row[key]) < 1 || Number(row[key]) > 9)) {
      throw new Error(`${cutoffColumns[key]}은 1~9 범위여야 합니다. 공개되지 않은 값이면 0 대신 빈칸으로 두세요.`);
    }
  }
  return row;
}

export function cutoffRowKey(row: ParsedAdmissionCutoffRow) {
  return JSON.stringify([row.year, row.admission_period, row.university, row.department, row.track, row.admission_type, row.recruitment_group]);
}

export function parseAdmissionCutoffExcel(file: File) {
  return parseStandardSheet({
    file, sheetName: "입결 데이터", columns: cutoffColumns, clean: cleanCutoffRow, key: cutoffRowKey,
    scope: (row) => ({ year: row.year, period: row.admission_period! }),
    duplicateMessage: "같은 대학·모집단위·전형유형·전형명·모집군이 중복됩니다.",
  });
}

export function downloadCutoffTemplate() {
  return downloadTemplate({
    filename: "입결_표준양식.xlsx", sheetName: "입결 데이터", columns: cutoffColumns,
    examples: [{ year: 2026, admission_period: "정시", university: "예시대학교", department: "수학과",
      track: "수능", admission_type: "일반전형", recruitment_group: "가군", enrollment: 20, competition_rate: 5.2,
      converted_70: 843.6, max_score: 1000, source: "작성 예시용 가상 수치" }],
    instructions: [
      "원본 엑셀을 이 양식의 ‘입결 데이터’ 시트에 값으로 옮겨 주세요. 1행의 제목과 열 순서를 유지하세요.",
      "한 파일에는 하나의 학년도와 모집시기만 넣으세요. 예시 시트의 가상 자료는 입력 시트에 포함하지 마세요.",
      "학년도·모집시기·대학명·모집단위·전형유형·전형명은 필수입니다. 정시는 모집군도 필수입니다. 수시에서는 모집군을 비워 두세요.",
      "수시 학생부교과는 전형유형을 ‘교과’로 입력하세요. 정시 모집군은 가군·나군·다군·군 구분 없음 중 확인된 값을 입력하세요.",
      "모집인원은 정수, 나머지 수치는 5.2처럼 숫자만 입력하세요. 원본의 지원·충원·합격인원이 소수여도 반올림하지 마세요. 원본의 0은 0으로, 누락되거나 미공개인 값은 빈칸으로 남기세요.",
      "대학별 환산점수와 등급·백분위를 구분하세요. 50%컷과 70%컷을 바꾸거나, 원본에 없는 수치를 계산·추정하지 마세요.",
      "‘확인된 이름 예시’ 시트는 같은 대학과 모집시기에 적용하세요. 전형 개편이 있었는지 확인하고, 원본 명칭과 출처를 남기세요.",
      "현재 자료에서 대학·학과·전형 이름 목록을 함께 받았다면 같은 대상임이 확인되는 경우 해당 표기를 이어 쓰세요. 캠퍼스·연도·모집군이 다른 항목을 이름만 보고 합치지 마세요.",
      "동일 여부가 불확실한 항목은 원래 명칭을 유지하고 별도로 보고하세요. 원본 행 수와 변환 행 수, 제외한 행과 이유를 대조해 사용자에게 알려 주세요.",
      "앱에서 ‘전체 교체’는 해당 학년도·모집시기의 입결을 모두 바꿉니다. 일부 대학만 담았다면 ‘일부만 추가·수정’으로 올리도록 사용자에게 알려 주세요. 이때도 바꿀 전형은 바뀌지 않는 칸까지 한 행을 모두 채우세요. 빈칸으로 두면 기존 값이 지워집니다.",
      "학생 이름·학번·수험번호 등 개인을 식별하는 정보는 포함하지 마세요.",
    ],
    aliases: [
      ["항목", "대학", "모집시기", "원본 표기 예시", "현재 입결의 표기 예시"],
      ["대학명", "국립부경대", "수시", "국립부경대학교", "국립부경대"],
      ["전형명", "국민대", "수시", "교과우수자(학교장추천)전형", "교과(교과성적)"],
      ["전형명", "고려대", "수시", "학교추천전형", "교과(학교장추천)"],
      ["전형명", "서울시립대", "수시", "고교추천전형", "교과(지역균형)"],
      ["전형명", "화성의과학대", "수시", "학생부교과우수자전형", "교과(일반학생)"],
    ],
  });
}
