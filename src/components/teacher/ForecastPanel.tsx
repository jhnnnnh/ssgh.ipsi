"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Forecast, ForecastLink, SchoolAdmissionResult } from "@/lib/database.types";
import { fetchAllRows } from "@/lib/school-results-excel";
import { matchForecasts, probabilityBands, type BandSize } from "@/lib/result-analysis";
import { duplicateTargets, pendingTargets, forecast, readHistory, readTargets, type Attempt, type BatchModel, type Target } from "@/lib/forecast-batch";
import { useToast } from "@/components/providers/ToastProvider";
import { useConfirm } from "@/components/providers/ConfirmProvider";

const button = "bg-indigo-600 text-white font-bold rounded-lg px-4 py-2 text-sm disabled:opacity-50";
const table = "w-full text-right text-sm whitespace-nowrap [&_td]:p-2 [&_th]:p-2 [&_th]:bg-slate-100 [&_tr]:border-b [&_tr]:border-slate-100";
const pct = (n:number|null) => n == null ? "—" : n.toFixed(1) + "%";
const describe = (c:Target) => [c.school_id || "학번 없음",c.university,c.department,c.admission_type || c.main_type].filter(Boolean).join(" · ");

async function load(results: SchoolAdmissionResult[]) {
  const db = createClient();
  const [saved, links] = await Promise.all([

    fetchAllRows<Forecast>((a,b) => db.from("forecast_2027").select("*").order("source_id").range(a,b)),
    fetchAllRows<ForecastLink>((a,b) => db.from("forecast_links").select("*").order("source_id").range(a,b)),
  ]);
  const cards = readTargets(results);
  const seen = new Set(links.map(l=>l.result_id));
  const remaining = pendingTargets(cards,saved,seen);
  return { saved, links, total:cards.length, remaining, duplicates:duplicateTargets(cards) };
}

export function ForecastPanel({ results }: { results: SchoolAdmissionResult[] }) {
  const [data,setData] = useState<Awaited<ReturnType<typeof load>>>();
  const [retry,setRetry] = useState(0);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState("");
  const [attempts,setAttempts] = useState<Attempt[]>([]);
  const [size,setSize] = useState<BandSize>(10);
  const [after,setAfter] = useState(false);
  const [pending,setPending] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const final = results.length > 0 && results.every(r => r.confirmed);
  useEffect(() => {
    let active = true;
    load(results).then(d => { if (active) setData(d); }).catch(() => { if (active) setError("예측 기록을 읽지 못했습니다."); });
    return () => { active = false; };
  },[retry,results]);

  const matches = useMemo(() => matchForecasts(data?.saved ?? [], final ? results : [], data?.links ?? []),[data,final,results]);
  const cohort = matches.filter(m => m.f.retrospective === after);
  const bands = probabilityBands(cohort,size);
  const calculated = attempts.flatMap(a => a.value ? [a.value] : []);
  const failed = attempts.filter(a => !a.value);
  const refresh = () => { setData(undefined); setError(""); setAttempts([]); setRetry(n=>n+1); };

  async function calculate() {
    if (!data) return;
    setBusy("과거 입결 조회 중…");
    setAttempts([]);
    try {
      const [history, response] = await Promise.all([readHistory(createClient(),data.remaining), fetch("/api/admission-cut-model",{cache:"no-store"})]);
      if (!response.ok) throw new Error();
      const model:BatchModel = await response.json();
      if (!model.builtAt || !model.years?.length || Math.max(...model.years)>2026) {
        toast("2026학년도까지의 입결 모델을 확인해 주세요.","error");
        return;
      }
      const next:Attempt[] = [];
      for (const card of data.remaining) {
        if (next.length % 5 === 0) {
          setBusy("계산 중 " + next.length + " / " + data.remaining.length);
          await new Promise(resolve => setTimeout(resolve,0));
        }
        next.push(data.duplicates.has(card.id) ? {card,reason:"동일 지원 중복 · 원본 확인"} : forecast(card,history,model));
      }

      setAttempts(next);
    } catch {
      toast("계산 자료를 불러오지 못했습니다. 다시 시도해 주세요.","error");
    } finally { setBusy(""); }
  }

  async function save() {
    if (!calculated.length || !await confirm({
      message: calculated.length + "건의 입력값과 예측을 고정할까요? 저장한 예측은 다시 계산해 덮어쓸 수 없습니다." +
        (final ? " 확정본 등록 후 계산한 자료는 사후 계산으로만 집계합니다." : ""),
      confirmLabel:"예측 고정",
    })) return;
    setBusy("저장 중…");
    const { error } = await createClient().from("forecast_2027").insert(calculated);
    setBusy("");
    if (error) return toast("저장하지 못했습니다. 확정본 등록, 엑셀 교체 또는 중복 저장 여부를 확인하고 화면을 새로고침해 주세요.","error");
    toast(calculated.length+"건의 예측을 고정했습니다.","success");
    setAfter(final);

    refresh();
  }

  async function link(source_id:string, result_id:string) {
    const db = createClient();
    setBusy("연결 저장 중…");
    const {error} = await (result_id ? db.from("forecast_links").insert({source_id,result_id})
      : db.from("forecast_links").delete().eq("source_id",source_id).select("source_id").single());
    setBusy("");
    if (error) return toast("연결할 수 없습니다. 중복 또는 결과 교체 여부를 확인해 주세요.","error");
    const {data:links,error:readError} = await db.from("forecast_links").select("*");
    if (readError) return refresh();
    setData(d=>d && {...d,links});
  }

  if (error) return <button onClick={refresh}>{error} 다시 불러오기</button>;
  if (!data) return <p>대교협 교과 지원를 읽는 중입니다.</p>;
  return <div className="space-y-4 text-sm">
    <p className="font-bold">대교협 교과 지원 {data.total}건 · 미저장 {data.remaining.length}건 · 내 고정 기록 {data.saved.length}건</p>
    <p className="text-xs leading-5 text-slate-600">2024~2026학년도 입결과 기존 계산식을 사용합니다. 예상 경쟁률은 선택하지 않은 조건입니다.
      대교협 환산등급과 모집인원을 사용하며, 모집인원이 없으면 정원 변화 보정을 생략합니다.</p>
    {!data.total && <p>데이터 관리에서 2027학년도 대교협 수시 자료를 등록해 주세요.</p>}
    <div className="flex flex-wrap items-center gap-2">
      <button className={button} disabled={!!busy || !data.remaining.length} onClick={calculate}>미저장 원서 일괄 계산</button>
      {calculated.length > 0 && <button className={button} disabled={!!busy} onClick={save}>예측 {calculated.length}건 고정 저장</button>}
      <span role="status">{busy}</span>
    </div>
    {attempts.length > 0 && <>
      <p>계산 성공 {calculated.length}건 · 보완 필요 {failed.length}건 · 아직 저장되지 않았습니다.</p>
      <details open={failed.length>0}>
        <summary className="cursor-pointer font-bold">계산 내역 및 미계산 사유</summary>
        <div className="max-h-72 overflow-auto mt-2">
          {[...failed,...attempts.filter(a=>a.value)].map(({ card, value, reason }) =>
            <div key={card.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b text-xs">
              <span>{describe(card)}</span>
              <span>{value ? value.grade_source+" "+value.inputs.userScore+"등급 · "+pct(value.probability) : reason}</span>
            </div>)}
        </div>
        <p className="mt-2 text-xs">대교협 자료나 과거 입결 보완 후 다시 일괄 계산하세요. 기존 고정 기록은 유지됩니다.</p>
      </details>
    </>}
    <div className="flex gap-3 items-center flex-wrap border-t pt-4">
      <strong>예측 구간별 검증</strong>
      <div className="flex gap-1" role="group" aria-label="예측 구간 너비">
        {([5,10,20] as const).map(step => <button key={step} type="button" aria-pressed={step===size}
          className={step===size ? button : "rounded-lg px-4 py-2 bg-slate-100 text-slate-700"}
          onClick={()=>setSize(step)}>{step}%</button>)}
      </div>
      <select className="p-2 border rounded-lg" aria-label="예측 시점" value={String(after)} onChange={e=>setAfter(e.target.value==="true")}>
        <option value="false">확정본 등록 전</option><option value="true">확정본 등록 후 · 사후 계산</option>
      </select>
    </div>
    <p>{final ? "결과 연결 "+cohort.filter(m=>m.result?.final_stage).length+" / "+cohort.length+"건" : "확정본 등록 후 실제 합격률이 표시됩니다."}</p>
    <div className="overflow-auto">
      <table className={table}>
        <thead><tr>{["예측 구간","저장","비교 가능","합격","평균 예측","실제 합격률","실제 − 예측"].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{bands.map(b=><tr key={b.start}>
          <td>{b.start}~{b.end}%</td><td>{b.count}</td><td>{b.n}</td><td>{b.n ? b.passed : "—"}</td>
          <td>{pct(b.mean)}</td><td>{pct(b.actual)}</td>
          <td>{b.actual==null || b.mean==null ? "—" : (b.actual-b.mean).toFixed(1)+"%p"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-xs text-slate-500">계산기 내부의 대표 확률로 분류합니다. 각 구간은 하한 포함, 상한 미만이며 마지막은 100%까지입니다. 평균 예측과 실제 합격률은 연결된 결과만 사용하며 충원합격을 포함합니다.</p>
    <details>
      <summary className="cursor-pointer font-bold">원서별 예측 및 결과 연결 확인</summary>
      {final && <label className="block py-2"><input type="checkbox" checked={pending} onChange={e=>setPending(e.target.checked)}/> 미연결만 보기</label>}
      <div className="max-h-96 overflow-auto">
        {cohort.filter(m=>!final || !pending || !m.result).map(({f,choices,result,selected})=>
          <article className="py-3 border-b space-y-1 text-xs" key={f.source_id}>
            <strong>{f.student_id} · {f.university} {f.department} · {f.admission_type} · {pct(f.probability)}</strong>
            <p>{f.grade_source} {f.inputs.userScore}등급 · {new Date(f.saved_at).toLocaleString("ko-KR")} 저장</p>
            {final && <>
              <p>{result ? [selected ? "직접 연결" : "자동 연결",result.university,result.department,result.admission_type,result.final_stage || "결과 미입력",result.fail_reason].filter(Boolean).join(" · ") : "미연결"}</p>
              {selected ? <button disabled={!!busy} className="text-indigo-700" onClick={()=>link(f.source_id,"")}>직접 연결 해제</button> :
              choices.length>0 && <select disabled={!!busy} className="max-w-full p-2 border rounded-lg" aria-label="동일 학번의 교과 결과 직접 연결"
                value="" onChange={e=>{if(e.target.value) void link(f.source_id,e.target.value);}}>
                <option value="">같은 학번의 교과 원서 직접 선택</option>
                {choices.map(c=><option key={c.id} value={c.id} disabled={matches.some(m=>m.f.source_id!==f.source_id && m.selected===c.id)}>
                  {c.university} · {c.department} · {c.admission_type} · {c.main_type}</option>)}
              </select>}
            </>}
          </article>)}
      </div>
    </details>
  </div>;
}
