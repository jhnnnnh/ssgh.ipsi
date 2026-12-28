import { CSAT_ROWS, fieldKey } from "@/lib/csat-scores";
import { MORE_UNIVERSITIES, isMathBonus, isScience } from "@/lib/jeongsi-score-universities";
import type { RecentResultYear, StudentCsatScores } from "@/lib/database.types";

// 2027학년도 정시 수능 환산점수. 대학이 공개한 모집요강의 산식만 옮겼고, 요강에 없는 규칙은 만들지 않는다.
// 해마다 요강이 바뀌므로 다음 학년도에는 YEAR와 아래 표를 새 요강으로 바꿔야 한다.
export const JEONGSI_SCORE_YEAR = 2027;

type Part = { label: string; value: number };
type Scores = StudentCsatScores;

export type ScoreProgram = {
  /** 모집단위를 목록에서 못 찾았을 때 직접 고르는 이름. */
  label: string;
  /** 만점. 대학이 밝히지 않았으면 null. */
  max: number | null;
  units: string[];
  calc: (s: Scores) => Part[];
  /** 수학 선택과목이 가산점을 정하는 계열인지. */
  usesMathSubject?: boolean;
  /** 탐구 2과목 중 과학탐구가 1과목 이상 필요한 모집단위인지. */
  needsScience?: boolean;
  /** 국어·수학·탐구를 표준점수 대신 백분위로 계산하는지. */
  percentile?: boolean;
  /** 탐구만 백분위로 계산하는지(변환표준점수). */
  inquiryPercentile?: boolean;
  /** 탐구를 1과목만 봐도 계산되는지. */
  oneInquiry?: boolean;
  /** 수학을 반영하지 않는지. */
  noMath?: boolean;
  /** 산식에 그해 국어·수학 최고점이 들어가는지. 지난 해 점수로 바꿀 때 쓴다. */
  usesTopScore?: boolean;
  /** 지원 조건이 맞지 않으면 알릴 말. */
  warn?: (s: Scores) => string | null;
  /** 수능 말고 더 반영되는 것이 있어 이 점수만으로는 입결과 비교할 수 없는 경우. */
  partial?: string;
};

export type ScoreUniversity = {
  name: string;
  source: string;
  url: string;
  /** 무엇으로 대조했는지 화면에 그대로 보여준다. */
  checked: string;
  usesPercentile?: boolean;
  usesTopScore?: boolean;
  /** 대학이 정한 총점의 소수점 처리와 상한. */
  finish: (sum: number) => number;
  programs: ScoreProgram[];
  /** 실기 등이 함께 반영돼 계산하지 않는 모집단위. */
  unsupported: string[];
};

/** 부동소수 오차로 한 자리 내려가지 않게 아주 작은 값을 더한 뒤 버린다. */
const cut4 = (n: number) => Math.floor(n * 10000 + 1e-6) / 10000;
const list = (text: string) => text.split(",").map((t) => t.trim());

// ---- 부산대 ----
// 2027학년도 정시 탐구 변환표준점수(사회·과학 통합). 백분위 0부터 100까지.
const PNU_CONVERTED = [
  30.647, 32.4705, 33.5, 34.196, 34.8431, 35.2941, 35.7156, 36.0999, 36.4499, 36.7872,
  37.0921, 37.4088, 37.7009, 37.9803, 38.2696, 38.5509, 38.7999, 39.0519, 39.3107, 39.5613,
  39.8344, 40.1075, 40.3679, 40.6537, 40.9396, 41.245, 41.5568, 41.8882, 42.1901, 42.4745,
  42.7617, 43.049, 43.3392, 43.649, 43.9784, 44.3029, 44.6186, 44.9392, 45.245, 45.5705,
  45.9401, 46.3097, 46.6843, 47.044, 47.4019, 47.7597, 48.0931, 48.4411, 48.8039, 49.1568,
  49.5705, 49.9254, 50.3146, 50.6911, 51.0725, 51.4813, 51.895, 52.299, 52.745, 53.1323,
  53.5343, 53.899, 54.2784, 54.6627, 55.0078, 55.3725, 55.7254, 56.0784, 56.4264, 56.7499,
  57.095, 57.4499, 57.8068, 58.1784, 58.5156, 58.8215, 59.1176, 59.3921, 59.6813, 59.9725,
  60.2735, 60.5666, 60.8499, 61.1823, 61.498, 61.8186, 62.1323, 62.4362, 62.7646, 63.1323,
  63.5294, 63.897, 64.3529, 64.8186, 65.2686, 65.7235, 66.247, 66.7803, 67.4313, 68.4411,
  69.2352,
];
const PNU_ENGLISH = [200, 198, 195, 190, 185, 180, 175, 170, 165];
const PNU_HISTORY = [10, 10, 10, 10, 9.8, 9.6, 9.4, 9.2, 9];

/** 배점은 국어·수학·영어·탐구 순서. converted를 넘기면 그 표를 쓴다(요강 예시 대조용). */
export function pnuParts(
  s: Scores,
  [korean, math, english, inquiry]: number[],
  scienceBonus: boolean,
  converted: number[] = PNU_CONVERTED,
): Part[] {
  const first = converted[s.inquiry1_percentile!];
  const second = converted[s.inquiry2_percentile!];
  const parts = [
    { label: "국어", value: cut4((s.korean_standard! * korean) / 200) },
    { label: "수학", value: cut4((s.math_standard! * math) / 200) },
    { label: "영어", value: cut4((PNU_ENGLISH[s.english_grade! - 1] * english) / 200) },
    { label: "탐구", value: cut4(((first + second) * inquiry) / 200) },
    { label: "한국사", value: PNU_HISTORY[s.history_grade! - 1] },
  ];
  if (scienceBonus && isScience(s.inquiry1_subject) && isScience(s.inquiry2_subject)) {
    parts.push({ label: "과탐 2과목 가산", value: cut4(cut4(first * 0.05) + cut4(second * 0.05)) });
  }
  return parts;
}

const PNU: ScoreUniversity = {
  name: "부산대",
  source: "부산대 2027학년도 정시모집요강(2026.10.2. 수정)과 탐구 변환표준점수 공고(2026.12.21.)",
  url: "https://go.pusan.ac.kr",
  checked: "요강에 실린 계산 예시 4개와 결과가 같아요.",
  usesPercentile: true,
  finish: (sum) => Math.min(1000, cut4(sum)),
  programs: [
    {
      label: "인문·사회계열, 인문/자연계열",
      max: 1000,
      calc: (s) => pnuParts(s, [300, 250, 200, 250], false),
      units: list(
        "국어국문학과,중어중문학과,일어일문학과,영어영문학과,불어불문학과,독어독문학과,노어노문학과,한문학과,언어정보학과,사학과,철학과,고고학과,행정학과,정치외교학과,사회복지학과,사회학과,심리학과,문헌정보학과,미디어커뮤니케이션학과,국어교육과,영어교육과,교육학과,유아교육과,특수교육과,일반사회교육과,역사교육과,지리교육과,윤리교육과,체육교육과,무역학부,경제학부,국제학부,관광컨벤션학과,공공정책학부,경영학과,의류학과,실내환경디자인학과,아동가족학과,예술문화영상학과,식품자원경제학과",
      ),
    },
    {
      label: "광역계열 자유전공학부",
      max: 1000,
      calc: (s) => pnuParts(s, [300, 300, 200, 200], false),
      units: ["자유전공학부"],
    },
    {
      label: "자연계열(과학탐구 1과목 이상 필수)",
      max: 1000,
      needsScience: true,
      calc: (s) => pnuParts(s, [200, 300, 200, 300], true),
      units: list(
        "수학과,물리학과,화학과,생명과학과,미생물학과,분자생물학과,지질환경과학과,해양학과,대기환경과학과,기계공학부,고분자공학과,유기소재시스템공학과,화공생명공학과,환경공학과,재료공학부,전기전자공학부,건축공학과,사회기반시스템공학과,항공우주공학과,조선·해양공학과,X-모빌리티융합학부,첨단소재자율전공,바이오메디컬공학과,스마트가전공학과,수학교육과,물리교육과,화학교육과,생물교육과,지구과학교육과,식품영양학과,간호학과,원예생명과학과,식품공학과,생명환경화학과,바이오소재과학과,첨단융합학부,응용생명융합학부,AI컴퓨터공학부,데이터사이언스학부",
      ),
    },
    {
      label: "자연계열(탐구 과목 제한 없음: 건축·조경·산업·통계·약학 등)",
      max: 1000,
      calc: (s) => pnuParts(s, [200, 300, 200, 300], true),
      units: list(
        "건축학과,미래도시건축환경융합전공,바이오산업기계공학과,IT응용공학과,바이오환경에너지학과,조경학과,산업공학부,통계학과,AX융합학부,약학부,한의학전문대학원 학·석사통합과정,한의학과",
      ),
    },
    {
      label: "도시공학과",
      max: 1000,
      calc: (s) => pnuParts(s, [200, 300, 200, 300], false),
      units: ["도시공학과"],
    },
    {
      label: "의예과·치의예과",
      max: 800,
      partial: "학업충실도평가(200점)가 따로 더해져서, 이 점수는 수능 부분만이에요.",
      calc: (s) => pnuParts(s, [160, 240, 160, 240], true),
      units: ["의예과", "치의예과"],
    },
  ],
  unsupported: list("스포츠과학과,음악학과,한국음악학과,미술학과,조형학과,디자인학과,무용학과"),
};

// ---- 부경대 ----
const PKNU_ENGLISH = [200, 194, 186, 176, 164, 152, 140, 128, 128];
const PKNU_HISTORY = [10, 10, 10, 10, 9.8, 9.6, 9.4, 0, 0];

/** 배점은 국어·수학·영어·탐구 순서. mathBonus가 null이면 가산점이 없는 계열이다. */
export function pknuParts(
  s: Scores,
  [korean, math, english, inquiry]: number[],
  mathBonus: number | null,
): Part[] {
  const parts = [
    { label: "국어", value: (s.korean_standard! * korean) / 200 },
    { label: "수학", value: (s.math_standard! * math) / 200 },
    { label: "영어", value: (PKNU_ENGLISH[s.english_grade! - 1] * english) / 200 },
    { label: "탐구", value: ((s.inquiry1_standard! + s.inquiry2_standard!) * inquiry) / 200 },
    { label: "한국사", value: PKNU_HISTORY[s.history_grade! - 1] },
  ];
  if (mathBonus === null) return parts;
  if (isMathBonus(s)) parts.push({ label: "미적분·기하 가산", value: s.math_standard! * mathBonus });
  const science = ([[s.inquiry1_subject, s.inquiry1_standard!], [s.inquiry2_subject, s.inquiry2_standard!]] as const)
    .filter(([subject]) => isScience(subject))
    .reduce((sum, [subject, score]) => sum + score * (subject!.endsWith("Ⅱ") ? 0.05 : 0.03), 0);
  if (science) parts.push({ label: "과학탐구 가산", value: science });
  return parts;
}

const PKNU: ScoreUniversity = {
  name: "부경대",
  source: "국립부경대 2027학년도 정시모집요강(2026.11.19. 수정)",
  url: "https://iphak.pknu.ac.kr",
  checked: "요강에 실린 계산 예시 4개와 결과가 같아요.",
  finish: cut4,
  programs: [
    {
      label: "인문·사회계, 패션디자인학과",
      max: 1000,
      calc: (s) => pknuParts(s, [300, 250, 200, 250], null),
      units: list(
        "국어국문학과,영어영문학부,일어일문학부,사학과,경제학과,법학과,행정복지학부,국제지역학부,중국학과,정치외교학과,유아교육과,패션디자인학과,경영학부,국제통상학부,해양수산경영경제학부,미디어커뮤니케이션학부",
      ),
    },
    {
      label: "자연계(공과대학·정보융합대학·AX혁신대학)",
      max: 1000,
      usesMathSubject: true,
      calc: (s) => pknuParts(s, [250, 300, 200, 250], 0.1),
      units: list(
        "전기공학부,기계공학부,에너지수송시스템공학부,화학공학과,고분자·화학소재공학부,나노융합반도체공학부,시스템경영·안전공학부,소방공학과,융합소재공학부,건축공학과,토목공학과,생태공학과,데이터정보과학부,스마트헬스케어학부,전자정보통신공학부,건축학과,컴퓨터·인공지능공학부,디지털금융학과,스마트모빌리티공학과,AX지속가능융합학과,AI융합시스템공학과",
      ),
    },
    {
      label: "자연계(자연과학대학·수산과학대학·환경해양대학)",
      max: 1000,
      usesMathSubject: true,
      calc: (s) => pknuParts(s, [250, 300, 200, 250], 0.07),
      units: list(
        "응용수학과,물리학과,화학과,미생물학과,간호학과,과학컴퓨팅학과,식품과학부,생물공학과,해양생산시스템관리학부,수산생명과학부,수산생명의학과,수해양산업교육과,환경공학과,해양학과,지질환경과학과,지속가능대기환경학과,위성정보융합공학과,해양공학과,에너지자원공학과",
      ),
    },
    {
      label: "공통계 글로벌자율전공학부",
      max: 1000,
      calc: (s) => pknuParts(s, [300, 300, 200, 200], null),
      units: ["글로벌자율전공학부"],
    },
  ],
  unsupported: list("시각디자인학과,공업디자인학과,해양스포츠학과,미래융합학부"),
};

// ---- 동아대 ----
const DONGA_ENGLISH = [200, 198, 195, 192, 187, 182, 172, 162, 152];
const DONGA_HISTORY = [1, 1, 1, 1, 1, 0.9, 0.8, 0.7, 0.6];

function dongaParts(s: Scores, bonus: "수학" | "과탐" | null): Part[] {
  const parts = [
    { label: "국어", value: s.korean_standard! },
    { label: "수학", value: s.math_standard! },
    { label: "영어", value: DONGA_ENGLISH[s.english_grade! - 1] },
    { label: "탐구", value: s.inquiry1_standard! + s.inquiry2_standard! },
    { label: "한국사", value: DONGA_HISTORY[s.history_grade! - 1] },
  ];
  if (bonus === "수학" && isMathBonus(s)) parts.push({ label: "미적분·기하 가산", value: s.math_standard! * 0.03 });
  if (bonus === "과탐") {
    const science =
      (isScience(s.inquiry1_subject) ? s.inquiry1_standard! : 0) +
      (isScience(s.inquiry2_subject) ? s.inquiry2_standard! : 0);
    if (science) parts.push({ label: "과학탐구 가산", value: science * 0.05 });
  }
  return parts;
}

const DONGA: ScoreUniversity = {
  name: "동아대",
  source: "동아대 2027학년도 정시 신입생 모집요강",
  url: "https://ent.donga.ac.kr",
  checked: "요강 산식 그대로예요. 요강에 계산 예시가 없어 공식 결과와 대조하지는 못했어요.",
  finish: (sum) => Math.round(sum * 100 + 1e-6) / 100,
  programs: [
    {
      label: "인문계열, 융합대학 자유전공학부",
      max: 800,
      calc: (s) => dongaParts(s, null),
      units: list(
        "철학윤리학과,역사고고미술사학과,한국어문학과,교육학과,아동학과,정치·사회학부,정치외교학전공,사회학전공,행정학과,사회복지학과,미디어커뮤니케이션학과,경제학과,경찰학과,경영학과,관광경영학과,국제무역학과,경영정보학과,금융학과,글로벌비즈니스학과,영미학과,중국학과,일본학과,석당인재학부,자유전공학부",
      ),
    },
    {
      label: "자연계열, 간호학과, 자유전공학부[에너지테크·휴먼케어]",
      max: 800,
      usesMathSubject: true,
      calc: (s) => dongaParts(s, "수학"),
      units: list(
        "정보수학과,반도체학과,화학과,바이오메디컬학과,바이오소재공학과,융합생명공학과,식품생명공학과,스마트그린자원학과,건축공학과,도시공학과,건설시스템공학과,환경에너지공학과,전기공학과,전자공학과,기계공학과,산업경영공학과,조선해양공학과,화학공학과,신소재공학과,건축학과,패션디자인학과,조경학과,식품영양학과,의약생명공학과,건강관리학과,작업치료학과,컴퓨터공학과,AI학과,간호학과,자유전공학부[에너지테크],자유전공학부[휴먼케어]",
      ),
    },
    { label: "의예과", max: 800, calc: (s) => dongaParts(s, "과탐"), units: ["의예과"] },
  ],
  unsupported: list("산업디자인학과,미술학과,미술학과 현대미술,미술학과 애니메이션웹툰미디어,미술학과 목조형가구,미술학과 도자예술,음악학과,체육학과,태권도학과"),
};

export const SCORE_UNIVERSITIES: ScoreUniversity[] = [PNU, PKNU, DONGA, ...MORE_UNIVERSITIES];

/** "국립부경대학교", "부경대", "부경대학교"를 같은 대학으로 본다. */
export function findScoreUniversity(name: string): ScoreUniversity | null {
  const key = name.trim().replace(/^국립/, "").replace(/대학교$/, "대").replace(/교육대$/, "교대").replace("외국어대", "외대");
  return SCORE_UNIVERSITIES.find((u) => u.name === key) ?? null;
}

const squash = (text: string) => text.replace(/[\s·ㆍ・･‧․.,\-()[\]<>]/g, "");
/** 뒤에 붙은 전공·학제 표기를 뗀 이름(예: "건축공학과<4년>", "전기전자공학부 전기공학전공"). */
const withoutSuffix = (text: string) => squash(text.trim().replace(/[([<].*$| \S*전공$/, ""));

/** 요강의 모집단위 이름과 정확히 맞을 때만 찾는다. 비슷한 이름을 짐작해서 고르지 않는다. */
export function findScoreProgram(
  university: ScoreUniversity,
  department: string,
): ScoreProgram | "unsupported" | null {
  for (const key of [squash(department), withoutSuffix(department)]) {
    if (!key) continue;
    if (university.unsupported.some((u) => squash(u) === key)) return "unsupported";
    const program = university.programs.find((p) => p.units.some((u) => squash(u) === key));
    if (program) return program;
  }
  return null;
}

export type ScoreResult =
  | { ok: true; total: number; parts: Part[]; warning: string | null }
  | { ok: false; missing: string[] };

const KIND_LABEL = { standard: "표준점수", percentile: "백분위", grade: "등급", subject: "과목" } as const;

/** 필요한 칸이 비어 있으면 0점으로 치지 않고 무엇이 빠졌는지 알린다. */
export function calcJeongsiScore(
  university: ScoreUniversity,
  program: ScoreProgram,
  scores: StudentCsatScores | null,
): ScoreResult {
  const kind = program.percentile ? "percentile" : "standard";
  const inquiryKind = university.usesPercentile || program.inquiryPercentile ? "percentile" : kind;
  const hasInquiry = (key: "inquiry1" | "inquiry2") =>
    !!scores?.[`${key}_subject`] && (scores[`${key}_${inquiryKind}`] ?? "") !== "";
  const missing = CSAT_ROWS.flatMap((row) => {
    const kinds: (keyof typeof KIND_LABEL)[] =
      row.key === "korean" ? [kind]
      : row.key === "math" ? (program.noMath ? [] : program.usesMathSubject ? ["subject", kind] : [kind])
      : row.key === "english" || row.key === "history" ? ["grade"]
      : row.key === "second_language" ? []
      : program.oneInquiry && hasInquiry(row.key === "inquiry1" ? "inquiry2" : "inquiry1") ? []
      : ["subject", inquiryKind];
    return kinds
      .filter((kind) => (scores?.[fieldKey(row, kind)] ?? "") === "")
      .map((kind) => `${row.label} ${KIND_LABEL[kind]}`);
  });
  if (!scores || missing.length) return { ok: false, missing };
  const parts = program.calc(scores);
  return {
    ok: true,
    parts,
    total: university.finish(parts.reduce((sum, p) => sum + p.value, 0)),
    warning:
      program.needsScience && !isScience(scores.inquiry1_subject) && !isScience(scores.inquiry2_subject)
        ? "이 모집단위는 과학탐구를 1과목 이상 봐야 지원할 수 있어요."
        : (program.warn?.(scores) ?? null),
  };
}

/** "843.6", "843.6점", "843.6/1000"만 숫자로 읽는다. 그 밖의 글은 비교하지 않는다. */
export function parseScore(text: string | null | undefined): { score: number; max: number | null } | null {
  const m = (text ?? "").replace(/[,\s]/g, "").match(/^(\d+(?:\.\d+)?)점?(?:\/(\d+(?:\.\d+)?)점?)?$/);
  return m ? { score: Number(m[1]), max: m[2] ? Number(m[2]) : null } : null;
}

export type CutComparison = {
  year: string;
  /** 내 점수 - 컷. 만점이 다르거나 숫자가 아니면 null. */
  diff50: number | null;
  diff70: number | null;
  /** 만점이 서로 달라 비교하지 않은 해. */
  differentMax: boolean;
  /** 한쪽 만점을 몰라 차이는 보여주되 만점을 확인해야 하는 해. */
  unknownMax: boolean;
};

export function compareWithCuts(
  mine: { score: number; max: number | null },
  years: RecentResultYear[],
): CutComparison[] {
  return years.flatMap((y) => {
    const cuts = [parseScore(y.cut50), parseScore(y.cut70)];
    if (!cuts[0] && !cuts[1]) return [];
    // 컷의 만점을 몰라도 컷이 내 만점보다 크면(또는 반대면) 만점이 다른 것이 분명하다.
    const differs = (cut: ReturnType<typeof parseScore>) =>
      !!cut && (cut.max && mine.max ? cut.max !== mine.max : cut.score > (mine.max ?? Infinity) || mine.score > (cut.max ?? Infinity));
    const diff = (cut: ReturnType<typeof parseScore>) =>
      cut && !differs(cut) ? Math.round((mine.score - cut.score) * 100) / 100 : null;
    return [
      {
        year: y.year,
        diff50: diff(cuts[0]),
        diff70: diff(cuts[1]),
        differentMax: cuts.some(differs),
        unknownMax: cuts.some((cut) => !!cut && !differs(cut) && !(cut.max && mine.max)),
      },
    ];
  });
}
