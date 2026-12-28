import { createClient } from "@/lib/supabase/client";
import { compareSchedule } from "./calendar-review";
import { DEFAULT_EVENT_COLOR } from "@/lib/calendar-constants";

export type ScheduleItem = NonNullable<ReturnType<typeof compareSchedule>>;

export type CardScheduleGroup = {
  cardId: string;
  studentId: string;
  studentName: string | null;
  grade: number | null;
  classNo: number | null;
  university: string;
  department: string | null;
  subCategory: string | null;
  items: ScheduleItem[];
};

/**
 * "내 원서 일정" 팝업의 목록을 만든다. "접수한 원서"(is_submitted=true)로 표시된 카드의
 * schedule_events(자유롭게 추가한 일정) 중 날짜가 "YYYY-MM-DD" 형식으로 확정된 항목만 모아
 * 보여준다. 이미 캘린더에 넣은 항목은 원서와 비교해 중복 추가를 막는다. 학생 모드는
 * studentId만, 교사 모드는 classScope만 넘긴다.
 */
export async function findWonseoScheduleGroups({
  studentId,
  classScope,
  createdBy,
}: {
  createdBy: string;
  studentId?: string;
  classScope?: { grade: number; classNo: number };
}): Promise<CardScheduleGroup[]> {
  const supabase = createClient();

  let studentIds: string[];
  let gradeByStudent: Map<string, { grade: number; classNo: number }>;
  let nameByStudent = new Map<string, string>();

  if (studentId) {
    const [gradeResult, classNoResult] = await Promise.all([
      supabase.rpc("current_student_grade"),
      supabase.rpc("current_student_class_no"),
    ]);
    if (gradeResult.error) throw gradeResult.error;
    if (classNoResult.error) throw classNoResult.error;
    const grade = gradeResult.data;
    const classNo = classNoResult.data;
    if (grade == null || classNo == null) return [];
    studentIds = [studentId];
    gradeByStudent = new Map([[studentId, { grade, classNo }]]);
  } else if (classScope) {
    const { data: rosterRows, error: rosterError } = await supabase
      .from("roster")
      .select("student_id, name, grade, class_no")
      .eq("grade", classScope.grade)
      .eq("class_no", classScope.classNo);
    if (rosterError) throw rosterError;
    studentIds = (rosterRows ?? []).map((r) => r.student_id);
    gradeByStudent = new Map(
      (rosterRows ?? []).map((r) => [r.student_id, { grade: r.grade!, classNo: r.class_no! }]),
    );
    nameByStudent = new Map((rosterRows ?? []).map((r) => [r.student_id, r.name]));
  } else {
    return [];
  }

  if (studentIds.length === 0) return [];

  const { data: cards, error: cardsError } = await supabase
    .from("wonseo_cards")
    .select("id, student_id, university, department, sub_category, recruitment_group, schedule_events")
    .in("student_id", studentIds)
    .eq("is_submitted", true)
    .not("university", "is", null);
  if (cardsError) throw cardsError;
  if (!cards || cards.length === 0) return [];

  const cardIds = cards.map((c) => c.id);
  const { data: existing, error: existingError } = await supabase
    .from("calendar_events")
    .select("id, updated_at, wonseo_card_id, kind, date, title, kept_source_date, kept_source_title")
    .eq("created_by", createdBy)
    .eq("type", "wonseo_schedule")
    .in("wonseo_card_id", cardIds);
  if (existingError) throw existingError;

  const addedSchedule = new Map((existing ?? []).map((e) => [`${e.wonseo_card_id}::${e.kind}`, e]));

  const groups: CardScheduleGroup[] = [];
  cards.forEach((card) => {
    if (!card.university) return;
    const items = (card.schedule_events ?? [])
      .map(s => compareSchedule(addedSchedule.get(card.id + "::" + s.id), card.university!, s))
      .filter((s): s is ScheduleItem => s !== null);
    if (items.length === 0) return;

    const cls = gradeByStudent.get(card.student_id);
    groups.push({
      cardId: card.id,
      studentId: card.student_id,
      studentName: nameByStudent.get(card.student_id) ?? null,
      grade: cls?.grade ?? null,
      classNo: cls?.classNo ?? null,
      university: card.university,
      department: card.department,
      // 일정은 수시·정시 공통이라 정시 원서는 군을 함께 적어 구분한다.
      subCategory: card.recruitment_group
        ? [`정시 ${card.recruitment_group}`, card.sub_category].filter(Boolean).join(" · ")
        : card.sub_category,
      items,
    });
  });

  return groups;
}

/** 목록의 항목 하나를 실제로 캘린더에 추가한다. */
export async function addScheduleEvent({
  cardId,
  studentId,
  grade,
  classNo,
  university,
  kind,
  label,
  date,
  createdBy,
}: {
  cardId: string;
  studentId: string;
  grade: number | null;
  classNo: number | null;
  university: string;
  kind: string;
  label: string;
  date: string;
  createdBy: string;
}): Promise<void> {
  const supabase = createClient();

  const { error } = await supabase.from("calendar_events").insert({
    type: "wonseo_schedule",
    color: DEFAULT_EVENT_COLOR,
    student_id: studentId,
    grade,
    class_no: classNo,
    wonseo_card_id: cardId,
    kind,
    title: `${university} ${label}`,
    date,
    created_by: createdBy,
  });
  if (error) throw error;
}
