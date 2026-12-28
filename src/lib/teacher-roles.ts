import type { Profile } from "./database.types";

export function teacherRoles(profile: Pick<Profile,"teacher_role" | "dual_admin">) {
  return {
    homeroom: profile.teacher_role === "homeroom",
    administrator: profile.teacher_role === "admin" || profile.dual_admin === true,
  };
}

export function teacherRoleFields(input: {
  homeroom?: unknown; administrator?: unknown; grade?: unknown; classNo?: unknown;
}, existingDual = false) {
  const { homeroom, administrator, grade, classNo } = input;
  if (typeof homeroom !== "boolean" || typeof administrator !== "boolean" || (!homeroom && !administrator)) {
    return { error: "역할을 하나 이상 선택해 주세요. 이전 화면이라면 새로고침해 주세요." };
  }
  const valid = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 9;
  if (homeroom && (!valid(grade) || !valid(classNo))) {
    return { error: "담당 학년과 반을 1~9 사이의 정수로 입력해 주세요." };
  }
  const dual = homeroom && administrator;
  return { fields: {
    teacher_role: homeroom ? "homeroom" as const : "admin" as const,
    dual_admin: dual,
    grade: homeroom ? Number(grade) : null,
    class_no: homeroom ? Number(classNo) : null,
    // 기존 겸임 계정의 모드 선택은 유지한다.
    ...(dual && existingDual ? {} : { admin_mode_enabled: false }),
  }};
}
