// 실행: npx tsx src/lib/wonseo-result.check.ts
import assert from "node:assert/strict";
import {
  addWaitlistSteps,
  applyResultChange,
  finalResult,
  parseWaitlistInput,
  resultBadge,
  resultText,
  waitlistInputText,
  waitlistSteps,
  waitlistTrail,
} from "./wonseo-result";

const empty = { stage1_result: null, first_result: null, waitlist_number: null, waitlist_progress: null, waitlist_final: null, min_standard_failed: false, enrolled: false };
const staged = { ...empty, selection_mode: "multi" as const };
const single = { ...empty, selection_mode: "single" as const };

assert.deepEqual(resultBadge(staged), { label: "발표 전", tone: "pending" });
assert.deepEqual(resultBadge({ ...staged, stage1_result: "합격" }), { label: "1단계 합격", tone: "stage" });
assert.deepEqual(resultBadge({ ...staged, stage1_result: "불합격" }), { label: "1단계 불합격", tone: "fail" });

// 예비: 충원 메모의 마지막 숫자 → 최종 결과 선택
const waiting = { ...single, first_result: "예비" as const, waitlist_number: 23, waitlist_progress: "11 → 4" };
assert.equal(resultBadge(waiting).label, "예비 4");
assert.equal(resultBadge({ ...waiting, waitlist_progress: null }).label, "예비 23");
assert.deepEqual(finalResult(waiting), { value: null, auto: false });
assert.equal(resultBadge({ ...waiting, waitlist_final: "합격" }).label, "충원합격");
assert.deepEqual(finalResult({ ...waiting, waitlist_final: "불합격" }), { value: "불합격", auto: false });

// 위에서 결정되면 최종 결과는 자동
assert.deepEqual(finalResult({ ...single, first_result: "합격" }), { value: "합격", auto: true });
assert.deepEqual(finalResult({ ...staged, stage1_result: "불합격" }), { value: "불합격", auto: true });

// 예비 기록이 있는데 최초 발표를 바꾸면 지워지고, 확인이 필요하다
const changed = applyResultChange(waiting, { first_result: "합격" });
assert.equal(changed.wipes, true);
assert.deepEqual(changed.next, { ...empty, first_result: "합격" });
// 지울 게 없으면 확인 없이 바뀐다
assert.equal(applyResultChange({ ...single, first_result: "합격" }, { first_result: "불합격" }).wipes, false);
// 1단계를 불합격으로 고치면 최초 발표 이하가 지워진다
const s1 = applyResultChange({ ...waiting, selection_mode: "multi", stage1_result: "합격" }, { stage1_result: "불합격" });
assert.equal(s1.wipes, true);
assert.deepEqual(s1.next, { ...empty, stage1_result: "불합격" });
// 일괄 전형이면 남아 있던 1단계 값은 저장할 때 비운다(전형 방식을 나중에 바꾼 경우)
assert.equal(applyResultChange({ ...single, stage1_result: "불합격" }, { first_result: "합격" }).next.stage1_result, null);

// 카드 바닥의 예비 기록: 배지와 같은 말만 반복하면 숨긴다
assert.equal(waitlistTrail(waiting), "예비 23 → 11 → 4");
assert.equal(waitlistTrail({ ...waiting, waitlist_progress: null }), null);
assert.equal(waitlistTrail({ ...waiting, waitlist_progress: null, waitlist_final: "합격" }), "예비 23");
assert.equal(waitlistTrail({ ...single, first_result: "합격" }), null);

// 예비 번호 입력칸 하나로 최초 번호와 충원 기록을 같이 적는다
assert.equal(waitlistInputText(waiting), "23 → 11 → 4");
assert.equal(waitlistInputText({ ...waiting, waitlist_number: null }), "11 → 4");
const parsed = (n: number | null, p: string | null) => ({ waitlist_number: n, waitlist_progress: p });
assert.deepEqual(parseWaitlistInput("23 → 11 → 4"), parsed(23, "11 → 4"));
assert.deepEqual(parseWaitlistInput(" 23번 "), parsed(23, null));
assert.deepEqual(parseWaitlistInput("23, 11"), parsed(23, "11"));
assert.deepEqual(parseWaitlistInput("23 11"), parsed(23, "11"));
assert.deepEqual(parseWaitlistInput("11번에서 4번"), parsed(null, "11번에서 4번"));
assert.deepEqual(parseWaitlistInput("0"), parsed(null, "0"));
assert.deepEqual(parseWaitlistInput(""), parsed(null, null));

// 최저 미충족은 최초 발표 불합격에만 남고, 다른 결과로 바꾸면 확인 없이 풀린다
const minFail = { ...single, first_result: "불합격" as const, min_standard_failed: true };
assert.deepEqual(applyResultChange(minFail, { first_result: "합격" }), { next: { ...empty, first_result: "합격" }, wipes: false });
assert.equal(applyResultChange(minFail, {}).next.min_standard_failed, true);

assert.equal(resultText({ ...minFail, is_submitted: true }), "불합격(최저 미충족)");
assert.equal(resultText({ ...minFail, is_submitted: false }), "");

// 예비 번호 칩: 숫자를 하나씩 또는 한꺼번에 덧붙이고, 빼면 남은 순서대로 저장한다
assert.deepEqual(waitlistSteps(waiting), ["23", "11", "4"]);
assert.deepEqual(addWaitlistSteps(["23"], "11, 4"), parsed(23, "11 → 4"));
assert.deepEqual(addWaitlistSteps([], "23"), parsed(23, null));
assert.deepEqual(addWaitlistSteps(["23", "11"].slice(1), ""), parsed(11, null));
assert.deepEqual(addWaitlistSteps([], ""), parsed(null, null));

// 등록은 합격한 원서에만 남는다
const passed = { ...single, first_result: "합격" as const, enrolled: true };
assert.equal(applyResultChange(passed, {}).next.enrolled, true);
assert.equal(applyResultChange(passed, { first_result: "불합격" }).next.enrolled, false);
assert.equal(applyResultChange({ ...waiting, waitlist_final: "합격" }, { enrolled: true }).next.enrolled, true);
assert.equal(applyResultChange(waiting, { enrolled: true }).next.enrolled, false);
assert.equal(resultText({ ...passed, is_submitted: true }), "최초합격(등록)");

console.log("wonseo-result OK");
