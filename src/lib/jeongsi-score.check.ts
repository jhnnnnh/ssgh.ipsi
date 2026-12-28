// 실행: npx tsx src/lib/jeongsi-score.check.ts
import assert from "node:assert/strict";
import type { StudentCsatScores } from "./database.types";
import { emptyResultYear } from "../components/wonseo/RecentResultsTable";
import {
  SCORE_UNIVERSITIES, calcJeongsiScore, compareWithCuts, findScoreProgram, findScoreUniversity, parseScore, pknuParts, pnuParts,
} from "./jeongsi-score";
import { TOP_INQUIRY } from "./jeongsi-score-universities";
import { INQUIRY_SUBJECTS } from "./csat-scores";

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

// ---- 부산·울산·경남 나머지 대학: 요강에 실린 계산 예시와 대조 ----
const uni = (name: string) => {
  const u = findScoreUniversity(name);
  assert(u, name);
  return u;
};
const near = (actual: number, expected: number, message: string) => assert(Math.abs(actual - expected) < 0.05, `${message} ${actual} ≠ ${expected}`);
const base = scores({ history_grade: 4, inquiry1_subject: "경제", inquiry2_subject: "세계사", math_subject: "확률과 통계" });
// 가야대 7쪽: 국어 88, 수학 75, 영어 4등급, 탐구 70, 한국사 3등급 = 656
assert.equal(run(uni("가야대"), "간호학과", { ...base, korean_percentile: 88, math_percentile: 75, english_grade: 4, inquiry1_percentile: 70, history_grade: 3 }), 656);
// 경남대 27쪽: 974.00, 군사학과 604.33
const kn = { ...base, korean_percentile: 84, math_percentile: 80, english_grade: 3, inquiry1_percentile: 85, inquiry2_percentile: 82 };
assert.equal(run(uni("경남대"), "간호학과", kn), 974);
assert.equal(run(uni("경남대"), "군사학과", kn), 604.33);
// 한국해양대 17쪽 해양공학과: 592.8
const km = { ...base, korean_standard: 120, math_standard: 120, math_subject: "미적분", english_grade: 3, inquiry1_standard: 60, inquiry2_standard: 60, inquiry1_subject: "화학Ⅰ", inquiry2_subject: "물리학Ⅰ", history_grade: 3 };
assert.equal(run(uni("국립한국해양대학교"), "해양공학과", km), 592.8);
assert.equal(run(uni("한국해양대"), "해양공학과", { ...km, math_subject: "기하", inquiry1_subject: "경제" }), 552);
// 동명대 19쪽: 408, 동서대 19쪽: 706
assert.equal(run(uni("동명대"), "간호학과", { ...base, korean_standard: 110, math_standard: 123, english_grade: 5, inquiry1_standard: 72, inquiry2_standard: 64 }), 408);
assert.equal(run(uni("동서대"), "간호학과", { ...base, korean_standard: 120, math_standard: 123, english_grade: 3, inquiry1_standard: 63, inquiry2_standard: 61 }), 706);
// 동의대 37쪽 기계공학과: 443.8, 한의예과는 공고된 변환표준점수
const du = { ...base, korean_standard: 104, math_standard: 108, math_subject: "미적분", english_grade: 4, inquiry1_standard: 47, inquiry2_standard: 59, inquiry1_percentile: 100, inquiry2_percentile: 50 };
assert.equal(run(uni("동의대"), "기계공학과", du), 443.8);
assert.equal(run(uni("동의대"), "한의예과", du), 104 + 108 + 115 + 69.24 + 49.57);
// 부산외대 12쪽: 독일어 4등급이 낮은 탐구를 대신해 410
const bf = { ...base, korean_standard: 98, math_standard: 97, english_grade: 5, inquiry1_standard: 49, inquiry2_standard: 55 };
assert.equal(run(uni("부산외국어대학교"), "사회체육전공", { ...bf, second_language_grade: 4 }), 410);
assert.equal(run(uni("부산외대"), "사회체육전공", bf), 402);
// 신라대 19쪽: 745
assert.equal(run(uni("신라대"), "컴퓨터교육과", { ...base, korean_standard: 131, math_standard: 137, english_grade: 1, inquiry1_standard: 53, inquiry2_standard: 64 }), 745);
// 영산대 14쪽: 522.4, 499.9
const ys = { ...base, korean_standard: 136, math_standard: 120, english_grade: 1, history_grade: 3, inquiry1_standard: 78, inquiry2_standard: 76 };
near(run(uni("영산대"), "간호학과", ys), 522.4, "영산대");
near(run(uni("영산대"), "태권도학과", ys), 499.9, "영산대 예체능");
// 예시가 없는 대학은 손으로 푼 값과 최고점으로 확인한다.
const full = scores({
  korean_standard: 139, math_standard: 139, korean_percentile: 100, math_percentile: 100, math_subject: "미적분", english_grade: 1, history_grade: 1,
  inquiry1_subject: "물리학Ⅱ", inquiry2_subject: "화학Ⅰ", inquiry1_standard: 70, inquiry2_standard: 70, inquiry1_percentile: 100, inquiry2_percentile: 100,
});
assert.deepEqual(["법학부", "의예과", "체육교육과"].map((d) => run(uni("경상국립대"), d, full)), [1000, 1012.5, 1000]);
assert.equal(run(uni("경상국립대"), "의예과", { ...full, inquiry1_subject: "물리학Ⅰ", inquiry1_standard: 69 }), 1000); // Ⅰ+Ⅰ은 가산 없음
assert.deepEqual(["경영경제융합학부", "간호학과", "ICT융합학부", "의예과"].map((d) => run(uni("울산대"), d, full)), [1000, 1000, 1000, 1000]);
assert.deepEqual(["법학과", "수학과"].map((d) => run(uni("창원대"), d, full)), [1000, 1000]);
assert.equal(run(uni("창원대"), "법학과", { ...full, korean_percentile: 50, english_grade: 9 }), 852);
assert.equal(run(uni("진주교육대학교"), "초등교육과", { ...full, inquiry2_percentile: 90 }), 790);
assert.equal(run(uni("부산교육대학교"), "초등교육학부", { ...full, korean_standard: 120, english_grade: 2 }), 150 + 173.75 + 190 + 175);
assert.equal(run(uni("고신대"), "의예과", full), 139 + 208.5 + 202.5 + 140);
assert.equal(run(uni("고신대"), "간호학과", { ...km, inquiry2_standard: 50 }), (120 + 132 + 129 + 120) * 1.25);
assert.equal(run(uni("고신대"), "신학과", km), 330.075);
assert.equal(run(uni("경성대"), "약학과", full), 139 + 166.8 + 160 + 140 + 2);
assert.equal(run(uni("경성대"), "사진학과", km), 190 + 0 + 5 + 120);
assert.equal(run(uni("부산가톨릭대"), "간호학과", km), 120 + 120 + 196 + 120);
assert.equal(run(uni("인제대"), "간호학과", km), 120 + 120 + 123 + 120);
assert.equal(run(uni("인제대"), "스포츠헬스케어학부 스포츠산업・재활전공", { ...km, korean_standard: 90 }), 363);
// 탐구 1과목 대학은 한 과목만 있어도 계산하고, 두 과목 대학은 빠졌다고 알린다. 수학 미반영이면 수학이 없어도 된다.
const one = { ...km, inquiry2_subject: null, inquiry2_standard: null };
assert.equal(run(uni("동명대"), "간호학과", one), 120 + 120 + 123 + 60);
const lacking = calcJeongsiScore(uni("인제대"), program(uni("인제대"), "간호학과"), one);
assert(!lacking.ok && lacking.missing.join() === "탐구 2 과목,탐구 2 표준점수");
const none = calcJeongsiScore(uni("동명대"), program(uni("동명대"), "간호학과"), { ...one, inquiry1_subject: null, inquiry1_standard: null });
assert(!none.ok && none.missing.length === 4);
assert(calcJeongsiScore(uni("경상국립대"), program(uni("경상국립대"), "체육교육과"), { ...km, math_standard: null, math_subject: null }).ok);
const unfit = calcJeongsiScore(uni("인제대"), program(uni("인제대"), "약학과"), { ...km, inquiry1_subject: "경제" });
assert(unfit.ok && unfit.warning);
assert.deepEqual([...Object.keys(TOP_INQUIRY)].sort(), [...INQUIRY_SUBJECTS].sort());

// 점수를 올리면 환산점수도 반드시 오른다(극단값 포함).
for (const u of SCORE_UNIVERSITIES) for (const p of u.programs) {
  let previous = -1;
  for (let v = 0; v <= 100; v += 10) {
    const r = calcJeongsiScore(u, p, scores({
      ...pk, korean_standard: v * 2, math_standard: v * 2, inquiry1_standard: v, inquiry2_standard: v,
      korean_percentile: v, math_percentile: v, inquiry1_percentile: v, inquiry2_percentile: v, english_grade: 9 - Math.floor(v / 12.5), history_grade: 1,
    }));
    // 가야대는 백분위 구간표라 구간 안에서는 점수가 같다.
    assert(r.ok && (u.name === "가야대" ? r.total >= previous : r.total > previous), `${u.name} ${p.label} ${v}`);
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
assert.equal(findScoreUniversity("창신대"), null);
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
