// 실행: npx tsx src/lib/wonseo-table-data.check.ts
import assert from "node:assert/strict";
import type { Roster, WonseoCard, WonseoCardGroup } from "./database.types";
import {
  buildWonseoListColumns,
  buildWonseoListRows,
  filterSortListRows,
  textWidthEm,
  type WonseoListFilter,
} from "./wonseo-table-data";

const roster = [
  { student_id: "30201", name: "가나" },
  { student_id: "30202", name: "다라" },
] as Roster[];
let n = 0;
const card = (student_id: string, over: Partial<WonseoCard>): WonseoCard =>
  ({
    id: `c${++n}`,
    student_id,
    level: "적정",
    category: "학생부교과",
    university: "동아대학교",
    department: "간호학과",
    is_submitted: true,
    submitted_sort_order: n,
    created_at: `2026-01-0${n}`,
    schedule_events: [],
    ...over,
  }) as WonseoCard;
const cards = [
  card("30202", {
    university: "부산대학교",
    level: "상향",
    schedule_events: [{ id: "a", label: "면접", date: "20261120" }],
  }),
  card("30201", { department: "경영학과", schedule_events: [{ id: "b", label: "논술", date: "2026-11-15" }] }),
  card("30201", { level: "하향", is_submitted: false }),
  card("99999", {}), // 명단에 없는 학생은 빠진다
];
const base: WonseoListFilter = { query: "", levels: [], category: "", university: "", group: "", result: "", sort: "student" };

const all = buildWonseoListRows(roster, cards, "all");
assert.deepEqual(
  all.map((r) => r.studentId),
  ["30201", "30201", "30202"],
);
const sub = buildWonseoListRows(roster, cards, "submitted");
assert.deepEqual(
  sub.map((r) => [r.studentId, r.rank, r.firstDate]),
  [
    ["30201", 1, "2026-11-15"],
    ["30202", 1, "2026-11-20"],
  ],
);
assert.equal(filterSortListRows(all, { ...base, query: "간 호" }).length, 2);
assert.equal(filterSortListRows(all, { ...base, query: "다라" }).length, 1);
assert.deepEqual(
  filterSortListRows(all, { ...base, levels: ["상향", "하향"] }).map((r) => r.card.level),
  ["하향", "상향"],
);
assert.deepEqual(
  filterSortListRows(all, { ...base, sort: "level" }).map((r) => r.card.level),
  ["상향", "적정", "하향"],
);
assert.deepEqual(
  filterSortListRows(sub, { ...base, sort: "date" }).map((r) => r.firstDate),
  ["2026-11-15", "2026-11-20"],
);
// 결과 필터: 충원합격은 합격, 충원까지 불합격이면 불합격, 진행 중인 예비만 예비
const results = buildWonseoListRows(
  roster,
  [
    card("30201", { id: "first", first_result: "합격" }),
    card("30201", { id: "extra", first_result: "예비", waitlist_final: "합격" }),
    card("30201", { id: "wait", first_result: "예비", waitlist_number: 3 }),
    card("30201", { id: "lost", first_result: "예비", waitlist_final: "불합격" }),
    card("30201", { id: "stage1", selection_mode: "multi", stage1_result: "불합격" }),
    card("30201", { id: "none" }),
  ],
  "all",
);
const idsOf = (result: WonseoListFilter["result"]) =>
  filterSortListRows(results, { ...base, result }).map((r) => r.card.id).sort();
assert.deepEqual(idsOf("합격"), ["extra", "first"]);
assert.deepEqual(idsOf("예비"), ["wait"]);
assert.deepEqual(idsOf("불합격"), ["lost", "stage1"]);
assert.equal(idsOf("").length, 6);
console.log("wonseo list ok");

// 열 너비: 반 전체 원서 기준이라 필터와 무관하고, 두 탭의 같은 열 너비가 같다.
const colsAll = buildWonseoListColumns(roster, cards, "all");
const colsSub = buildWonseoListColumns(roster, cards, "submitted");
assert.deepEqual(colsSub.slice(0, colsAll.length), colsAll);
assert.deepEqual(
  colsSub.slice(colsAll.length).map((c) => c.label),
  ["수험번호", "일정"],
);
assert.equal(colsAll.find((c) => c.label === "학과")!.widthEm, 4 + 2); // "경영학과" 4em + 여백
assert.equal(textWidthEm("부산대 12"), 3 + 0.65 * 3);
console.log("list columns ok");

// 지망 순서는 카드 보기와 같다: 등록 시각이 아니라 그룹 순서 → 드래그한 순서이고, 번호를 안 받는 구역은 뒤로 간다.
const ordered = buildWonseoListRows(
  [{ student_id: "30201", name: "가나", rank_auto_assign: true }] as Roster[],
  [
    card("30201", { id: "last", sort_order: 2 }),
    card("30201", { id: "first", sort_order: 1 }),
    card("30201", { id: "memo", sort_order: 0, group_id: "off", rank: "예비용" }),
    card("30201", { id: "top", sort_order: 3, group_id: "on" }),
  ],
  "all",
  [
    { id: "off", student_id: "30201", sort_order: 0, is_ranked: false },
    { id: "on", student_id: "30201", sort_order: 1, is_ranked: true },
  ] as WonseoCardGroup[],
);
assert.deepEqual(
  ordered.map((r) => [r.card.id, r.rankLabel]),
  [["top", "1지망"], ["first", "2지망"], ["last", "3지망"], ["memo", "예비용"]],
);
console.log("rank order ok");

// 접수 순서 번호가 겹쳐도 DB가 준 순서와 상관없이 카드 보기처럼 드래그한 순서로 가른다.
const tied = buildWonseoListRows(
  roster,
  [
    card("30201", { id: "late", submitted_sort_order: 5, sort_order: 4 }),
    card("30201", { id: "early", submitted_sort_order: 5, sort_order: 1 }),
  ],
  "submitted",
);
assert.deepEqual(tied.map((r) => r.card.id), ["early", "late"]);
console.log("submitted tie ok");
