import type { StudentCsatScores } from "@/lib/database.types";

export type CsatForm = Record<Exclude<keyof StudentCsatScores, "student_id" | "updated_at">, string>;
type ScoreKind = "standard" | "percentile" | "grade";

export const KOREAN_SUBJECTS = ["화법과 작문", "언어와 매체"];
export const MATH_SUBJECTS = ["확률과 통계", "미적분", "기하"];
export const INQUIRY_SUBJECTS = [
  "생활과 윤리", "윤리와 사상", "한국지리", "세계지리", "동아시아사", "세계사", "경제", "정치와 법", "사회·문화",
  "물리학Ⅰ", "화학Ⅰ", "생명과학Ⅰ", "지구과학Ⅰ", "물리학Ⅱ", "화학Ⅱ", "생명과학Ⅱ", "지구과학Ⅱ",
];
export const SECOND_LANGUAGE_SUBJECTS = [
  "독일어Ⅰ", "프랑스어Ⅰ", "스페인어Ⅰ", "중국어Ⅰ", "일본어Ⅰ", "러시아어Ⅰ", "아랍어Ⅰ", "베트남어Ⅰ", "한문Ⅰ",
];

export type CsatRow = {
  label: string;
  /** 표에서 칸 이름의 앞부분(예: korean → korean_standard). */
  key: "korean" | "math" | "english" | "history" | "inquiry1" | "inquiry2" | "second_language";
  subjects?: string[];
  /** 표준점수의 최댓값. 등급만 나오는 과목은 없다. */
  standardMax?: number;
};

export const CSAT_ROWS: CsatRow[] = [
  { label: "국어", key: "korean", subjects: KOREAN_SUBJECTS, standardMax: 200 },
  { label: "수학", key: "math", subjects: MATH_SUBJECTS, standardMax: 200 },
  { label: "영어", key: "english" },
  { label: "한국사", key: "history" },
  { label: "탐구 1", key: "inquiry1", subjects: INQUIRY_SUBJECTS, standardMax: 100 },
  { label: "탐구 2", key: "inquiry2", subjects: INQUIRY_SUBJECTS, standardMax: 100 },
  { label: "제2외국어/한문", key: "second_language", subjects: SECOND_LANGUAGE_SUBJECTS },
];

export const fieldKey = (row: CsatRow, kind: ScoreKind | "subject") => `${row.key}_${kind}` as keyof CsatForm;

export const CSAT_FIELDS: (keyof CsatForm)[] = CSAT_ROWS.flatMap((row) => [
  ...(row.subjects ? [fieldKey(row, "subject")] : []),
  ...(row.standardMax ? [fieldKey(row, "standard"), fieldKey(row, "percentile")] : []),
  fieldKey(row, "grade"),
]);

export function csatToForm(scores: StudentCsatScores | null): CsatForm {
  return Object.fromEntries(CSAT_FIELDS.map((k) => [k, String(scores?.[k] ?? "")])) as CsatForm;
}

/** 입력값을 확인해 저장할 값으로 바꾼다. 틀린 칸이 있으면 어느 칸인지 알려 준다. */
export function parseCsatForm(form: CsatForm): Partial<StudentCsatScores> {
  const out: Record<string, string | number | null> = {};
  const number = (row: CsatRow, kind: ScoreKind, label: string, min: number, max: number) => {
    const text = form[fieldKey(row, kind)].trim();
    if (text && (!/^\d+$/.test(text) || Number(text) < min || Number(text) > max)) {
      throw new Error(`${row.label} ${label}는 ${min}~${max} 사이 숫자로 적어 주세요.`);
    }
    out[fieldKey(row, kind)] = text ? Number(text) : null;
  };
  for (const row of CSAT_ROWS) {
    if (row.subjects) out[fieldKey(row, "subject")] = form[fieldKey(row, "subject")] || null;
    if (row.standardMax) {
      number(row, "standard", "표준점수", 0, row.standardMax);
      number(row, "percentile", "백분위", 0, 100);
    }
    number(row, "grade", "등급", 1, 9);
  }
  if (form.inquiry1_subject && form.inquiry1_subject === form.inquiry2_subject) {
    throw new Error("탐구 1과 탐구 2에 같은 과목을 골랐어요.");
  }
  return out as Partial<StudentCsatScores>;
}

/** 버튼에 보일 등급 요약(예: "국2 수3 영1 탐2·3"). 아무 등급도 없으면 null. */
export function csatSummary(s: StudentCsatScores | null): string | null {
  if (!s) return null;
  const inquiry = [s.inquiry1_grade, s.inquiry2_grade].filter((g) => g !== null).join("·");
  const parts = [
    s.korean_grade && `국${s.korean_grade}`,
    s.math_grade && `수${s.math_grade}`,
    s.english_grade && `영${s.english_grade}`,
    inquiry && `탐${inquiry}`,
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}
