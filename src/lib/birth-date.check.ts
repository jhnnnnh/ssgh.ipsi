// 실행: npx tsx src/lib/birth-date.check.ts
import assert from "node:assert/strict";
import { parseBirthDate } from "./birth-date";

for (const ok of ["080315", "20080315", "2008.3.15", "08-03-15", " 2008. 03. 15. "]) assert.equal(parseBirthDate(ok), "080315", ok);
for (const bad of ["", "0803", "081301", "080230", "abc", "2008031"]) assert.equal(parseBirthDate(bad), null, bad);
console.log("birth-date OK");
