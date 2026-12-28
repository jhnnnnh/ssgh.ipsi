import assert from "node:assert/strict";
import { test } from "node:test";
import { batchRefresh } from "../src/lib/batch-refresh";

test("같은 구간에 받은 알림 100개를 한 번에 처리하고 다음 변경도 반영한다", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let reads = 0;
  const batch = batchRefresh(() => { reads++; });
  for (let i = 0; i < 100; i++) batch.schedule();
  t.mock.timers.tick(149);
  assert.equal(reads, 0);
  batch.schedule();
  t.mock.timers.tick(1);
  assert.equal(reads, 1);
  batch.schedule();
  t.mock.timers.tick(150);
  assert.equal(reads, 2);
});

test("학급이나 화면 전환 후에는 이전 알림으로 재조회하지 않는다", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const batch = batchRefresh(() => assert.fail("이전 화면 조회"));
  batch.schedule();
  batch.dispose();
  batch.schedule();
  t.mock.timers.tick(300);
});
