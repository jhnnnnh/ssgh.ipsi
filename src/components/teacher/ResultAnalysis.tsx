"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SchoolAdmissionResult as Row } from "@/lib/database.types";
import { fetchAllRows } from "@/lib/school-results-excel";
import { summarize } from "@/lib/result-analysis";
import { ForecastPanel } from "./ForecastPanel";

const groups = ["대학별", "모집단위별", "전형별", "세부전형별", "학급별"] as const;
function label(r: Row, by: typeof groups[number]) {
  switch (by) {
    case "대학별": return r.university;
    case "모집단위별": return r.university + " · " + r.department;
    case "전형별": return r.category || "유형 미제공";
    case "세부전형별": return [r.university, r.admission_type || r.main_type || "전형 미제공"].join(" · ");
    case "학급별": return r.school_id ? r.school_id[0] + "학년 " + r.school_id[2] + "반" : "학번 미확인";
  }
}

function ResultTable({ rows }: { rows: Row[] }) {
  const [by,setBy] = useState<typeof groups[number]>("대학별");
  const [search,setSearch] = useState("");
  const [category,setCategory] = useState("");
  const filtered = rows.filter(r => (!category || category === r.category) &&
    [r.university,r.department,r.admission_type,r.main_type,r.school_id].some(s => s?.includes(search.trim())));
  const total = summarize(filtered);
  const grouped = new Map<string,Row[]>();
  for (const row of filtered) {
    const key = label(row,by);
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key)!.push(row);
  }
  const rates = [...grouped].map(([key,group]) => ({ key, ...summarize(group) }))
    .sort((a,b) => b.total - a.total || a.key.localeCompare(b.key,"ko"));
  const metrics = [["지원",total.total],["최초합격",total.first],["충원합격",total.extra],
    ["불합격",total.known-total.first-total.extra],["최저 미충족",total.minimum],["결과 미입력",total.total-total.known]];
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2 text-sm">
      <select className="p-2 border rounded-lg" aria-label="집계 기준" value={by} onChange={e => setBy(e.target.value as typeof by)}>
        {groups.map(g => <option key={g}>{g}</option>)}
      </select>
      <select className="p-2 border rounded-lg" aria-label="전형 유형" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">전체 전형</option>
        {[...new Set(rows.map(r => r.category))].map(c => c && <option key={c}>{c}</option>)}
      </select>
      <input type="search" className="border rounded-lg p-2 flex-1 min-w-40" value={search}
        placeholder="대학·학과·전형·학번 검색" onChange={e => setSearch(e.target.value)} />
    </div>
    <div className="grid grid-cols-3 lg:grid-cols-6 gap-3 border-y border-slate-200 py-4">
      {metrics.map(([k,v]) => <div key={k}><p className="text-xs text-slate-500">{k}</p>
        <strong className="text-xl tabular-nums">{v}건</strong></div>)}
    </div>
    <p className="text-sm">학번 확인 {total.students}명 · 합격 학생 {total.passed}명 · 복수 합격 {total.multiple}명
      {filtered.some(r => !r.school_id) && " (학번이 없는 지원 건은 인원 집계 제외)"}</p>
    <div className="overflow-auto max-h-[55vh]">
      <table className="w-full text-sm text-right whitespace-nowrap [&_th]:p-2 [&_td]:p-2">
        <thead className="sticky top-0 bg-slate-100"><tr>
          {[by,"지원","최초합격","충원합격","불합격","최저 미충족","합격률","합격자 평균 등급"].map(h => <th key={h} className="first:text-left">{h}</th>)}
        </tr></thead>
        <tbody>{[{key:"전체",...total},...rates].map((r,i) =>
          <tr key={i} className="border-b border-slate-100 first:font-bold"><td className="text-left">{r.key}</td>
            <td>{r.total}</td><td>{r.first}</td><td>{r.extra}</td><td>{r.known-r.first-r.extra}</td><td>{r.minimum}</td>
            <td>{r.rate == null ? "—" : r.rate.toFixed(1)+"%"}</td><td>{r.meanGrade?.toFixed(2) ?? "—"}</td></tr>)}
        </tbody>
      </table>
    </div>
    <p className="text-xs text-slate-500">합격률은 결과가 입력된 지원 건 중 최초·충원합격 비율입니다. 최저 미충족은 불합격에 포함됩니다. 평균은 전교과 등급 기준입니다.</p>
  </div>;
}

export function ResultAnalysis({ verification }: { verification: boolean }) {
  const [year,setYear] = useState(2027);
  const [rows,setRows] = useState<Row[]>();
  const [failed,setFailed] = useState(false);
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const db = createClient();
    fetchAllRows<Row>((from,to) => db.rpc("analysis_results",{support_year:year-1}).order("id").range(from,to))
      .then(data => { if (active) setRows(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  },[year,attempt]);
  const final = !!rows?.length && rows.every(r => r.confirmed);
  return <section className="rounded-xl bg-white border border-slate-200 p-4 space-y-4">
    <div className="flex items-center gap-3 flex-wrap text-sm">
      {verification ? <strong>2027학년도 수시 · 전교 학생부교과</strong> :
        <select aria-label="대입 학년도" className="font-bold p-2 border rounded-lg" value={year}
          onChange={e => { setRows(undefined); setFailed(false); setYear(Number(e.target.value)); }}>
          {[2027,2026].map(y => <option value={y} key={y}>{y}학년도 수시</option>)}
        </select>}
      {!verification && <strong>전교 입시 결과</strong>}
      {!!rows?.length && <span className="text-xs text-slate-600">{final ? "확정본" : "집계 중 · 잠정 결과"} · {rows.length}건</span>}
    </div>
    {failed ? <button onClick={() => {setFailed(false);setAttempt(n=>n+1);}}>자료 조회 실패 · 다시 불러오기</button>
      : !rows ? <p>결과를 불러오는 중입니다.</p>
      : verification ? <ForecastPanel results={rows} onChanged={()=>{setRows(undefined);setAttempt(n=>n+1);}} />
      : rows.length ? <ResultTable rows={rows}/> : <p className="text-sm">조회할 자료가 없습니다. 전체관리자가 데이터 관리에서 해당 학년도의 대교협 엑셀을 등록할 수 있습니다.</p>}
  </section>;
}
