// 정시 합격 가능성 검증. 실행: npx tsx src/lib/jeongsi-forecast.check.ts [입결.json]
// 입결.json(지난 정시 입결 행 배열)을 주면 앞선 해 자료만으로 2025·2026학년도를 맞혀 보고 확률별 실제 비율을 적는다.
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildJeongsiForecaster, formatProbability, studentPercentile, type PastCut } from "./jeongsi-forecast";
import type { StudentCsatScores } from "./database.types";
import { SCORE_UNIVERSITIES, findScoreProgram, findScoreUniversity } from "./jeongsi-score";

const row = (department: string, year: number, cut: number | string | null, extra: Partial<PastCut> = {}): PastCut => ({
  university: "부산대", department, admission_type: "일반전형", year,
  converted_50: null, converted_70: cut === null ? null : String(cut), max_score: null, ...extra,
});
const departments = ["경영학과", "사학과", "철학과", "사회학과", "심리학과", "행정학과"];
const rows = departments.flatMap((d, i) => [2024, 2025, 2026].map((y, j) => row(d, y, 660 + i * 8 + j * 2)));
const pnu = findScoreUniversity("부산대")!;
const program = findScoreProgram(pnu, "경영학과");
assert(program && program !== "unsupported");
const forecast = buildJeongsiForecaster(rows);
const chance = (score: number) => forecast(pnu, program, "경영학과", "일반전형", score)!.probability;

// 점수가 오르면 확률은 내려가지 않고, 극단에서도 0~1을 벗어나지 않는다.
let previous = 0;
for (let score = 0; score <= 1000; score += 5) {
  const p = chance(score);
  assert(p >= previous - 1e-9 && p >= 0 && p <= 1, `${score}점에서 확률이 뒤집혔어요: ${previous} → ${p}`);
  previous = p;
}
assert(chance(0) < 0.01 && chance(1000) > 0.99);
assert.equal(formatProbability(0.999), "95% 이상");
assert.equal(formatProbability(0.001), "5% 이하");

// 마지막 합격자는 70% 합격선보다 낮고, 50%-70% 간격이 넓을수록 더 낮다. 간격이 20점이면 약 21.2점 아래다.
const lastLine = (cut50: number) => {
  const list = departments.map((d) => row(d, 2026, 660, { converted_50: String(cut50) }));
  const y = buildJeongsiForecaster([...list, ...list.map((r) => ({ ...r, year: 2025 }))])(pnu, program, "경영학과", "일반전형", 700)!;
  return y.years[0].last;
};
assert(Math.abs(lastLine(660) - lastLine(680) - 21.2) < 0.1, String(lastLine(660) - lastLine(680)));

// 합격자 백분위: 과목별 값이 모두 있으면 그 평균, 아니면 발표된 평균, 둘 다 없으면 비운다.
const shownYears = buildJeongsiForecaster([
  ...rows.filter((r) => r.department !== "경영학과"),
  row("경영학과", 2026, 664, { korean: "67.4", math: "77.2", inquiry: "52.7", average: "36.57", competition_rate: "4.5", additional_pass: "0" }),
  row("경영학과", 2025, 662, { korean: "70", average: "61" }),
  row("경영학과", 2024, 660),
])(pnu, program, "경영학과", "일반전형", 700)!.years;
assert.deepEqual(shownYears.map((y) => y.percentile && Math.round(y.percentile * 10) / 10), [65.8, 61, null]);
assert.deepEqual([shownYears[0].competitionRate, shownYears[0].additionalPass], ["4.5", "0"]);
const my = { korean_percentile: 72, math_percentile: 70, inquiry1_percentile: 73, inquiry2_percentile: 71 } as StudentCsatScores;
assert.equal(Math.round(studentPercentile(my)! * 10) / 10, 71.3);
assert.equal(studentPercentile({ ...my, inquiry2_percentile: null }), null);

// 근거가 없거나 비교할 수 없으면 확률을 만들지 않는다.
const none = (list: PastCut[], department = "경영학과", type = "일반전형") =>
  assert.equal(buildJeongsiForecaster(list)(pnu, program, department, type, 700), null);
none([]);
none(rows, "없는학과");
none(rows, "경영학과", "지역인재전형");
none([...rows.filter((r) => r.department !== "경영학과"), row("경영학과", 2026, 700, { max_score: "800" })]); // 만점이 다름
none([...rows.filter((r) => r.department !== "경영학과"), row("경영학과", 2026, 700), row("경영학과", 2026, 710)]); // 같은 해 중복
none([...rows.filter((r) => r.department !== "경영학과"), row("경영학과", 2027, 700)]); // 앞선 해가 아님

const file = process.argv[2];
if (file) {
  const all = JSON.parse(fs.readFileSync(file, "utf8")) as PastCut[];
  const bins = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1.01].slice(0, -1).map((from, i, list) => ({ from, to: list[i + 1] ?? 1.01, n: 0, p: 0, hit: 0 }));
  let count = 0;
  for (const year of [2025, 2026]) {
    const predict = buildJeongsiForecaster(all, year);
    // 그해 실제 자료로 추정한 마지막 합격자 점수를 정답으로 쓴다(그해 난이도 그대로).
    const answers = buildJeongsiForecaster(all, year + 1);
    for (const actual of all.filter((r) => r.year === year && r.converted_70)) {
      const u = findScoreUniversity(actual.university);
      const p = u && findScoreProgram(u, actual.department);
      if (!p || p === "unsupported" || !p.max || (actual.max_score && Number(actual.max_score) !== p.max)) continue;
      const line = predict(u, p, actual.department, actual.admission_type, 0);
      // 기준은 그 전 해 자료다. 전년도가 없으면 시험하지 않는다.
      if (!line || !line.years.some((y) => y.year === year - 1)) continue;
      const answer = answers(u, p, actual.department, actual.admission_type, 0)?.years.find((y) => y.year === year);
      if (!answer) continue;
      count++;
      for (const d of [-6, -4, -2, -1, 0, 1, 2, 4, 6]) {
        const score = line.line + (p.max * d) / 100;
        const { probability } = predict(u, p, actual.department, actual.admission_type, score)!;
        const bin = bins.find((b) => probability < b.to)!;
        bin.n++;
        bin.p += probability;
        bin.hit += score >= answer.last ? 1 : 0;
      }
    }
  }
  console.log(`지난 합격 결과 ${count}건으로 시험`);
  for (const b of bins) console.log(`예측 ${Math.round((b.p / b.n) * 100)}% → 실제 ${Math.round((b.hit / b.n) * 100)}% (${b.n}회)`);
  const now = buildJeongsiForecaster(all);
  console.time("전체 학과 계산");
  let n = 0;
  for (const u of SCORE_UNIVERSITIES) for (const p of u.programs) for (const d of p.units) if (now(u, p, d, "일반전형", (p.max ?? 0) * 0.7)) n++;
  console.timeEnd("전체 학과 계산");
  console.log(`확률이 나오는 학과 ${n}개`);
}
console.log("jeongsi-forecast.check ok");
