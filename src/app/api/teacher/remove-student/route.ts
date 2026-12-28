// 이전 버전의 화면에서 즉시 삭제를 요청해도 실행하지 않는다.
export function POST() {
  return Response.json({ error: "새로고침 후 학생 보관함을 이용해 주세요." }, { status: 410 });
}
