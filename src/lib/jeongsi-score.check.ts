// 실행: npx tsx src/lib/jeongsi-score.check.ts
import assert from "node:assert/strict";
import type { StudentCsatScores } from "./database.types";
import { emptyResultYear } from "../components/wonseo/RecentResultsTable";
import {
  SCORE_UNIVERSITIES, calcJeongsiScore, compareWithCuts, findScoreProgram, findScoreUniversity, parseScore, pknuParts, pnuParts,
} from "./jeongsi-score";

const scores = (v: Partial<StudentCsatScores>) => v as StudentCsatScores;
const [PNU, PKNU, DONGA] = SCORE_UNIVERSITIES;
const sum = (parts: { value: number }[]) => parts.reduce((s, p) => s + p.value, 0);
const program = (u: typeof PNU, d: string) => {
  const p = findScoreProgram(u, d);
  assert(p && p !== "unsupported", `${u.name} ${d}`);
  return p;
};

// 부산대 요강 29쪽 예시 A~D. 예시는 공고 전 변환표준점수를 쓰므로 그 값만 넣은 표로 대조한다.
const old: number[] = [];
Object.assign(old, { 87: 62.7941, 89: 63.5676, 90: 63.9715, 91: 64.346, 92: 64.7352, 94: 65.6617, 96: 66.7647, 97: 67.3627 });
const pnu = (k: number, m: number, p1: number, p2: number, e: number, h: number, sci: boolean) =>
  scores({
    korean_standard: k, math_standard: m, english_grade: e, history_grade: h, inquiry1_percentile: p1, inquiry2_percentile: p2,
    inquiry1_subject: sci ? "화학Ⅰ" : "경제", inquiry2_subject: sci ? "물리학Ⅰ" : "세계사",
  });
assert.equal(PNU.finish(sum(pnuParts(pnu(134, 118, 91, 89, 1, 2, false), [300, 250, 200, 250], false, old))), 718.392);
assert.equal(PNU.finish(sum(pnuParts(pnu(128, 132, 94, 97, 2, 5, true), [200, 300, 200, 300], false, old))), 733.3366);
assert.equal(PNU.finish(sum(pnuParts(pnu(132, 137, 96, 90, 2, 2, true), [160, 240, 160, 240], true, old))), 601.8201);
assert.equal(PNU.finish(sum(pnuParts(pnu(127, 129, 92, 87, 3, 4, false), [200, 300, 200, 300], true, old))), 716.7939);
// 화면이 쓰는 계열 배점이 예시와 같은지: 최고점으로 각 배점을 확인한다.
const parts = (u: typeof PNU, d: string, s: StudentCsatScores) => program(u, d).calc(s).slice(0, 4).map((p) => p.value);
const top = scores({
  korean_standard: 200, math_standard: 200, english_grade: 1, history_grade: 1, math_subject: "미적분",
  inquiry1_subject: "경제", inquiry2_subject: "세계사", inquiry1_standard: 100, inquiry2_standard: 100, inquiry1_percentile: 100, inquiry2_percentile: 100,
});
assert.deepEqual(parts(PNU, "국어국문학과", top).slice(0, 3), [300, 250, 200]);
assert.deepEqual(parts(PNU, "의예과", top).slice(0, 3), [160, 240, 160]);
assert.deepEqual(parts(PKNU, "법학과", top), [300, 250, 200, 250]);
assert.deepEqual(parts(PKNU, "화학과", top), [250, 300, 200, 250]);
assert.deepEqual(parts(DONGA, "경영학과", top), [200, 200, 200, 200]);
// 공고된 변환표준점수: 양 끝과 중간, 그리고 계속 커지는지.
const conv = (p: number) => pnuParts(pnu(0, 0, p, p, 1, 1, false), [0, 0, 0, 100], false)[3].value;
assert.deepEqual([conv(100), conv(50), conv(1), conv(0)], [69.2352, 49.5705, 32.4705, 30.647]);
for (let p = 1; p <= 100; p++) assert(conv(p) > conv(p - 1), `백분위 ${p}`);
// 과탐 2과목 가산은 자연계열만, 도시공학과는 제외.
const sci = pnu(130, 130, 90, 90, 2, 2, true);
assert.equal(program(PNU, "기계공학부").calc(sci).length, 6);
assert.equal(program(PNU, "도시공학과").calc(sci).length, 5);
assert.equal(program(PNU, "경영학과").calc(sci).length, 5);

// 부경대 요강 14쪽 예시. 탐구 두 과목은 합만 나와 있어 합이 129가 되게 나눈다.
const pk = scores({
  korean_standard: 131, math_standard: 137, english_grade: 2, history_grade: 1, math_subject: "미적분",
  inquiry1_standard: 65, inquiry2_standard: 64, inquiry1_subject: "화학Ⅰ", inquiry2_subject: "물리학Ⅰ",
});
const run = (u: typeof PNU, d: string, s: StudentCsatScores) => {
  const r = calcJeongsiScore(u, program(u, d), s);
  assert(r.ok);
  return r.total;
};
assert.equal(run(PKNU, "법학과", { ...pk, history_grade: 2 }), 733);
assert.equal(run(PKNU, "기계공학부(기계공학전공,기계설계공학전공)", { ...pk, english_grade: 1, history_grade: 3 }), 758.07);
assert.equal(run(PKNU, "화학과", { ...pk, english_grade: 1, history_grade: 3 }), 753.96);
assert.equal(run(PKNU, "글로벌자율전공학부", { ...pk, history_grade: 4 }), 735);
assert.deepEqual([5, 6, 7, 8, 9].map((g) => run(PKNU, "법학과", { ...pk, history_grade: g })), [732.8, 732.6, 732.4, 723, 723]);
assert.equal(pknuParts({ ...pk, inquiry1_subject: "화학Ⅱ" }, [250, 300, 200, 250], 0.1).at(-1)!.value, 65 * 0.05 + 64 * 0.03);

// 동아대: 표준점수 합 + 영어 + 한국사, 자연계열 미적분·기하 3%, 의예과 과탐 5%.
assert.equal(run(DONGA, "경영학과", pk), 131 + 137 + 198 + 129 + 1);
assert.equal(run(DONGA, "전기공학과", pk), 600.11);
assert.equal(run(DONGA, "의예과", pk), 602.45);
assert.equal(run(DONGA, "자유전공학부", pk), 596);
assert.equal(run(DONGA, "자유전공학부(에너지테크)", pk), 600.11);

// 점수를 올리면 환산점수도 반드시 오른다(극단값 포함).
for (const u of SCORE_UNIVERSITIES) for (const p of u.programs) {
  let previous = -1;
  for (let v = 0; v <= 100; v += 10) {
    const r = calcJeongsiScore(u, p, scores({
      ...pk, korean_standard: v * 2, math_standard: v * 2, inquiry1_standard: v, inquiry2_standard: v,
      inquiry1_percentile: v, inquiry2_percentile: v, english_grade: 9 - Math.floor(v / 12.5), history_grade: 1,
    }));
    assert(r.ok && r.total > previous, `${u.name} ${p.label} ${v}`);
    previous = r.total;
  }
  assert.equal(new Set(p.units).size, p.units.length);
}
// 같은 모집단위가 두 계열에 들어가 있으면 안 된다.
for (const u of SCORE_UNIVERSITIES) {
  const all = [...u.programs.flatMap((p) => p.units), ...u.unsupported];
  assert.equal(new Set(all).size, all.length, u.name);
}

assert.equal(findScoreUniversity("국립부경대학교")?.name, "부경대");
assert.equal(findScoreUniversity("동아대학교")?.name, "동아대");
assert.equal(findScoreUniversity("경성대"), null);
assert.equal(findScoreProgram(PNU, "디자인학과(시각디자인전공)"), "unsupported");
assert.equal(findScoreProgram(PNU, "없는학과"), null);
assert.equal(program(PNU, "전기전자공학부 전기공학전공").needsScience, true);
assert.equal(findScoreProgram(PNU, "음악학과 성악전공"), "unsupported");
assert.equal(program(PKNU, "고분자・화학소재공학부").label.includes("공과대학"), true);
assert.equal(findScoreProgram(PNU, "첨단모빌리티자율전공"), null);

// 빈칸은 0점이 아니라 빠진 항목으로 알린다. 0점은 정상 값이다.
const noInput = calcJeongsiScore(PKNU, program(PKNU, "화학과"), null);
assert(!noInput.ok && noInput.missing.length === 9 && noInput.missing.includes("수학 과목"));
const noPercentile = calcJeongsiScore(PNU, program(PNU, "경영학과"), pk);
assert(!noPercentile.ok);
assert.deepEqual(noPercentile.missing, ["탐구 1 백분위", "탐구 2 백분위"]);
const social = calcJeongsiScore(PNU, program(PNU, "화학과"), pnu(130, 130, 90, 90, 2, 2, false));
assert(social.ok && social.warning);

// 컷 비교: 만점이 다르면 비교하지 않고, 숫자가 아니면 건너뛴다.
assert.deepEqual(parseScore("843.6 / 1,000"), { score: 843.6, max: 1000 });
assert.equal(parseScore("약 843"), null);
const year = (y: string, cut50: string, cut70: string) => ({ ...emptyResultYear(y), cut50, cut70 });
assert.deepEqual(
  compareWithCuts({ score: 720.5, max: 1000 }, [year("2026", "730/1000", "715.3"), year("2025", "600/800", ""), year("2024", "", "비공개")]),
  [
    { year: "2026", diff50: -9.5, diff70: 5.2, differentMax: false, unknownMax: true },
    { year: "2025", diff50: null, diff70: null, differentMax: true, unknownMax: false },
  ],
);
// 만점을 몰라도 컷이 내 만점을 넘으면 비교하지 않는다. 둘 다 만점을 알면 확인 표시가 없다.
assert.deepEqual(
  compareWithCuts({ score: 600, max: 800 }, [year("2026", "", "850"), year("2025", "", "590/800")]).map((c) => [c.diff70, c.differentMax, c.unknownMax]),
  [[null, true, false], [10, false, false]],
);
console.log("jeongsi score ok");
