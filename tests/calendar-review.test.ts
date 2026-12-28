import assert from "node:assert/strict";
import { test } from "node:test";
import { compareSchedule, scheduleDate } from "../src/lib/calendar-review";

const source = { id: "a", label: "면접", date: "20271010" };
const saved = {
  id: "e", updated_at: "2026-12-01", date: "2027-10-01", title: "가상대 면접",
  kept_source_date: "2027-10-10", kept_source_title: "가상대 면접",
};

test("기존 유지 후 원서 제목 또는 날짜가 바뀌면 다시 알린다", () => {
  assert.equal(compareSchedule(saved, "가상대", source)?.status, "kept");
  assert.equal(compareSchedule(saved, "가상대", { ...source, date: "2027-10-11" })?.status, "changed");
  assert.equal(compareSchedule(saved, "가상대", { ...source, label: "발표" })?.status, "changed");
  assert.equal(compareSchedule(saved, "가상대", { ...source, date: saved.date })?.status, "same");
  assert.equal(compareSchedule(undefined, "가상대", source)?.status, "new");
});

test("일정 날짜는 유효한 날짜만 비교한다", () => {
  assert.equal(scheduleDate("2028.02.29"), "2028-02-29");
  assert.equal(scheduleDate("20270229"), null);
  assert.equal(scheduleDate("미정"), null);
});
