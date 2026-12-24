// 실행: npx tsx src/lib/data-import.check.ts
import assert from "node:assert/strict";
import { cleanCutoffRow, cutoffRowKey } from "./admission-cutoff-excel";
import { cleanOfferingRow, offeringRowKey } from "./admission-offering-excel";
import { cleanSchoolResultRow } from "./school-results-excel";

const cutoff = { year: 2026, admission_period: "정시", university: "예시대", department: "수학과", track: "수능", admission_type: "일반전형", recruitment_group: "가군" };
assert.notEqual(cutoffRowKey(cleanCutoffRow(cutoff)), cutoffRowKey(cleanCutoffRow({ ...cutoff, recruitment_group: "나군" })));
assert.equal(cleanCutoffRow({ ...cutoff, total_applicants: "52.11" }).total_applicants, "52.11"); // 어디가 원본의 소수
assert.throws(() => cleanCutoffRow({ ...cutoff, recruitment_group: null }), /모집군/);
assert.throws(() => cleanCutoffRow({ ...cutoff, enrollment: "14.59" }), /모집인원/);
assert.throws(() => cleanCutoffRow({ ...cutoff, additional_pass: "42위" }), /충원인원/);
assert.throws(() => cleanCutoffRow({ ...cutoff, grade_50: 0 }), /1~9/);

const offering = { year: 2027, admission_period: "수시", university: "예시대", department: "수학과", track: "학생부교과", admission_type: "일반전형", selection_model: "1단계", min_standard_applied: "N" };
assert.notEqual(offeringRowKey(cleanOfferingRow(offering)), offeringRowKey(cleanOfferingRow({ ...offering, selection_model: "2단계" })));
assert.throws(() => cleanOfferingRow({ ...offering, min_standard_applied: null }), /수능최저/);
assert.throws(() => cleanOfferingRow({ ...offering, final_enrollment: 3 }), /최종 모집인원/);
const regular = cleanOfferingRow({ ...offering, admission_period: "정시", track: "수능", recruitment_group: "다군", selection_model: "일괄합산", min_standard_applied: null, enrollment: 20, final_enrollment: 23 });
assert.deepEqual([regular.enrollment, regular.final_enrollment, regular.min_standard_applied], [20, 23, null]);

// 이름이 섞여 들어와도 저장할 행에는 남지 않는다.
const result = { result_year: 2025, university: "예시대", department: "수학과", admission_type: "교과", result: "합격", name: "가상학생", 이름: "가상학생" };
assert.ok(!JSON.stringify(cleanSchoolResultRow(result)).includes("가상학생"));
console.log("data import ok");
