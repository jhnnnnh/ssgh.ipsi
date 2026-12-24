import { Card } from "@/components/ui/Card";

/** 정시 계산은 아직 없다. 수시 계산식으로 대신 보여주지 않고 준비 중임을 분명히 알린다. */
export function JeongsiProbabilityNotice() {
  return (
    <Card className="space-y-2 py-10 text-center">
      <h3 className="text-base font-bold text-slate-900">정시 합격률 계산은 아직 준비 중이에요</h3>
      <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-500">
        정시는 대학마다 수능 점수를 다르게 환산해서 수시 계산식을 쓸 수 없어요. 지금은 대입정보에서 지난 입결을 확인하고,
        대학이 공개한 환산점수를 정시원서 카드에 적어 비교해 주세요.
      </p>
    </Card>
  );
}
