"use client";

import { useState } from "react";
import { DataImportCard } from "@/components/teacher/DataImportCard";
import { downloadCutoffTemplate, parseAdmissionCutoffExcel } from "@/lib/admission-cutoff-excel";
import { downloadOfferingTemplate, parseAdmissionOfferingExcel } from "@/lib/admission-offering-excel";
import { downloadSchoolResultTemplate, parseSchoolResultsExcel } from "@/lib/school-results-excel";

const admissionYear = (year: number, period: string) => `${year}학년도 ${period}`;
const join = (...parts: (string | number | false | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** 전체관리자 "데이터 관리" 탭. */
export function DataManageTab() {
  const [resultYear, setResultYear] = useState(String(new Date().getFullYear() - 1));
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
      <DataImportCard
        dataset="cutoffs"
        name="과거 입결"
        description="표준 양식에 한 학년도의 수시 또는 정시 입결을 채워 올려 주세요. 전체 교체와 일부만 추가·수정 중에 고를 수 있습니다."
        scopeLabel={admissionYear}
        downloadTemplate={downloadCutoffTemplate}
        parse={parseAdmissionCutoffExcel}
        describeRow={(row) => join(row.university, row.department, row.admission_type, row.recruitment_group, row.competition_rate && `${row.competition_rate}:1`)}
      />
      <DataImportCard
        dataset="offerings"
        name="모집요강"
        description="표준 양식에 한 학년도의 수시 또는 정시 모집요강을 채워 올려 주세요. 전체 교체와 일부만 추가·수정 중에 고를 수 있습니다. 원서 카드는 가장 최근 학년도의 수시 자료를 씁니다."
        scopeLabel={admissionYear}
        downloadTemplate={downloadOfferingTemplate}
        parse={parseAdmissionOfferingExcel}
        describeRow={(row) => join(row.university, row.department, row.admission_type, row.recruitment_group, row.selection_model,
          row.enrollment != null && `${row.enrollment}명`, row.final_enrollment != null && `최종 ${row.final_enrollment}명`)}
      />
      <DataImportCard
        dataset="schoolResults"
        name="우리 학교 합불"
        description="학교가 가진 수시 결과 엑셀을 그대로 골라도 됩니다. 반·번호·이름은 읽거나 저장하지 않으니, 원본을 외부 AI에 올리지 마세요."
        controls={
          <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700">
            지원 연도
            <input
              type="number"
              inputMode="numeric"
              value={resultYear}
              onChange={(event) => setResultYear(event.target.value)}
              className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-sm font-normal"
            />
            <span className="font-normal text-slate-500">원서를 접수한 해 (예: 2025년 3학년 결과 → 2025)</span>
          </label>
        }
        scopeLabel={(year) => `${year}년 지원`}
        downloadTemplate={downloadSchoolResultTemplate}
        parse={(file) => parseSchoolResultsExcel(file, Number(resultYear))}
        describeRow={(row) => join(row.university, row.department, row.admission_type, row.final_stage)}
      />
    </div>
  );
}
