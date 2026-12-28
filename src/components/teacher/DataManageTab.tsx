"use client";

import { useActiveClass } from "@/components/providers/ActiveClassProvider";
import { useState } from "react";
import { DataImportCard } from "@/components/teacher/DataImportCard";
import { downloadCutoffTemplate, parseAdmissionCutoffExcel } from "@/lib/admission-cutoff-excel";
import { downloadOfferingTemplate, parseAdmissionOfferingExcel } from "@/lib/admission-offering-excel";
import { downloadSchoolResultTemplate, parseSchoolResultsExcel } from "@/lib/school-results-excel";

const admissionYear = (year: number, period: string) => `${year}학년도 ${period}`;
const join = (...parts: (string | number | false | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** 전체관리자 "데이터 관리" 탭. */
export function DataManageTab() {
  const { isAdmin } = useActiveClass();
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
      <DataImportCard
        dataset="cutoffs"
        name="과거 입결"
        scopeLabel={admissionYear}
        downloadTemplate={downloadCutoffTemplate}
        parse={parseAdmissionCutoffExcel}
        describeRow={(row) => join(row.university, row.department, row.admission_type, row.recruitment_group, row.competition_rate && `${row.competition_rate}:1`)}
      />
      <DataImportCard
        dataset="offerings"
        name="모집요강"
        scopeLabel={admissionYear}
        downloadTemplate={downloadOfferingTemplate}
        parse={parseAdmissionOfferingExcel}
        describeRow={(row) => join(row.university, row.department, row.admission_type, row.recruitment_group, row.selection_model,
          row.enrollment != null && `${row.enrollment}명`, row.final_enrollment != null && `최종 ${row.final_enrollment}명`)}
      />
      {isAdmin && <SchoolImport/>}
    </div>
  );
}

export function SchoolImport({locked=false,onChanged,initialFinal=false}:{
  locked?:boolean;onChanged?:()=>void;initialFinal?:boolean;
}) {
  const [year,setYear]=useState(2027);
  const [confirmed,setConfirmed]=useState(initialFinal);
  return <DataImportCard
        key={year + String(confirmed)}
        dataset="schoolResults" onlyYear={locked ? 2026 : undefined} onChanged={onChanged}
        name="우리 학교 합불 · 대교협 수시"
        controls={
          <div className="flex gap-3 items-center flex-wrap text-sm">
            {locked ? <strong>2027학년도 수시</strong> : <select className="border rounded-lg p-2" aria-label="대입 학년도" value={year} onChange={e => { setYear(Number(e.target.value)); setConfirmed(false); }}>
              {[2027, 2026, 2025, 2024, 2023].map(y => <option key={y} value={y}>{y}학년도 ({y - 1}년 지원)</option>)}
            </select>}
            <span className="text-xs text-slate-600">같은 학년도의 자료 전체를 교체합니다. 수시진학관리 원본을 선택하세요.</span>
            <label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /> 충원 발표까지 끝난 확정본</label>
          </div>
        }
        scopeLabel={y => (y + 1) + "학년도 수시"}
        downloadTemplate={downloadSchoolResultTemplate}
        parse={(file) => parseSchoolResultsExcel(file, year - 1, confirmed)}
        describeRow={(row) => join(row.university, row.department, row.admission_type, row.final_stage)}
      />;
}
