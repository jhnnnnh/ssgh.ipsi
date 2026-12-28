import { CSAT_DISTRIBUTIONS } from "@/lib/csat-distributions";
import {
  JEONGSI_SCORE_YEAR,
  findScoreProgram,
  findScoreUniversity,
  type ScoreProgram,
  type ScoreUniversity,
} from "@/lib/jeongsi-score";
import type { AdmissionCutoff, StudentCsatScores } from "@/lib/database.types";

// 정시 합격 확률: 내 점수가 올해 마지막 합격자(최종등록자 100% 지점) 점수 이상일 확률.
//  0) 대학은 50%·70% 지점만 발표하므로 마지막 합격자 점수는 추정한다. 합격자는 합격선에 가까울수록 많이 몰리므로
//     지수분포로 보면 100% 지점은 70% 지점에서 (50%-70% 간격)의 LAST_RATIO배만큼 아래다.
//     같은 가정으로 계산한 80%·85% 지점이 부경대 2024~2026(80%)과 경북대 2025(85%) 실제 발표값과 맞는 것을 확인했다.
//     70% 지점이 백분위 40보다 낮은 학과는 지원자가 거의 다 합격해 꼬리가 훨씬 길다. 이때는 동서대가 발표한
//     2025·2026학년도 실제 최저 점수에서 잰 간격(lowCutGap)을 쓴다.
//  1) 그 점수를 그해 수능 분포로 백분위로 바꾼다. 해마다 다른 난이도가 여기서 빠진다.
//  2) 최근 3개 학년도 가운데 가장 높았던 백분위를 기준으로 삼는다.
//  3) 과거에 기준과 다음 해 실제 합격선이 얼마나 달랐는지를, 수준이 비슷한 학과일수록 크게 쳐서 모은다.
//  4) 그 가운데 내 점수로 합격선을 넘는 경우의 비율이 확률이다.
// 앞선 해 자료만으로 2025·2026학년도를 맞혀 본 결과는 jeongsi-forecast.check.ts로 다시 확인할 수 있다.

export type PastCut = Pick<
  AdmissionCutoff,
  "university" | "department" | "admission_type" | "year" | "converted_50" | "converted_70" | "max_score"
> &
  Partial<Pick<AdmissionCutoff, "korean" | "math" | "inquiry" | "average" | "competition_rate" | "additional_pass">>;

const FIRST_YEAR = Math.min(...Object.keys(CSAT_DISTRIBUTIONS).map(Number));
const BASE_YEARS = 3;
/** 지수분포에서 (70%-100% 간격) ÷ (50%-70% 간격). */
const LAST_RATIO = -Math.log(0.7) / (Math.log(0.7) - Math.log(0.5));
/** 모집인원이 적은 학과는 50%-70% 간격이 들쭉날쭉해서 같은 대학의 중앙값을 조금 섞는다(80%·85% 발표값과 비교해 정했다). */
const OWN_SPREAD = 0.75;
/** 수준이 비슷한지 재는 폭과, 과거 사례 하나하나를 매끄럽게 잇는 폭(둘 다 로짓 단위). 0.25~0.6에서는 결과가 거의 같았다. */
const LEVEL_WIDTH = 0.4;
const SMOOTHING = 0.08;
/** 영어 백분위는 다른 과목과 똑같지 않으므로 주변 값을 평균해 등급 경계에서 점수가 튀지 않게 한다. */
const ENGLISH_SPREAD = [-20, -15, -10, -5, 0, 5, 10, 15, 20];

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const logit = (percentile: number) => {
  const p = clamp(percentile, 0.3, 99.7);
  return Math.log(p / (100 - p));
};

/** 표준정규 누적확률(Abramowitz-Stegun 근사). */
function normalCdf(x: number): number {
  const t = 1 / (1 + (0.3275911 * Math.abs(x)) / Math.SQRT2);
  const tail =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
    t * Math.exp((-x * x) / 2) / 2;
  return x < 0 ? tail : 1 - tail;
}

function englishGrade(year: number, percentile: number): number {
  let top = 0;
  const index = CSAT_DISTRIBUTIONS[year].english.findIndex((share) => (top += share) >= 100 - percentile);
  return index < 0 ? 9 : index + 1;
}

/** 모든 영역이 같은 백분위인 수험생이 그해 수능을 봤을 때의 환산점수. 백분위 0.5, 1.5, … 99.5 순서. */
const curves = new Map<string, number[]>();
function scoreCurve(university: ScoreUniversity, program: ScoreProgram, year: number): number[] {
  const key = `${university.name}|${program.label}|${year}`;
  const cached = curves.get(key);
  if (cached) return cached;
  const dist = CSAT_DISTRIBUTIONS[year];
  // 전국 최고점으로 나누는 대학은 산식에 올해 최고점이 들어 있어, 지난 해 점수를 그만큼 맞춘다.
  const now = CSAT_DISTRIBUTIONS[JEONGSI_SCORE_YEAR].top;
  const ratio = program.usesTopScore || university.usesTopScore ? now.map((top, i) => top / dist.top[i]) : [1, 1];
  let highest = -Infinity;
  const curve = dist.korean.map((korean, i) => {
    const p = i + 0.5;
    const grades = ENGLISH_SPREAD.map((d) => englishGrade(year, clamp(p + d, 0.5, 99.5)));
    const scoreWith = (english: number) =>
      university.finish(
        program
          .calc({
            korean_subject: "화법과 작문", korean_standard: korean * ratio[0], korean_percentile: p,
            math_subject: "확률과 통계", math_standard: dist.math[i] * ratio[1], math_percentile: p,
            english_grade: english, history_grade: 3,
            inquiry1_subject: "사회·문화", inquiry1_standard: dist.social[i], inquiry1_percentile: Math.round(p),
            inquiry2_subject: "생활과 윤리", inquiry2_standard: dist.social[i], inquiry2_percentile: Math.round(p),
          } as StudentCsatScores)
          .reduce((sum, part) => sum + part.value, 0),
      );
    const byGrade = new Map([...new Set(grades)].map((g) => [g, scoreWith(g)]));
    // 점수표를 쓰는 대학은 구간 안에서 점수가 같다. 백분위가 오르면 점수가 내려가지 않게만 한다.
    return (highest = Math.max(highest, grades.reduce((sum, g) => sum + byGrade.get(g)!, 0) / grades.length));
  });
  curves.set(key, curve);
  return curve;
}

/** 환산점수 → 백분위. 표 밖의 점수면 null. */
function toPercentile(curve: number[], score: number): number | null {
  if (!(score >= curve[0]) || score > curve[99]) return null;
  const i = curve.findIndex((v) => v >= score);
  return i === 0 ? 0.5 : i - 0.5 + (score - curve[i - 1]) / (curve[i] - curve[i - 1]);
}

function toScore(curve: number[], percentile: number): number {
  const x = clamp(percentile - 0.5, 0, 99);
  const i = Math.min(98, Math.floor(x));
  return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
}

const squash = (text: string) => text.replace(/[^가-힣A-Za-z0-9]/g, "");
const typeKey = (type: string | null) => squash(type ?? "").replace(/전형$/, "");
const keyOf = (university: ScoreUniversity, department: string, type: string | null) =>
  `${university.name}|${squash(department)}|${typeKey(type)}`;

/** 합격선이 낮은 학과의 70%-100% 최소 간격(로짓). 동서대 실제 최저: 백분위 40 미만 중앙값 0.92, 40 이상 0.13. */
const lowCutGap = (percentile: number) => 0.13 + (0.92 - 0.13) * clamp((42 - percentile) / 10, 0, 1);

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** 국어·수학·탐구 백분위의 평균. 대학이 발표하는 합격자 평균 백분위와 같은 방식이다. 빈 칸이 있으면 null. */
const meanPercentile = (values: (number | string | null | undefined)[]) =>
  values.some((v) => v === null || v === undefined || v === "")
    ? null
    : values.reduce<number>((sum, v) => sum + Number(v), 0) / values.length;

export function studentPercentile(s: StudentCsatScores): number | null {
  const inquiry = meanPercentile([s.inquiry1_percentile, s.inquiry2_percentile]);
  return meanPercentile([s.korean_percentile, s.math_percentile, inquiry]);
}

/** 평균만 잘못 발표된 학과가 있어(부경대 2025) 과목별 백분위가 모두 있으면 그것으로 계산한다. */
const passerPercentile = (row: PastCut) =>
  meanPercentile([row.korean, row.math, row.inquiry]) ?? meanPercentile([row.average]);

type Level = { year: number; last: number; percentile: number; row: PastCut };

export type ForecastYear = {
  year: number;
  /** 그해 마지막 합격자 점수(추정). 검증용이라 화면에는 쓰지 않는다. */
  last: number;
  /** 발표된 합격자 국·수·탐 평균 백분위. */
  percentile: number | null;
  competitionRate: string | null;
  additionalPass: string | null;
};
export type JeongsiForecast = {
  /** 0~1. */
  probability: number;
  /** 올해 예상 합격선. 최근 3년의 마지막 합격자 점수를 올해 난이도로 바꾼 것 가운데 가장 높은 점수. */
  line: number;
  years: ForecastYear[];
};
export type JeongsiForecaster = (
  university: ScoreUniversity,
  program: ScoreProgram,
  department: string,
  admissionType: string | null,
  score: number,
) => JeongsiForecast | null;

const baseOf = (levels: Level[], beforeYear: number) => {
  const recent = levels.filter((l) => l.year < beforeYear && l.year >= beforeYear - BASE_YEARS);
  return recent.length ? Math.max(...recent.map((l) => l.percentile)) : null;
};

/** 지난 입결로 계산기를 만든다. targetYear보다 앞선 해만 쓴다(검증할 때는 지난 학년도를 넣는다). */
export function buildJeongsiForecaster(rows: PastCut[], targetYear = JEONGSI_SCORE_YEAR): JeongsiForecaster {
  const usable = rows.flatMap((row) => {
    if (row.year >= targetYear || row.year < FIRST_YEAR || !row.converted_70) return [];
    const university = findScoreUniversity(row.university);
    const program = university && findScoreProgram(university, row.department);
    if (!program || program === "unsupported" || program.partial || !program.max) return [];
    if (row.max_score && Number(row.max_score) !== program.max) return [];
    const cut = Number(row.converted_70);
    // 만점 대비 50%-70% 간격. 50% 지점을 발표하지 않은 해가 많다.
    const spread = row.converted_50 ? Math.max(0, Number(row.converted_50) - cut) / program.max : null;
    return [{ row, university, program, max: program.max, cut, spread }];
  });
  const spreads = new Map<string, number[]>();
  const add = (key: string, spread: number) => spreads.set(key, [...(spreads.get(key) ?? []), spread]);
  for (const { row, university, spread } of usable) {
    if (spread === null) continue;
    for (const key of [`${university.name}|${row.year}`, university.name, ""]) add(key, spread);
  }

  const groups = new Map<string, Map<number, Level | null>>();
  for (const { row, university, program, max, cut, spread } of usable) {
    const curve = scoreCurve(university, program, row.year);
    const known = spreads.get(`${university.name}|${row.year}`) ?? spreads.get(university.name) ?? spreads.get("");
    const typical = known ? median(known) : 0;
    const width = max * (spread === null ? typical : OWN_SPREAD * spread + (1 - OWN_SPREAD) * typical);
    const cutPercentile = toPercentile(curve, cut);
    let last = Math.max(curve[0], cut - LAST_RATIO * width);
    if (cutPercentile !== null && cutPercentile < 42) {
      last = Math.min(last, toScore(curve, 100 / (1 + Math.exp(lowCutGap(cutPercentile) - logit(cutPercentile)))));
    }
    const percentile = cutPercentile === null ? null : toPercentile(curve, last);
    const key = keyOf(university, row.department, row.admission_type);
    const years = groups.get(key) ?? new Map<number, Level | null>();
    groups.set(key, years);
    // 같은 해에 같은 이름이 둘이면 어느 쪽인지 알 수 없어 그해는 쓰지 않는다.
    years.set(row.year, years.has(row.year) || percentile === null ? null : { year: row.year, last, percentile, row });
  }
  const levels = new Map([...groups].map(([key, years]) => [key, [...years.values()].filter((l) => l !== null)]));

  // 과거 사례: 그때의 기준과 다음 해 실제 합격선의 차이. 전년도 자료가 있는 경우만 쓴다.
  const cases = [...levels.values()].flatMap((list) =>
    list.flatMap((next) => {
      if (!list.some((l) => l.year === next.year - 1)) return [];
      const base = logit(baseOf(list, next.year)!);
      return [{ base, change: logit(next.percentile) - base }];
    }),
  );

  return (university, program, department, admissionType, score) => {
    if (program.partial || !program.max || !cases.length) return null;
    const past = (levels.get(keyOf(university, department, admissionType)) ?? [])
      .filter((l) => l.year >= targetYear - BASE_YEARS)
      .sort((a, b) => b.year - a.year);
    const basePercentile = baseOf(past, targetYear);
    if (basePercentile === null) return null;
    const curve = scoreCurve(university, program, targetYear);
    const mine = logit(toPercentile(curve, score) ?? (score > curve[99] ? 100 : 0));
    const base = logit(basePercentile);
    let hit = 0;
    let total = 0;
    for (const c of cases) {
      const weight = Math.exp(-0.5 * ((c.base - base) / LEVEL_WIDTH) ** 2);
      total += weight;
      hit += weight * normalCdf((mine - base - c.change) / SMOOTHING);
    }
    if (!(total > 0)) return null;
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      probability: hit / total,
      line: round(toScore(curve, basePercentile)),
      years: past.map(({ year, last, row }) => ({
        year,
        last: round(last),
        percentile: passerPercentile(row),
        competitionRate: row.competition_rate ?? null,
        additionalPass: row.additional_pass ?? null,
      })),
    };
  };
}

/** 끝쪽 확률은 과거 사례로 1% 단위까지 가릴 수 없어 묶어서 적는다. */
export function formatProbability(probability: number): string {
  const percent = Math.round(probability * 100);
  return percent >= 95 ? "95% 이상" : percent <= 5 ? "5% 이하" : `${percent}%`;
}

/** 확률 숫자의 글자색. 읽기 쉽게 하는 용도라 단계 이름은 붙이지 않는다. */
export function probabilityColor(probability: number): string {
  const percent = Math.round(probability * 100);
  return percent >= 80 ? "text-blue-700" : percent >= 50 ? "text-emerald-700" : percent >= 20 ? "text-amber-700" : "text-rose-700";
}
