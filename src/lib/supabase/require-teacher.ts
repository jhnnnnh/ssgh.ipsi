import "server-only";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { parseStudentId } from "@/lib/student-id";

export type TeacherContext = {
  id: string;
  grade: number | null;
  classNo: number | null;
  canSwitchClass: boolean;
};

/** 학생 계정 관리 범위는 DB의 is_admin()과 동일하다. 겸임 관리자는 담당 반에 고정된다. */
export async function requireTeacher(): Promise<TeacherContext | null> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, teacher_role, grade, class_no")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "teacher" || !profile.teacher_role) return null;
  if (profile.teacher_role === "homeroom" && (profile.grade == null || profile.class_no == null)) return null;
  return {
    id: user.id,
    grade: profile.grade,
    classNo: profile.class_no,
    canSwitchClass: profile.teacher_role === "admin",
  };
}

export function canAccessStudent(teacher: TeacherContext, studentId: string) {
  const parsed = parseStudentId(studentId);
  if (!parsed) return false;
  return teacher.canSwitchClass || (parsed.grade === teacher.grade && parsed.classNo === teacher.classNo);
}
