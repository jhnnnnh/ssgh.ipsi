import type { StudentCsatScores } from "@/lib/database.types";
import type { ScoreUniversity } from "@/lib/jeongsi-score";

// 부산·울산·경남 대학의 2027학년도 정시 수능 환산점수(부산대·부경대·동아대는 jeongsi-score.ts).
// 학과 목록은 등록한 모집요강 엑셀과 같은 이름을 쓴다. 산식이 요강에 없는 창신대는 넣지 않았다.

type Part = { label: string; value: number };
type Scores = StudentCsatScores;

export const isScience = (subject: string | null) => /^(물리학|화학|생명과학|지구과학)/.test(subject ?? "");
export const isMathBonus = (s: Scores) => s.math_subject === "미적분" || s.math_subject === "기하";

/** 부동소수 오차로 한 자리 내려가지 않게 아주 작은 값을 더한다. */
const rounder = (digits: number) => (n: number) => Math.round(n * 10 ** digits + 1e-6) / 10 ** digits;
const [round0, round2, round4] = [0, 2, 4].map(rounder);
const cutter = (digits: number) => (n: number) => Math.floor(n * 10 ** digits + 1e-6) / 10 ** digits;
const [cut4, cut5] = [4, 5].map(cutter);

const inquiries = (s: Scores) => [
  { subject: s.inquiry1_subject, standard: s.inquiry1_standard, percentile: s.inquiry1_percentile },
  { subject: s.inquiry2_subject, standard: s.inquiry2_standard, percentile: s.inquiry2_percentile },
];
const topInquiry = (s: Scores, kind: "standard" | "percentile") =>
  Math.max(...inquiries(s).map((i) => i[kind] ?? 0));
const twoScience = (s: Scores) => isScience(s.inquiry1_subject) && isScience(s.inquiry2_subject);

/** 점수가 높은 영역만 남긴다. */
const best = (parts: Part[], count: number) => [...parts].sort((a, b) => b.value - a.value).slice(0, count);
const scale = (parts: Part[], ratio: number) => parts.map((p) => ({ ...p, value: p.value * ratio }));

const medicalOnly = (s: Scores) =>
  isMathBonus(s) && twoScience(s) ? null : "이 모집단위는 수학 미적분·기하와 과학탐구 2과목을 봐야 지원할 수 있어요.";

const ENGLISH_135 = [135, 130, 123, 114, 103, 94, 87, 82, 79];
const ENGLISH_172 = [200, 198, 196, 194, 191, 187, 182, 177, 172];
const KS_ENGLISH = [200, 198, 195, 190, 185, 180, 175, 170, 165];
const DEU_ENGLISH = [139, 131, 123, 115, 107, 99, 91, 83, 75];
const CUP_ENGLISH = [200, 198, 196, 194, 192, 190, 188, 186, 184];

/** 국어·수학·탐구 2과목 표준점수와 영어 등급점수를 그대로 더하는 대학. */
const sumAll = (s: Scores, english: number[]): Part[] => [
  { label: "국어", value: s.korean_standard! },
  { label: "수학", value: s.math_standard! },
  { label: "영어", value: english[s.english_grade! - 1] },
  { label: "탐구", value: s.inquiry1_standard! + s.inquiry2_standard! },
];
/** 탐구는 높은 1과목만 쓰는 대학. */
const sumOne = (s: Scores, english: number[], times = 1): Part[] => [
  { label: "국어", value: s.korean_standard! },
  { label: "수학", value: s.math_standard! },
  { label: "영어", value: english[s.english_grade! - 1] },
  { label: "탐구", value: topInquiry(s, "standard") * times },
];
const mathBonus = (parts: Part[], s: Scores, ratio: number) =>
  isMathBonus(s) ? [...parts, { label: "미적분·기하 가산", value: s.math_standard! * ratio }] : parts;

// ---- 가야대: 백분위를 대학 점수표로 바꾼다 ----
const KAYA_BANDS = [[96, 700], [93, 685], [90, 670], [80, 655], [60, 640], [30, 625], [10, 610], [5, 592.5], [0, 577.5]];
const kayaScore = (percentile: number) => KAYA_BANDS.find(([from]) => percentile >= from)![1];
const kaya = (s: Scores): Part[] => [
  ...best(
    [
      { label: "국어", value: kayaScore(s.korean_percentile!) * 0.4 },
      { label: "수학", value: kayaScore(s.math_percentile!) * 0.4 },
      { label: "영어", value: [280, 274, 268, 262, 256, 250, 244, 237, 231][s.english_grade! - 1] },
    ],
    2,
  ),
  { label: "탐구", value: kayaScore(topInquiry(s, "percentile")) * 0.1 },
  { label: "한국사", value: [70, 69, 68, 66, 65, 64, 62, 61, 60][s.history_grade! - 1] },
];

// ---- 경남대: 백분위 상위 3개 영역 + 기본점수 ----
const KYUNGNAM_ENGLISH = [100, 97, 92, 85, 76, 50, 30, 10, 5];
const KYUNGNAM_ARMY_ENGLISH = [100, 95, 90, 85, 80, 75, 70, 65, 60];
const kyungnam = (s: Scores, english: number[], min: number, max: number): Part[] => [
  ...(min ? [{ label: "기본점수", value: min }] : []),
  ...scale(
    best(
      [
        { label: "국어", value: s.korean_percentile! },
        { label: "수학", value: s.math_percentile! },
        { label: "영어", value: english[s.english_grade! - 1] },
        { label: "탐구", value: topInquiry(s, "percentile") },
      ],
      3,
    ),
    (max - min) / 300,
  ),
];

// ---- 전국 최고점으로 나누는 대학(경상국립대, 울산대 의예과) ----
// 평가원 「2027학년도 수능 영역/과목별 표준점수 도수분포」(2026.12.10.)
const TOP_KOREAN = 139;
const TOP_MATH = 139;
export const TOP_INQUIRY: Record<string, number> = {
  "생활과 윤리": 65, "윤리와 사상": 67, 한국지리: 67, 세계지리: 67, 동아시아사: 69, 세계사: 72, 경제: 68, "정치와 법": 77,
  "사회·문화": 67, 물리학Ⅰ: 69, 화학Ⅰ: 70, 생명과학Ⅰ: 70, 지구과학Ⅰ: 69, 물리학Ⅱ: 70, 화학Ⅱ: 75, 생명과학Ⅱ: 68, 지구과학Ⅱ: 67,
};
const inquiryRatio = (s: Scores) =>
  inquiries(s).reduce((sum, i) => sum + i.standard! / TOP_INQUIRY[i.subject!], 0) / 2;

const GNU_ENGLISH = [100, 98, 96, 94, 92, 90, 88, 86, 84];
/** 배점은 국어·수학·영어·탐구 순서. 과탐 가산은 2과목 모두 과탐이고 Ⅱ가 있을 때만. */
function gnu(s: Scores, [korean, math, english, inquiry]: number[], scienceBonus: boolean): Part[] {
  const explored = cut5(inquiry * inquiryRatio(s));
  const parts = [{ label: "국어", value: cut5((korean * s.korean_standard!) / TOP_KOREAN) }];
  if (math) parts.push({ label: "수학", value: cut5((math * s.math_standard!) / TOP_MATH) });
  parts.push({ label: "영어", value: (GNU_ENGLISH[s.english_grade! - 1] * english) / 100 }, { label: "탐구", value: explored });
  if (scienceBonus && twoScience(s) && inquiries(s).some((i) => i.subject!.endsWith("Ⅱ"))) {
    parts.push({ label: "과탐Ⅱ 가산", value: cut5(explored * 0.05) });
  }
  return parts;
}

// ---- 경성대 약학과 ----
function ksPharmacy(s: Scores): Part[] {
  const [korean, math, english, inquiry] = sumAll(s, KS_ENGLISH);
  const second = inquiries(s).filter((i) => isScience(i.subject) && i.subject!.endsWith("Ⅱ")).length;
  return [
    korean, { ...math, value: math.value * 1.2 }, { ...english, value: english.value * 0.8 }, inquiry,
    ...(second ? [{ label: "과학Ⅱ 가산", value: second * 2 }] : []),
  ];
}

// ---- 고신대 ----
const KOSIN_ENGLISH = [135, 133, 129, 123, 115, 109, 105, 103, 100];
const kosin = (s: Scores, k: number, bonus = false) => {
  const parts = sumOne(s, KOSIN_ENGLISH, 2);
  return scale(bonus ? mathBonus(parts, s, 0.1) : parts, k);
};
const kosinMedical = (s: Scores) =>
  sumAll(s, KOSIN_ENGLISH).map((p) => (p.label === "수학" || p.label === "영어" ? { ...p, value: p.value * 1.5 } : p));

// ---- 창원대: 영역마다 기본점수 60% + 백분위 40% ----
const changwon = (s: Scores, [korean, math, inquiry]: number[]): Part[] => {
  const value = (points: number, percentile: number) => points * (0.6 + (0.4 * percentile) / 100);
  return [
    { label: "국어", value: value(korean, s.korean_percentile!) },
    { label: "수학", value: value(math, s.math_percentile!) },
    { label: "영어", value: 200 - 11 * (s.english_grade! - 1) },
    { label: "탐구", value: value(inquiry, topInquiry(s, "percentile")) },
  ];
};

// ---- 한국해양대: 배점은 국어·수학·영어·탐구 순서. 수학 가산은 미적분만 ----
function kmou(s: Scores, [korean, math, english, inquiry]: number[], calculus: number, science: number): Part[] {
  const explored = ((s.inquiry1_standard! + s.inquiry2_standard!) * inquiry) / 200;
  const parts = [
    { label: "국어", value: (s.korean_standard! * korean) / 200 },
    { label: "수학", value: (s.math_standard! * math) / 200 },
    { label: "영어", value: ([200, 196, 190, 180, 160, 140, 120, 100, 80][s.english_grade! - 1] * english) / 200 },
    { label: "탐구", value: explored },
    { label: "한국사", value: [3, 2.5, 2, 1.5, 1, 0.5, 0, 0, 0][s.history_grade! - 1] },
  ];
  if (calculus && s.math_subject === "미적분") parts.push({ label: "미적분 가산", value: parts[1].value * calculus });
  if (science && twoScience(s)) parts.push({ label: "과탐 2과목 가산", value: explored * science });
  return parts;
}

// ---- 동의대 한의예과: 탐구 백분위 변환표준점수(사회·과학 통합). 백분위 0부터 100까지 ----
const DEU_CONVERTED = [
  30.53, 32.47, 33.5, 34.2, 34.84, 35.29, 35.72, 36.1, 36.45, 36.79, 37.09, 37.41,
  37.7, 37.98, 38.27, 38.55, 38.8, 39.05, 39.31, 39.56, 39.83, 40.11, 40.37, 40.65,
  40.94, 41.25, 41.56, 41.89, 42.19, 42.47, 42.76, 43.05, 43.34, 43.65, 43.98, 44.3,
  44.62, 44.94, 45.25, 45.57, 45.94, 46.31, 46.68, 47.04, 47.4, 47.76, 48.09, 48.44,
  48.8, 49.16, 49.57, 49.93, 50.31, 50.69, 51.07, 51.48, 51.9, 52.3, 52.75, 53.13,
  53.53, 53.9, 54.28, 54.66, 55.01, 55.37, 55.73, 56.08, 56.43, 56.75, 57.1, 57.45,
  57.81, 58.18, 58.52, 58.82, 59.12, 59.39, 59.68, 59.97, 60.27, 60.57, 60.85, 61.18,
  61.5, 61.82, 62.13, 62.44, 62.76, 63.13, 63.53, 63.9, 64.35, 64.82, 65.27, 65.72,
  66.25, 66.78, 67.43, 68.44, 69.24,
];
const deuOriental = (s: Scores): Part[] =>
  sumAll(s, DEU_ENGLISH).map((p) =>
    p.label === "탐구" ? { ...p, value: DEU_CONVERTED[s.inquiry1_percentile!] + DEU_CONVERTED[s.inquiry2_percentile!] } : p,
  );

// ---- 부산교대: 영역마다 200점까지 ----
const bnue = (s: Scores) =>
  sumAll(s, [200, 190, 176, 152, 118, 78, 44, 20, 0]).map((p) =>
    p.label === "영어" ? p : { ...p, value: Math.min(200, p.value * 1.25) },
  );

// ---- 부산외대: 제2외국어/한문이 탐구 1과목을 대신할 수 있다 ----
const BUFS_LANGUAGE = [68, 65, 62, 57, 52, 47, 44, 41, 40];
function bufs(s: Scores): Part[] {
  const language = s.second_language_grade ? BUFS_LANGUAGE[s.second_language_grade - 1] : 0;
  const [first, second] = [s.inquiry1_standard!, s.inquiry2_standard!, language].sort((a, b) => b - a);
  return sumAll(s, ENGLISH_135).map((p) => (p.label === "탐구" ? { ...p, value: first + second } : p));
}

// ---- 영산대 ----
const youngsan = (s: Scores, count: number, ratio: number) =>
  scale(
    [...best(sumOne(s, ENGLISH_135, 2), count), { label: "한국사", value: [2, 2, 1.5, 1.5, 1, 1, 0.6, 0.6, 0.2][s.history_grade! - 1] }],
    ratio,
  );

// ---- 울산대 ----
const ULSAN_ENGLISH = [100, 98, 96, 93, 90, 85, 80, 70, 60];
const ULSAN_HISTORY = [100, 100, 100, 100, 90, 80, 70, 60, 50];
/** 국어·수학 비율(10%). 가산점은 백분위에 더하고, 가산까지 한 만점(base)으로 나눈다. */
function ulsan(s: Scores, [korean, math]: number[], mathRatio: number, scienceRatio: number, base: number): Part[] {
  const explored = Math.max(...inquiries(s).map((i) => (i.percentile ?? 0) * (isScience(i.subject) ? 1 + scienceRatio : 1)));
  return scale(
    [
      { label: "국어", value: s.korean_percentile! * korean },
      { label: "수학", value: s.math_percentile! * math * (isMathBonus(s) ? 1 + mathRatio : 1) },
      { label: "영어", value: ULSAN_ENGLISH[s.english_grade! - 1] * 1.9 },
      { label: "탐구", value: explored * 3 },
      { label: "한국사", value: ULSAN_HISTORY[s.history_grade! - 1] * 0.1 },
    ],
    100 / base,
  );
}
const ulsanMedical = (s: Scores): Part[] => [
  { label: "국어", value: (200 * s.korean_standard!) / TOP_KOREAN },
  { label: "수학", value: (300 * s.math_standard!) / TOP_MATH },
  { label: "영어", value: ULSAN_ENGLISH[s.english_grade! - 1] * 1.9 },
  { label: "탐구", value: 300 * inquiryRatio(s) },
  { label: "한국사", value: ULSAN_HISTORY[s.history_grade! - 1] * 0.1 },
];

// ---- 진주교대 ----
const cue = (s: Scores): Part[] => [
  { label: "국어", value: s.korean_percentile! * 2 },
  { label: "수학", value: s.math_percentile! * 2 },
  { label: "영어", value: [200, 194, 188, 160, 140, 100, 60, 20, 0][s.english_grade! - 1] },
  { label: "탐구", value: s.inquiry1_percentile! + s.inquiry2_percentile! },
];

export const MORE_UNIVERSITIES: ScoreUniversity[] = [
  {
    name: "가야대",
    source: "가야대 2027학년도 정시모집요강(2026.9.1. 기준)",
    url: "https://ipsi.kaya.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: round2,
    programs: [
      {
        label: "전체 모집단위",
        max: 700,
        percentile: true,
        oneInquiry: true,
        partial: "학생부(300점)가 따로 더해져서, 이 점수는 수능 부분만이에요.",
        calc: kaya,
        units: [
          "특수교육과", "방사선학과", "간호학과", "물리치료학과", "스포츠재활복지학과", "사회복지상담학과", "치유웰니스학과", "자유전공학부",
        ],
      },
    ],
    unsupported: [],
  },
  {
    name: "경남대",
    source: "경남대 2027학년도 정시모집요강(2026.11.24. 기준)",
    url: "https://ipsi.kyungnam.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: round2,
    programs: [
      {
        label: "나·다군 일반전형",
        max: 1000,
        percentile: true,
        oneInquiry: true,
        calc: (s) => kyungnam(s, KYUNGNAM_ENGLISH, 800, 1000),
        units: [
          "심리학과", "제약공학과", "간호학과", "작업치료학과", "응급구조학과", "외식조리학과", "교육학과", "유아교육과", "국어교육과", "영어교육과", "무역물류학과", "경영학부", "법학과", "행정학과", "스마트기계융합공학전공", "기계공학부 스마트기계융합공학전공", "인공지능학과", "미래자동차학과", "게임학과", "디지털공연영상학과", "사회복지학과", "문화유산복원예술학과", "식품영양학과", "스포츠과학부스포츠재활학전공", "물리치료학과", "보건의료정보학과", "일어교육과", "가정교육과", "수학교육과", "여행항공관광학과", "디지털마케팅학과", "경찰학부", "미디어영상학과", "경호보안학과", "기계공학부", "전기공학과", "건축학부", "소방안전공학과", "컴퓨터공학부", "자유전공학부",
        ],
      },
      {
        label: "군사학과",
        max: 700,
        percentile: true,
        oneInquiry: true,
        partial: "2단계에서 면접과 체력검정이 더해져서, 이 점수는 수능 부분만이에요.",
        calc: (s) => kyungnam(s, KYUNGNAM_ARMY_ENGLISH, 0, 700),
        units: [
          "군사학과",
        ],
      },
    ],
    unsupported: ["체육교육과", "웹툰・디자인학과", "미술교육과", "음악교육과"],
  },
  {
    name: "경상국립대",
    usesTopScore: true,
    source: "경상국립대 2027학년도 정시모집요강(2026.11.26. 기준)과 평가원 표준점수 최고점(2026.12.10.)",
    url: "https://www.gnu.ac.kr/new",
    checked: "대학 공식 계산기의 계산 방식과 같아요.",
    finish: round2,
    programs: [
      {
        label: "인문·광역계열",
        max: 1000,
        calc: (s) => gnu(s, [300, 250, 200, 250], false),
        units: [
          "국어국문학과", "독어독문학과", "러시아학과", "불어불문학과", "사학과", "영어영문학부", "중어중문학과", "철학과", "한문학과", "경제학부", "사회복지학부", "사회학과", "심리학과", "정치외교학과", "행정학과", "아동가족학과", "미디어커뮤니케이션학과", "경영학부", "경영정보학과", "국제통상학과", "회계세무학부", "스마트유통물류학과", "식품자원경제학과", "법학부", "교육학과", "국어교육과", "역사교육과", "영어교육과", "유아교육과", "윤리교육과", "일반사회교육과", "일어교육과", "지리교육과", "해양수산경영학과", "자율전공학부",
        ],
      },
      {
        label: "자연계열",
        max: 1000,
        calc: (s) => gnu(s, [250, 300, 200, 250], true),
        units: [
          "생명과학부", "수학물리학부", "식품영양학과", "의류학과", "정보통계학과", "지질과학과", "화학과", "항노화신소재과학과", "제약공학과", "건축공학부", "도시공학과", "토목공학과", "신소재공학부 고분자공학전공", "신소재공학부 금속재료공학전공", "신소재공학부 세라믹공학전공", "산업시스템공학부", "건축학과", "화학공학과", "기계융합공학과", "미래자동차공학과", "에너지시스템공학과", "건설시스템공학과", "환경공학과", "인테리어재료공학과", "조경학과", "AI컴퓨터공학부", "반도체공학과", "전기공학과", "전자공학부", "제어로봇공학과", "메카트로닉스공학부", "항공우주공학부", "기계공학부", "환경산림과학부", "환경재료과학과", "농학과", "스마트농산업학과", "원예과학부", "식품공학부", "환경생명화학과", "식물의학과", "동물생명융합학부", "축산과학부", "생물산업기계공학과", "지역시스템공학과", "물리교육과", "생물교육과", "수학교육과", "화학교육과", "간호학과", "해양경찰시스템학과", "해양생명과학과", "기계시스템공학과", "스마트에너지기계공학과", "조선해양공학과", "해양토목공학과", "해양환경공학과", "해양식품공학·수산생명의학부",
        ],
      },
      {
        label: "수의예과·의예과·약학과",
        max: 1000,
        usesMathSubject: true,
        warn: medicalOnly,
        calc: (s) => gnu(s, [250, 300, 200, 250], true),
        units: [
          "수의예과", "의예과", "약학과",
        ],
      },
      {
        label: "예체능계열(수학 미반영)",
        max: 1000,
        noMath: true,
        calc: (s) => gnu(s, [400, 0, 300, 300], false),
        units: [
          "스포츠헬스케어학과", "민속예술무용학과", "디자인비즈니스학과", "미술교육과", "음악교육과", "체육교육과",
        ],
      },
    ],
    unsupported: ["산업경영학과", "미래산업융합학과"],
  },
  {
    name: "경성대",
    source: "경성대 2027학년도 정시모집요강(2026.10.8. 기준)",
    url: "https://ipsi.ks.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: round2,
    programs: [
      {
        label: "일반학과",
        max: 800,
        calc: (s) => sumAll(s, KS_ENGLISH),
        units: [
          "인문문화학부", "유아교육과", "윤리교육과", "심리학과", "법학과", "미디어커뮤니케이션학과", "사회복지학과", "글로컬문화학부", "문헌정보학과", "경찰행정학과", "광고홍보학과", "영어영문학과", "중국학과", "경제금융물류학부", "회계학과", "호텔관광경영학전공", "외식서비스경영학전공", "경영학과", "국제무역통상학과", "빅데이터응용통계학과", "기계자동차공학과", "환경공학과", "건축학과", "실내건축학과", "전자공학과", "화학공학과", "도시계획학과", "산업경영공학과", "전기공학과", "컴퓨터공학과", "소프트웨어학과", "메카트로닉스공학과", "토목공학과", "정보통신공학과", "신소재에너지공학과", "영화전공", "영상애니메이션학부", "미디어콘텐츠학과", "패션디자인학과", "간호학과", "동물보건생명과학과", "화장품학과", "물리치료학과", "식품영양학과", "스마트바이오학과", "식품생명공학과", "제약공학과", "AI미디어학과", "AI수리학과",
        ],
      },
      {
        label: "약학과",
        max: 800,
        usesMathSubject: true,
        warn: medicalOnly,
        calc: ksPharmacy,
        units: [
          "약학과",
        ],
      },
      {
        label: "사진학과·MEGA학부(상위 2개 영역)",
        max: 400,
        calc: (s) => best(sumAll(s, KS_ENGLISH), 2),
        units: [
          "사진학과", "MEGA학부",
        ],
      },
    ],
    unsupported: ["음악학과", "스포츠건강학과", "현대미술학과", "금속공예디자인전공", "도자공예전공", "가구디자인전공", "텍스타일디자인전공", "시각디자인학과", "산업디자인학과", "연극전공", "뮤지컬전공"],
  },
  {
    name: "고신대",
    source: "고신대 2027학년도 정시모집요강(2026.10.13. 기준)",
    url: "https://enter.kosin.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: cut4,
    programs: [
      {
        label: "의예과",
        max: 1000,
        usesMathSubject: true,
        warn: medicalOnly,
        calc: kosinMedical,
        units: [
          "의예과",
        ],
      },
      {
        label: "간호학과",
        max: 1000,
        oneInquiry: true,
        usesMathSubject: true,
        calc: (s) => kosin(s, 5 / 4, true),
        units: [
          "간호학과",
        ],
      },
      {
        label: "작업치료·의료경영·식품영양학과",
        max: 1000,
        oneInquiry: true,
        calc: (s) => kosin(s, 5 / 4),
        units: [
          "작업치료학과", "의료경영학과", "식품영양학과",
        ],
      },
      {
        label: "유아교육과·기독교교육과",
        max: 900,
        oneInquiry: true,
        partial: "인적성평가(10%)가 따로 더해져서, 이 점수는 수능 부분만이에요.",
        calc: (s) => kosin(s, 9 / 8),
        units: [
          "유아교육과", "기독교교육과",
        ],
      },
      {
        label: "나군 일반학과",
        max: 600,
        oneInquiry: true,
        partial: "학생부(40%)가 따로 더해져서, 이 점수는 수능 부분만이에요.",
        calc: (s) => kosin(s, 3 / 4),
        units: [
          "재활치료학과", "언어청각치료학과", "응급구조학과", "바이오과학수사학과", "사회복지학과", "미디어영상마케팅학과", "시각디자인학과", "음악콘텐츠학과", "자율전공학부", "한국어교육학과", "기독교상담학과", "성경학과",
        ],
      },
      {
        label: "신학과",
        max: 540,
        oneInquiry: true,
        partial: "학생부(36%)와 교리문답(10%)이 따로 더해져서, 이 점수는 수능 부분만이에요.",
        calc: (s) => kosin(s, 27 / 40),
        units: [
          "신학과",
        ],
      },
    ],
    unsupported: ["태권도학과"],
  },
  {
    name: "창원대",
    source: "국립창원대 2027학년도 정시모집요강(2026.11.12. 기준)",
    url: "https://ipsi.changwon.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: round2,
    programs: [
      {
        label: "인문사회계열",
        max: 1000,
        percentile: true,
        oneInquiry: true,
        calc: (s) => changwon(s, [300, 250, 250]),
        units: [
          "글로벌문화산업학과", "글로벌인재개발학과", "국어국문학과", "영어영문학과", "독어독문학과", "불어불문학과", "일어일문학과", "사학과", "철학과", "특수교육과", "유아교육과", "인문계열자율전공학부", "법학과", "행정학과", "국제관계학과", "중국학과", "사회학과", "미디어커뮤니케이션학과", "사회복지학과", "사회계열자율전공학부", "글로벌비즈니스학부", "국제무역학과", "경영학과", "회계학과", "세무학과", "경영계열자율전공학부", "기술경영공학과",
        ],
      },
      {
        label: "자연계열",
        max: 1000,
        percentile: true,
        oneInquiry: true,
        calc: (s) => changwon(s, [250, 300, 250]),
        units: [
          "통계학과", "의류학과", "식품영양학과", "간호학과", "수학과", "화학과", "자연과학계열자율전공학부", "산업시스템공학과", "스마트오션모빌리티공학과", "환경에너지공학과", "건설시스템공학과", "건축학부 건축학전공", "건축학부 건축공학전공", "컴퓨터공학과", "첨단지능정보공학과", "전자공학과", "재료금속공학과", "첨단소재융합공학과", "공학계열자율전공학부", "반도체물리학과", "미생물생명공학과", "생명보건학과", "문화기술융합학과", "GAST자율전공학부", "지능로봇융합공학과", "AI전기공학과", "인공지능공학과", "인공지능화학공학과", "AI생명과학과", "인공지능디펜스공학과", "인공지능파이낸스학과", "스마트제조융합공학과", "우주항공공학부", "에너지기계공학과", "모빌리티기계공학과", "원자력기계공학과", "기계항공자율전공학부",
        ],
      },
      {
        label: "사림아너스학부(자율전공학부)",
        max: 1000,
        percentile: true,
        oneInquiry: true,
        calc: (s) => changwon(s, [300, 300, 200]),
        units: [
          "사림아너스학부", "사림아너스학부(자율전공학부)",
        ],
      },
    ],
    unsupported: ["메카융합공학과(야)", "자산경영빅데이터학과", "체육학과", "음악과", "미술학과", "산업디자인학과 시각정보디자인", "시각정보디자인", "산업디자인학과 공예디자인", "공예디자인", "산업디자인학과 제품 및 환경디자인", "제품 및 환경디자인", "무용학과"],
  },
  {
    name: "한국해양대",
    source: "국립한국해양대 2027학년도 정시모집요강(2026.9.17. 기준)",
    url: "https://ipsi.kmou.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: round2,
    programs: [
      {
        label: "항해·기관·해사인공지능보안",
        max: 800,
        usesMathSubject: true,
        calc: (s) => kmou(s, [180, 260, 200, 160], 0.1, 0),
        units: [
          "항해융합학부", "기관시스템공학부", "해사인공지능・보안학부",
        ],
      },
      {
        label: "해양경찰학부",
        max: 800,
        calc: (s) => kmou(s, [180, 260, 200, 160], 0, 0),
        units: [
          "해양경찰학부",
        ],
      },
      {
        label: "해양과학기술·공학계열",
        max: 800,
        usesMathSubject: true,
        calc: (s) => kmou(s, [180, 260, 200, 160], 0.2, 0.1),
        units: [
          "조선해양시스템공학부", "해양공학과", "에너지자원공학과", "해양건축공학과", "해양환경학전공", "해양과학융합학부(해양생물공학전공, 수산바이오공학전공)", "해양생물공학전공 수산바이오공학전공", "기계시스템공학전공", "냉동공조공학전공", "전기전자공학전공", "전자정보통신공학전공", "나노반도체공학전공", "전파모빌리티융합공학전공", "데이터사이언스전공", "지능제어시스템공학전공", "컴퓨터공학전공", "물류시스템공학과", "환경공학과", "토목공학과", "첨단소재공학과",
        ],
      },
      {
        label: "인문사회계열",
        max: 800,
        calc: (s) => kmou(s, [260, 180, 200, 160], 0, 0),
        units: [
          "해운경영학부", "해사법학부", "국제무역경제학부", "국제관계학과", "해양행정학과", "해양영어영문학과", "동아시아학과", "인문사회자율전공학부",
        ],
      },
    ],
    unsupported: ["해양스포츠과학과"],
  },
  {
    name: "동명대",
    source: "동명대 2027학년도 정시모집요강(2026.10.14. 기준)",
    url: "https://iphak.tu.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: cut4,
    programs: [
      {
        label: "일반전형",
        max: 635,
        oneInquiry: true,
        calc: (s) => sumOne(s, ENGLISH_135),
        units: [
          "간호학과", "작업치료학과", "응급구조학과", "언어치료청각재활학과", "스포츠재활학과", "상담・임상심리학과", "사회복지학과", "유아교육과", "뷰티케어학과", "헤어디자인학과", "메이크업디자인학과", "문화콘텐츠학과", "미디어커뮤니케이션학과", "엔터테인먼트·뮤직학과", "반려동물보건학과", "반려동물케어학부", "식품조리학부", "건축학과(4년,5년)", "건축학과", "실내건축학과", "게임학부", "항만물류시스템학과", "해양IT공학과", "전기제어학과", "냉동공조공학과", "미래자동차학과", "건축공학과", "경영학부", "군사학과", "해양방위산업공학과", "K-sports태권도학과", "스포츠융합학과",
        ],
      },
    ],
    unsupported: ["문화예술학부", "복지경영학과", "뷰티산업학과", "한국어교육다문화학과", "창업학과", "한국문화학과"],
  },
  {
    name: "동서대",
    source: "동서대 2027학년도 정시모집요강(2026.9.17. 기준)",
    url: "https://ipsi.dongseo.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: round0,
    programs: [
      {
        label: "일반전형",
        max: 1000,
        oneInquiry: true,
        calc: (s) => scale(sumOne(s, ENGLISH_172, 2), 10 / 8),
        units: [
          "계열1(영화·뮤지컬·연기)", "계열2(방송영상·광고홍보)", "계열4(건축)", "계열5(디자인·패션)", "컴퓨터공학부", "스마트모빌리티학부", "디지털금융학과", "건축공학과", "글로벌관광대학", "캠퍼스아시아학과", "임상병리학과", "간호학과", "치위생학과", "방사선학과", "작업치료학과", "식품영양학과", "보건행정학과", "경영학부", "국제통상물류학부", "사회복지학과", "상담심리학과", "경찰학과", "자유전공학부",
        ],
      },
    ],
    unsupported: ["계열3(게임·애니메이션·웹툰)", "운동처방학과", "체육학과", "미래커리어대학"],
  },
  {
    name: "동의대",
    source: "동의대 2027학년도 정시모집요강(2026.10.14. 수정)과 한의예과 변환표준점수 공고(2026.12.11.)",
    url: "https://ipsi.deu.ac.kr",
    checked: "일반학과는 요강에 실린 계산 예시와 결과가 같아요. 한의예과는 예시가 없어 공고된 변환표준점수로 산식 그대로 계산했어요.",
    finish: round2,
    programs: [
      {
        label: "인문사회·상경·예술디자인체육·자유전공",
        max: 800,
        calc: (s) => sumAll(s, DEU_ENGLISH),
        units: [
          "중어중국학과", "영어영문학과", "문헌정보학과", "광고홍보학과", "행정학과", "사회복지학과", "디지털콘텐츠학과", "스마트항만물류학과", "창업투자경영학과", "호텔・컨벤션경영학과", "외식경영학과", "디자인조형학과", "레저스포츠학과", "태권도학과", "영화학과", "K-뷰티학과", "인문사회과학대학자유전공학부", "일본학과", "심리학과", "아동학과", "유아교육과", "미디어커뮤니케이션학과", "경찰행정학과", "소방방재행정학과", "상경대학자유전공학부", "금융경영학과", "재무부동산학과", "유통물류학과", "회계학과", "국제관광경영학과", "패션디자인학과", "체육학과", "자유전공", "국어국문학과", "평생교육상담학과", "법학과", "무역학과", "경영학과", "경영정보학과",
        ],
      },
      {
        label: "의료보건생활·공과·소프트웨어융합",
        max: 800,
        usesMathSubject: true,
        calc: (s) => mathBonus(sumAll(s, DEU_ENGLISH), s, 0.1),
        units: [
          "물리치료학과", "응급구조학과", "기계공학과", "로봇공학과", "신소재공학과", "건축학과(5년제)", "건축공학과", "바이오의약학과", "전자공학과", "간호학과", "임상병리학과", "치위생학과", "방사선학과", "의료경영학과", "식품영양학과", "공과대학자유전공학부", "자동차공학과", "토목공학과", "환경공학과", "화학공학과", "전기공학과", "첨단에너지공학과", "조선해양공학과", "도시공학과", "화장품공학과", "의생명공학과", "식품공학과", "산업경영빅데이터공학과", "소프트웨어융합대학",
        ],
      },
      {
        label: "한의예과",
        max: 800,
        inquiryPercentile: true,
        calc: deuOriental,
        units: [
          "한의예과",
        ],
      },
    ],
    unsupported: ["경기지도학과"],
  },
  {
    name: "부산가톨릭대",
    source: "부산가톨릭대 2027학년도 정시모집요강(2026.11.23. 기준)",
    url: "https://ipsi.cup.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: round2,
    programs: [
      {
        label: "전체 모집단위",
        max: 800,
        calc: (s) => sumAll(s, CUP_ENGLISH),
        units: [
          "간호학과", "임상병리학과", "물리치료학과", "방사선학과", "치기공학과", "병원경영학과", "언어청각치료학과", "산업안전보건학과", "소방방재학과", "컴퓨터정보공학과", "유통마케팅학과", "사회복지학과", "상담심리학과", "자율전공학부",
        ],
      },
    ],
    unsupported: [],
  },
  {
    name: "부산교대",
    source: "부산대 2027학년도 정시모집요강(연제캠퍼스, 2026.10.2. 수정)",
    url: "https://go.pusan.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: round4,
    programs: [
      {
        label: "초등교육학부",
        max: 800,
        partial: "면접(200점)이 따로 더해져서, 이 점수는 수능 부분만이에요.",
        calc: bnue,
        units: [
          "초등교육학부",
        ],
      },
    ],
    unsupported: [],
  },
  {
    name: "부산외대",
    source: "부산외대 2027학년도 정시모집요강(2026.10.6. 기준)",
    url: "https://enter.bufs.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: round2,
    programs: [
      {
        label: "전체 모집단위",
        max: 735,
        calc: bufs,
        units: [
          "통합모집(자유전공)", "사회체육전공(자유전공)", "사회체육전공", "스포츠재활전공(자유전공)", "스포츠재활전공", "항공서비스전공(자유전공)", "항공서비스전공",
        ],
      },
    ],
    unsupported: [],
  },
  {
    name: "신라대",
    source: "신라대 2027학년도 정시모집요강(2026.11.4. 기준)",
    url: "https://ipsi.silla.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: round2,
    programs: [
      {
        label: "일반학생전형",
        max: 1000,
        oneInquiry: true,
        calc: (s) => scale(sumOne(s, ENGLISH_172, 2), 1.25),
        units: [
          "항공운항학과", "항공정비학과", "항공서비스학과", "항공교통물류학부", "교육학과", "유아교육과", "국어교육과", "일어교육과", "영어교육과", "역사교육과", "수학교육과", "컴퓨터교육과", "사회복지학과", "상담치료학과", "응급구조학과", "간호학과", "물리치료학과", "치위생학과", "반려동물학부", "외식조리학부", "경찰행정학과", "소방안전학과", "AI로봇학과", "미디어문예창작학과", "문화콘텐츠학과", "문헌정보학과", "일본어일본학과", "경영학과", "호텔관광학과", "미디어커뮤니케이션학부", "패션디자인학과", "뷰티케어학과", "실내건축디자인학과", "건축학과", "건축학과(4년제,5년제)", "자율전공학부",
        ],
      },
    ],
    unsupported: ["체육학부", "게임콘텐츠디자인학과", "웹툰학과", "미래융합학과", "사회복지상담학과"],
  },
  {
    name: "영산대",
    source: "영산대 2027학년도 정시모집요강(2026.9.17. 기준)",
    url: "https://ipsi.ysu.ac.kr",
    checked: "요강에 실린 계산 예시와 결과가 같아요.",
    finish: round2,
    programs: [
      {
        label: "인문사회·자연공학계열",
        max: 700,
        oneInquiry: true,
        partial: "학생부(300점)가 따로 더해져서, 이 점수는 수능 부분만이에요.",
        calc: (s) => youngsan(s, 4, 700 / 735),
        units: [
          "호텔관광학과", "항공관광학과", "조리예술학부(K-Food조리전공)", "조리예술학부(동양조리전공)", "조리예술학부(서양조리전공)", "Bakery&Beverage학과", "법행정학부(경찰행정전공)", "AI공학과", "스마트건설교통공학과", "간호학과", "물리치료학과", "치위생학과", "상담심리학과", "자기설계전공학부",
        ],
      },
      {
        label: "예·체능계열(상위 3개 영역)",
        max: 700,
        oneInquiry: true,
        partial: "학생부(300점)가 따로 더해져서, 이 점수는 수능 부분만이에요.",
        calc: (s) => youngsan(s, 3, 7 / 6),
        units: [
          "레저스포츠관광학과", "미용예술학과", "K-공연방송미디어학과", "게임콘텐츠학과", "만화애니메이션학과", "태권도학과", "동양무예학과",
        ],
      },
    ],
    unsupported: ["인테리어·도예디자인학과", "웹툰학과", "부동산학과", "사회복지학과", "헬스케어학과", "아동·가족상담학과", "실버재활학과", "미용건강관리학과", "인문문화융합학과", "노인복지상담학과", "융합전공학부", "사회복지정보학과", "동양상담복지학과", "한국어문화교육학과"],
  },
  {
    name: "울산대",
    source: "울산대 2027학년도 정시모집요강(2026.9.30. 기준)과 평가원 표준점수 최고점(2026.12.10.)",
    url: "https://iphak.ulsan.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: round2,
    programs: [
      {
        label: "인문사회·디자인계열",
        max: 1000,
        percentile: true,
        oneInquiry: true,
        calc: (s) => ulsan(s, [3, 2], 0, 0, 100),
        units: [
          "디자인융합학부", "공공인재학부", "경영경제융합학부", "글로벌인문학부",
        ],
      },
      {
        label: "자연공학계열·자율전공학부",
        max: 1000,
        percentile: true,
        oneInquiry: true,
        usesMathSubject: true,
        calc: (s) => ulsan(s, [2, 3], 0.2, 0.1, 109),
        units: [
          "자율전공학부", "미래모빌리티공학부", "에너지화학공학부", "신소재·반도체융합학부", "전기전자융합학부", "ICT융합학부", "바이오메디컬헬스학부", "건축・도시환경학부",
        ],
      },
      {
        label: "간호학과",
        max: 1000,
        percentile: true,
        oneInquiry: true,
        usesMathSubject: true,
        calc: (s) => ulsan(s, [2, 3], 0.2, 0, 106),
        units: [
          "간호학과",
        ],
      },
      {
        label: "의예과",
        max: 1000,
        usesMathSubject: true,
        warn: medicalOnly,
        usesTopScore: true,
        calc: ulsanMedical,
        units: [
          "의예과",
        ],
      },
    ],
    unsupported: ["스포츠과학부", "예술학부(음악)", "예술학부(미술)"],
  },
  {
    name: "인제대",
    source: "인제대 2027학년도 정시모집요강(2026.9.28. 기준)",
    url: "https://iphak.inje.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: round2,
    programs: [
      {
        label: "일반학과",
        max: 735,
        calc: (s) => sumAll(s, ENGLISH_135),
        units: [
          "혁신신약・제약공학계열", "간호학과", "물리치료학과", "반려동물보건학과", "방사선학과", "작업치료학과", "의생명보건・의료공학계열", "유아교육과", "특수교육과", "사회과학계열", "경영계열", "자유전공학부", "미디어・콘텐츠계열", "공학・건축계열", "컴퓨터・AI・게임・스마트물류계열", "임상병리학과",
        ],
      },
      {
        label: "의예과·약학과",
        max: 735,
        usesMathSubject: true,
        warn: medicalOnly,
        calc: (s) => sumAll(s, ENGLISH_135),
        units: [
          "의예과", "약학과",
        ],
      },
      {
        label: "스포츠산업·재활전공(상위 3개 영역)",
        max: null,
        calc: (s) => best(sumAll(s, ENGLISH_135), 3),
        units: [
          "스포츠헬스케어학부 스포츠산업・재활전공",
        ],
      },
    ],
    unsupported: ["글로컬리더스학부", "글로컬리더스학부[이공계열]", "스포츠헬스케어학부 경기지도전공", "융합기술공학과", "웹툰영상학과", "음악학과"],
  },
  {
    name: "진주교대",
    source: "진주교대 2027학년도 정시모집요강(2026.9.17. 기준)",
    url: "https://www.cue.ac.kr",
    checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
    finish: round2,
    programs: [
      {
        label: "초등교육과",
        max: 800,
        percentile: true,
        calc: cue,
        units: [
          "초등교육과",
        ],
      },
    ],
    unsupported: [],
  },
];
