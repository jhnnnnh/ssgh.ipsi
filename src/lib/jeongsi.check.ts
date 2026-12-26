// 실행: npx tsx src/lib/jeongsi.check.ts
import assert from "node:assert/strict";
import type { Roster, WonseoCard } from "./database.types";
import { csatSummary, csatToForm, parseCsatForm } from "./csat-scores";
import { mergeUniversityNames, pickJeongsiResultYears, replaceAutoFilled, type JeongsiCutoffRow } from "./jeongsi-lookup";
import { buildJeongsiSections, computeJeongsiRankLabels, overbookedGroups, submittedInOrder } from "./wonseo-rank";
import {
  buildChoiceColumns,
  buildSubmittedWonseoTableData,
  buildWonseoListRows,
  buildWonseoTableData,
} from "./wonseo-table-data";

const roster = [{ student_id: "30201", name: "가상" }] as Roster[];
const card = (id: string, group: WonseoCard["recruitment_group"], sort: number, submitted = false, submittedSort = 0) =>
  ({
    id, student_id: "30201", admission_period: "정시", recruitment_group: group, sort_order: sort,
    is_submitted: submitted, submitted_sort_order: submittedSort, created_at: `2026-12-0${9 - sort}`,
    level: "적정", schedule_events: [],
  }) as unknown as WonseoCard;
const cards = [
  card("da", "다군", 0, true, 0), card("ga2", "가군", 2, true, 1), card("ga1", "가군", 1), card("na", "나군", 3, true, 2),
];

// 군 순서로 모으고 군 안에서만 순서를 센다. 빈 '군 구분 없음'은 감춘다.
const sections = buildJeongsiSections([cards[2], cards[1], cards[3], cards[0]]);
assert.deepEqual(sections.map((s) => [s.id, s.cards.map((c) => c.id)]), [["가군", ["ga1", "ga2"]], ["나군", ["na"]], ["다군", ["da"]]]);
assert.equal(computeJeongsiRankLabels(sections).get("ga2"), "가군 2순위");
assert.equal(computeJeongsiRankLabels(sections).get("na"), "나군 1순위");
assert.deepEqual(submittedInOrder(cards).map((c) => c.id), ["ga2", "na", "da"]);
assert.deepEqual(overbookedGroups([card("a", "가군", 0), card("b", "가군", 1), card("c", "군 구분 없음", 2), card("d", "군 구분 없음", 3)]), ["가군"]);

// 학생별 표는 군별 열, 원서 목록은 군 이름을 쓴다.
const all = buildWonseoTableData(roster, cards).students;
const columns = buildChoiceColumns(all, "정시", 6);
assert.deepEqual(columns.headers, ["가군 1", "가군 2", "나군", "다군"]);
assert.deepEqual(columns.cells(all[0].cards).map((c) => c?.id), ["ga1", "ga2", "na", "da"]);
const submitted = buildSubmittedWonseoTableData(roster, [cards[0], cards[3]]).students;
assert.deepEqual(buildChoiceColumns(submitted, "정시").cells(submitted[0].cards).map((c) => c?.id), [undefined, "na", "da"]);
assert.deepEqual(buildWonseoListRows(roster, cards, "all").map((r) => r.rankLabel), ["가군 1순위", "가군 2순위", "나군 1순위", "다군 1순위"]);
assert.deepEqual(buildWonseoListRows(roster, cards, "submitted").map((r) => r.rankLabel), ["가군", "나군", "다군"]);
assert.equal(buildChoiceColumns([], "수시", 6).headers.length, 6);

// 입결 고르기: 다른 전형은 안 섞고, 여러 군이면 같은 군, 그래도 애매하면 비운다.
const row = (year: number, admission_type: string, recruitment_group: string, converted_70: string): JeongsiCutoffRow =>
  ({ year, admission_type, recruitment_group, converted_70, converted_50: null, max_score: "1000", enrollment: "10", competition_rate: null, additional_pass: null });
const picked = pickJeongsiResultYears(
  [
    row(2026, "일반전형", "가군", "800"), row(2026, "농어촌전형", "가군", "700"),
    row(2025, "일반전형", "나군", "790"), row(2025, "일반전형", "가군", "780"),
    row(2024, "일반전형", "나군", "1"), row(2024, "일반전형", "다군", "2"),
  ],
  "일반전형", "가군",
);
assert.deepEqual(picked.map((y) => [y.year, y.group, y.cut70, y.cut50]), [["2026", "가군", "800/1000", ""], ["2025", "가군", "780/1000", ""]]);
// 다른 전형으로 다시 불러오면 앞서 자동으로 채운 해는 비우고, 직접 적은 해와 나의 위치는 남긴다.
const mine = picked.map((y) => ({ ...y, myPosition: "내 메모" }));
const typed = { ...picked[0], year: "2024", cut70: "직접 적음" };
const refilled = replaceAutoFilled([...mine, typed], picked, [{ ...picked[0], cut70: "700/1000" }]);
assert.deepEqual(refilled.map((y) => [y.year, y.cut70, y.myPosition]), [["2026", "700/1000", "내 메모"], ["2025", "", "내 메모"], ["2024", "직접 적음", ""]]);
assert.deepEqual(mergeUniversityNames(["국립부경대", "부경대", "국립한밭대"]), ["부경대", "국립한밭대"]);

// 수능 성적: 빈칸은 null, 범위를 벗어나면 어느 칸인지 알린다.
const form = { ...csatToForm(null), korean_standard: "131", korean_grade: "2", inquiry1_grade: "3" };
const parsed = parseCsatForm(form);
assert.equal(parsed.korean_standard, 131);
assert.equal(parsed.math_grade, null);
assert.equal(Object.keys(parsed).length, 20);
assert.throws(() => parseCsatForm({ ...form, inquiry1_standard: "101" }), /탐구 1 표준점수/);
assert.throws(() => parseCsatForm({ ...form, math_grade: "0" }), /수학 등급/);
assert.throws(() => parseCsatForm({ ...form, inquiry1_subject: "경제", inquiry2_subject: "경제" }), /같은 과목/);
assert.equal(csatSummary({ ...parsed, student_id: "x", updated_at: "" } as never), "국2 탐3");
assert.equal(csatSummary(null), null);
console.log("jeongsi ok");
