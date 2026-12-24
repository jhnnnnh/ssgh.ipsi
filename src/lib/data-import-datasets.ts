import { cleanCutoffRow, cutoffRowKey, type ParsedAdmissionCutoffRow } from "@/lib/admission-cutoff-excel";
import { cleanOfferingRow, offeringRowKey, type ParsedOfferingRow } from "@/lib/admission-offering-excel";
import { cleanSchoolResultRow, type ParsedSchoolResultRow } from "@/lib/school-results-excel";
import type { ImportScope } from "@/lib/data-import-excel";

export type ImportRows = {
  cutoffs: ParsedAdmissionCutoffRow;
  offerings: ParsedOfferingRow;
  schoolResults: ParsedSchoolResultRow;
};
export type ImportDataset = keyof ImportRows;

type Rules<Row> = {
  clean: (input: unknown) => Row;
  scope: (row: Row) => ImportScope;
  /** 중복 판별 값. 없으면 똑같은 행이 여러 개여도 정상인 자료다(합불: 여러 학생이 같은 곳에 지원). */
  key?: (row: Row) => string;
};

/** 화면(미리보기)과 서버(반영)가 같은 규칙을 쓴다. DB의 data_import_target과 종류가 같아야 한다. */
export const importRules: { [D in ImportDataset]: Rules<ImportRows[D]> } = {
  cutoffs: { clean: cleanCutoffRow, key: cutoffRowKey, scope: (row) => ({ year: row.year, period: row.admission_period! }) },
  offerings: { clean: cleanOfferingRow, key: offeringRowKey, scope: (row) => ({ year: row.year, period: row.admission_period }) },
  schoolResults: { clean: cleanSchoolResultRow, scope: (row) => ({ year: row.result_year, period: "수시" }) },
};

export function isImportDataset(value: unknown): value is ImportDataset {
  return typeof value === "string" && Object.hasOwn(importRules, value);
}
