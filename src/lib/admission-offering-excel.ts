import { cleanFields, downloadTemplate, parseStandardSheet, RECRUITMENT_GROUPS, toNumber, validImportScope } from "@/lib/data-import-excel";
import { QUICK_CATEGORY_OPTIONS } from "@/lib/wonseo-constants";
import type { AdmissionOffering } from "@/lib/database.types";

export const offeringColumns = {
  year: "학년도", admission_period: "모집시기", university: "대학명", department: "모집단위",
  track: "전형유형", admission_type: "전형명", recruitment_group: "모집군", admission_type_group: "전형구분",
  plan_kind: "정원구분", field: "계열", field_detail: "상세계열", enrollment: "모집인원",
  final_enrollment: "최종 모집인원", selection_model: "선발모형", method_text: "전형방법",
  method_csat: "수능 비율", method_academic_quant: "학생부(정량) 비율", method_academic_qual: "학생부(정성) 비율",
  method_interview: "면접 비율", method_essay: "논술 비율", method_practical: "실기 비율",
  method_document: "서류 비율", method_stage1_score: "1단계성적 비율", method_etc: "기타 비율",
  min_standard_applied: "수능최저 적용", min_standard_text: "수능최저 내용", csat_text: "수능 반영 방법",
  eligibility: "지원자격", source: "출처", source_date: "자료 기준일",
  original_university: "원본 대학명", original_department: "원본 모집단위", original_admission_type: "원본 전형명",
} as const;

export type ParsedOfferingRow = Omit<AdmissionOffering, "id" | "created_at" | "uploaded_at">;

const required = ["university", "department", "track", "admission_type", "selection_model"] as const;
const ratios = [
  "method_csat", "method_academic_quant", "method_academic_qual", "method_interview", "method_essay",
  "method_practical", "method_document", "method_stage1_score", "method_etc",
] as const;

function oneOf(value: string | null, allowed: readonly string[], label: string) {
  if (!allowed.includes(value ?? "")) throw new Error(`${label}은 ${allowed.join(", ")} 중 하나로 입력해 주세요.`);
}

function validDate(text: string) {
  const date = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export function cleanOfferingRow(input: unknown): ParsedOfferingRow {
  const text = cleanFields(input, offeringColumns);
  const year = Number(text.year);
  const period = text.admission_period;
  if (!validImportScope(year, period)) throw new Error("학년도 또는 모집시기를 확인해 주세요.");
  for (const key of required) {
    if (!text[key]) throw new Error(`${offeringColumns[key]}은 필수입니다.`);
  }
  // 원서 카드가 1단계·2단계 행을 짝지어 전형방법을 만들므로 값이 정확해야 한다.
  oneOf(text.selection_model, ["일괄합산", "1단계", "2단계"], offeringColumns.selection_model);
  if (text.plan_kind) oneOf(text.plan_kind, ["정원내", "정원외"], offeringColumns.plan_kind);
  if (period === "정시") {
    oneOf(text.recruitment_group, RECRUITMENT_GROUPS, "정시 모집군");
  } else {
    if (text.recruitment_group) throw new Error("수시 모집군은 빈칸으로 남겨 주세요.");
    if (text.final_enrollment) throw new Error("최종 모집인원은 수시 이월을 반영한 정시 인원입니다. 수시는 빈칸으로 남겨 주세요.");
    oneOf(text.track, QUICK_CATEGORY_OPTIONS, "수시 전형유형");
    // 빈칸을 "최저 없음"으로 오해하지 않도록 수시는 적용 여부를 반드시 적는다.
    oneOf(text.min_standard_applied, ["Y", "N"], offeringColumns.min_standard_applied);
  }
  if (text.min_standard_applied) oneOf(text.min_standard_applied, ["Y", "N"], offeringColumns.min_standard_applied);
  if (text.min_standard_applied === "Y" && !text.min_standard_text) throw new Error("수능최저를 적용하면 수능최저 내용도 적어 주세요.");
  if (text.min_standard_applied !== "Y" && text.min_standard_text) throw new Error("수능최저 내용이 있으면 수능최저 적용을 Y로 적어 주세요.");
  if (text.source_date && !validDate(text.source_date)) throw new Error("자료 기준일은 2026-12-31처럼 입력해 주세요.");

  const row = {
    ...text,
    year,
    admission_period: period,
    enrollment: toNumber(text.enrollment, offeringColumns.enrollment, true),
    final_enrollment: toNumber(text.final_enrollment, offeringColumns.final_enrollment, true),
    ...Object.fromEntries(ratios.map((key) => [key, toNumber(text[key], offeringColumns[key])])),
    raw: {},
  } as Omit<ParsedOfferingRow, "offering_code">;
  return { ...row, offering_code: offeringCode(row) };
}

/** 한 학년도·모집시기 안에서 모집요강 한 행을 가리키는 값. 이 조합이 같으면 중복이다. */
function offeringCode(row: Omit<ParsedOfferingRow, "offering_code">) {
  return [
    row.university, row.department, row.track, row.admission_type, row.recruitment_group, row.plan_kind, row.selection_model,
  ].map((part) => part ?? "").join("|");
}

export const offeringRowKey = (row: ParsedOfferingRow) => row.offering_code;

export function parseAdmissionOfferingExcel(file: File) {
  return parseStandardSheet({
    file, sheetName: "모집요강 데이터", columns: offeringColumns, clean: cleanOfferingRow, key: offeringRowKey,
    scope: (row) => ({ year: row.year, period: row.admission_period }),
    duplicateMessage: "같은 대학·모집단위·전형유형·전형명·모집군·정원구분·선발모형이 중복됩니다.",
  });
}

export function downloadOfferingTemplate() {
  const base = { year: 2027, university: "예시대학교", department: "수학과", plan_kind: "정원내", source: "작성 예시용 가상 수치" };
  const staged = { ...base, admission_period: "수시", track: "학생부종합", admission_type: "예시인재전형", enrollment: 10, min_standard_applied: "N" };
  return downloadTemplate({
    filename: "모집요강_표준양식.xlsx", sheetName: "모집요강 데이터", columns: offeringColumns,
    examples: [
      { ...base, admission_period: "수시", track: "학생부교과", admission_type: "교과우수전형", enrollment: 12,
        selection_model: "일괄합산", method_text: "학생부100", method_academic_quant: 100,
        min_standard_applied: "Y", min_standard_text: "국, 수, 영, 탐 중 2개 합 6" },
      { ...staged, selection_model: "1단계", method_text: "서류100", method_document: 100 },
      { ...staged, selection_model: "2단계", method_text: "1단계70+면접30", method_stage1_score: 70, method_interview: 30 },
      { ...base, admission_period: "정시", track: "수능", admission_type: "일반전형", recruitment_group: "가군",
        enrollment: 20, final_enrollment: 23, selection_model: "일괄합산", method_text: "수능100", method_csat: 100,
        csat_text: "표준점수, 국30+수40+영10+탐20", source_date: "2026-12-31" },
    ],
    instructions: [
      "원본 모집요강을 이 양식의 ‘모집요강 데이터’ 시트에 값으로 옮겨 주세요. 1행의 제목과 열 순서를 유지하세요.",
      "한 파일에는 하나의 학년도와 모집시기만 넣으세요. 예시 시트의 가상 자료는 입력 시트에 포함하지 마세요. 예시처럼 수시와 정시를 한 파일에 섞으면 안 됩니다.",
      "학년도·모집시기·대학명·모집단위·전형유형·전형명·선발모형은 필수입니다. 수시는 수능최저 적용, 정시는 모집군도 필수입니다.",
      "수시 전형유형은 학생부교과·학생부종합·논술·실기 중 하나로 적으세요. 정시 모집군은 가군·나군·다군·군 구분 없음 중 확인된 값을 적고, 수시 모집군은 비워 두세요.",
      "선발모형: 한 번에 뽑으면 ‘일괄합산’ 1행입니다. 단계별 전형이면 같은 이름으로 ‘1단계’와 ‘2단계’ 2행을 만드세요.",
      "모집인원은 모집요강에 공고된 인원입니다. 최종 모집인원은 수시 이월을 반영해 다시 공고된 정시 인원만 적고, 공고 전이면 비워 두세요. 두 값을 섞지 마세요.",
      "비율은 80처럼 숫자만 적으세요. 원본의 0은 0으로, 누락되거나 미공개인 값은 빈칸으로 남기세요. 원본에 없는 값을 계산·추정하지 마세요.",
      "수능최저가 있으면 적용에 Y와 내용을, 없음이 확인되면 N을 적으세요. 확인되지 않은 항목은 N으로 두지 말고 사용자에게 알려 주세요.",
      "정시 수능 반영 방법에는 반영 지표, 영역별 비율, 영어·한국사, 탐구 과목 수, 가산점을 원문대로 요약하세요.",
      "출처와 자료 기준일(공고일 또는 정정일, 2026-12-31 형식)을 적으세요. 이름을 바꿨다면 원본 대학명·모집단위·전형명을 남기세요.",
      "현재 자료의 이름 목록을 함께 받았다면 같은 대상임이 확인되는 경우만 그 표기를 이어 쓰세요. 캠퍼스·학년도·모집군·전형 내용이 다르면 이름만 보고 합치지 마세요.",
      "동일 여부가 불확실한 항목은 원래 명칭을 유지하고 따로 보고하세요. 원본 행 수와 변환 행 수, 제외한 행과 이유를 대조해 사용자에게 알려 주세요.",
      "앱에서 ‘전체 교체’는 해당 학년도·모집시기의 모집요강을 모두 바꿉니다. 일부 대학만 담았다면 ‘일부만 추가·수정’으로 올리도록 사용자에게 알려 주세요. 이때도 바꿀 전형은 바뀌지 않는 칸까지 모두 채우고, 단계별 전형은 1단계와 2단계를 함께 넣으세요. 빠진 칸과 단계는 기존 값이 지워집니다.",
    ],
    aliases: [
      ["항목", "대학", "모집시기", "입결 쪽 표기 예시", "현재 모집요강의 표기 예시"],
      ["대학명", "부경대", "수시", "국립부경대", "부경대"],
    ],
  });
}
