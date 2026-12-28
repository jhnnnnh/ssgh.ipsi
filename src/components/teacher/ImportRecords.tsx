"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { columnsFor, pageSize, type RecordPage, type Values } from "@/lib/import-records";
import type { ImportDataset } from "@/lib/data-import-datasets";

const btn = "rounded-lg border border-slate-300 px-3 py-2 font-semibold text-sm disabled:opacity-40";
const primary = btn+" bg-indigo-700 text-white";
const input = "min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const choices:Record<string,string[]> = {final_stage:["합격","충원합격","불합격"],min_standard_applied:["Y","N"],
  selection_model:["일괄합산","1단계","2단계"],recruitment_group:["가군","나군","다군","군 구분 없음"]};

function scrollToStart(element:HTMLDivElement|null) {
  if (element?.parentElement) element.parentElement.scrollTop=0;
}

export function ImportRecords({dataset,label,year,period,allowClear,onClose,onChange}:{
  allowClear:boolean;dataset:ImportDataset; label:string; year:number; period:string; onClose:()=>void; onChange:()=>void;
}) {
  const [query,setQuery]=useState("");
  const [search,setSearch]=useState({q:"",page:0});
  const [data,setData]=useState<RecordPage>();
  const [row,setRow]=useState<RecordPage["rows"][number]>();
  const [patch,setPatch]=useState<Values>({});
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const confirm=useConfirm();
  const toast=useToast();
  const school=dataset==="schoolResults";
  const columns=columnsFor(dataset);
  const changed=Object.fromEntries(Object.entries(patch).filter(([key,v])=>String(row?.[key]??"")!==v));
  const dirty=Object.keys(changed).length>0;
  const refresh=(page=search.page,q=search.q)=>{
    setError(""); setData(undefined); setSearch({q,page});
  };
  useEffect(()=>{
    const controller=new AbortController();
    const params=new URLSearchParams({dataset,year:String(year),period,q:search.q,page:String(search.page)});
    fetch("/api/admin/data-import?"+params,{signal:controller.signal,cache:"no-store"})
      .then(async res=>{
        const body=await res.json();
        if(!res.ok) throw new Error(body.error);
        if(!controller.signal.aborted) setData(body);
      }).catch(()=>{if(!controller.signal.aborted) setError("자료를 읽지 못했습니다. 다시 검색해 주세요.");});
    return ()=>controller.abort();
  },[dataset,year,period,search]);

  function edit(item?:typeof row){
    setError("");setPatch({});setRow(item);
  }
  async function leave(close:boolean){
    if(busy || (dirty && !await confirm({message:"저장하지 않은 수정을 취소할까요?",confirmLabel:"수정 취소"}))) return;
    if(close) onClose(); else edit();
  }
  async function save(action:"edit"|"delete"|"clear"){
    if(!data || busy) return;
    const all=action==="clear";
    const deleting=action!=="edit";
    const target=all ? label+" 전체 "+data.count.toLocaleString()+"건" :
      [row?.school_id,row?.university,row?.department,row?.admission_type,row?.selection_model].filter(Boolean).join(" · ");
    if(!await confirm({message:target+(deleting?"을 삭제할까요?":"의 변경 사항을 저장할까요?")+
      (school?" 저장한 예측값은 유지됩니다. 결과를 바꾸거나 복원하면 직접 연결한 항목을 다시 확인해 주세요.":"")+
      " 최근 변경 이력에서 복원할 수 있습니다.",danger:deleting,confirmLabel:deleting?"삭제하기":"저장하기"})) return;
    setBusy(true); setError("");
    try{
      const res=await fetch("/api/admin/data-import",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({dataset,action,batch:crypto.randomUUID(),year,period,id:row?.id,revision:data.revision,count:data.count,patch:changed})});
      const result=await res.json();
      if(!res.ok) {setError(result.error || "저장하지 못했습니다.");return;}
      toast(deleting?"삭제했습니다.":"수정했습니다.","success");
      onChange();
      if(all || (deleting && data.count===1 && !search.q)) onClose();
      else {edit();refresh(deleting && data.rows.length===1 ? Math.max(0,search.page-1) : search.page);}
    }catch{setError("처리 결과를 확인할 수 없습니다. 창을 닫고 최근 변경 이력을 확인해 주세요.");}
    finally{setBusy(false);}
  }
  return <Modal open title={label+(row?" · 상세 정보":" · 등록 자료")} maxWidth="max-w-4xl" onClose={()=>void leave(true)}
    footer={<div className="w-full space-y-2">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {row ? <>
          <button className={btn+" text-rose-700 mr-auto"} disabled={busy} onClick={()=>save("delete")}>이 항목 삭제</button>
          <button className={btn} disabled={busy} onClick={()=>leave(false)}>목록</button>
          <button className={primary} disabled={busy||!dirty} onClick={()=>save("edit")}>{busy?"반영 중…":"수정 저장"}</button>
        </> : <>
          {allowClear && data && data.count>0 && !search.q && !query && <button className={btn+" text-rose-700 mr-auto"} disabled={busy} onClick={()=>save("clear")}>이 학년도 {period} 전체 삭제</button>}
          <button className={btn} disabled={busy||!data||!search.page} onClick={()=>refresh(search.page-1)}>이전</button>
          {data && <span className="text-sm">{search.page+1} / {Math.max(1,Math.ceil(data.count/pageSize))}</span>}
          <button className={btn} disabled={busy||!data||(search.page+1)*pageSize>=data.count} onClick={()=>refresh(search.page+1)}>다음</button>
        </>}
      </div>
    </div>}>
    {row ? <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" ref={scrollToStart}>
      {columns.map(([key,title])=>{
        const value=String(patch[key]??row[key]??"");
        const update=(v:string)=>setPatch(prev=>({...prev,[key]:v}));
        return <label key={key} className="space-y-1 text-sm font-semibold text-slate-700">
          <span>{title}{Object.hasOwn(changed,key) && <small className="ml-2 text-indigo-700">수정됨</small>}</span>
          {choices[key] ? <select className={input} value={value} onChange={e=>update(e.target.value)}>
            <option value="">미입력</option>{[...new Set([...choices[key],value])].filter(Boolean).map(v=><option key={v}>{v}</option>)}
          </select> : <input className={input} value={value} onChange={e=>update(e.target.value)}/>}
        </label>;
      })}
    </div> : <>
      <form className="flex gap-2" onSubmit={e=>{e.preventDefault();refresh(0,query.trim());}}>
        <input className={input+" flex-1"} aria-label="등록 자료 검색" placeholder={school?"학번, 대학, 학과, 전형, 합격 결과":"대학, 학과, 전형 검색"} value={query} onChange={e=>setQuery(e.target.value)}/>
        <button className={primary} disabled={busy}>검색</button>
        <button className={btn} type="button" disabled={busy} onClick={()=>{setQuery("");refresh(0,"");}}>초기화</button>
      </form>
      {!data ? !error && <p>조회 중…</p> : <>
        <p className="text-sm text-slate-600">{search.q && "검색 결과 · "}{data.count.toLocaleString()}건</p>
        <ul className="divide-y divide-slate-200">
          {data.rows.map(item=><li key={item.id}>
            <button disabled={busy} className="flex w-full items-center justify-between gap-3 py-3 text-left text-sm hover:bg-slate-50" onClick={()=>edit(item)}>
              <span><strong>{[item.school_id,item.university,item.department].filter(Boolean).join(" · ")}</strong>
                <span className="block text-slate-600">{[item.category||item.track,item.admission_type,item.recruitment_group,item.selection_model,
                  school ? item.final_stage||"결과 미입력" : item.enrollment!=null ? "모집 "+item.enrollment+"명":null,
                  item.competition_rate!=null?"경쟁률 "+item.competition_rate+":1":null].filter(Boolean).join(" · ")}</span>
              </span><span className="shrink-0 font-bold text-indigo-700">상세·수정</span>
            </button>
          </li>)}
        </ul>
      </>}
    </>}
  </Modal>;
}
