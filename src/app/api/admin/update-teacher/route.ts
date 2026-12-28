import { teacherRoleFields } from "@/lib/teacher-roles";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "권한이 없습니다." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const { teacherId } = body ?? {};

  if (typeof teacherId !== "string" || !teacherId) {
    return NextResponse.json({ error: "대상 교사가 필요합니다." }, { status: 400 });
  }
  if (teacherId === admin.id && body.administrator === false) {
    return NextResponse.json({ error: "본인의 관리자 권한은 해제할 수 없습니다." }, { status: 400 });
  }
  const adminClient = createAdminClient();
  const { data: current, error: readError } = await adminClient.from("profiles")
    .select("dual_admin").eq("id", teacherId).eq("role", "teacher").maybeSingle();
  if (readError || !current) return NextResponse.json({ error: "교사 계정을 확인할 수 없습니다." }, { status: 404 });
  const role = teacherRoleFields(body, current.dual_admin);
  if (!role.fields) return NextResponse.json({ error: role.error }, { status: 400 });

  const { error } = await adminClient.from("profiles").update(role.fields)
    .eq("id", teacherId).eq("role", "teacher").select("id").single();

  if (error) {
    return NextResponse.json({ error: "수정에 실패했습니다." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
