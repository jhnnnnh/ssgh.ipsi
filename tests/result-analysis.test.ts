import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { parseSchoolResultsExcel, cleanSchoolResultRow } from "../src/lib/school-results-excel";
import { duplicateTargets, pendingTargets, readTargets } from "../src/lib/forecast-batch";
import { matchForecasts, probabilityBands, summarize } from "../src/lib/result-analysis";
import type { Forecast, ForecastLink, SchoolAdmissionResult } from "../src/lib/database.types";

test("대교협 2행 제목과 반·번호를 읽고 이름은 보내지 않는다", async () => {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet("수시");
  s.addRow(["학년","반","번호","이름","대학명","모집단위","전형유형","최종단계","내등급(환산)","성적"]);
  s.addRow([,,,,,,,,,"일반등급"]);
  s.addRow([3,"02",7,"가상학생","가상대학교(부산)","수학과","학생부위주(교과)","충원합격",2.14]);
  const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
  const parsed = await parseSchoolResultsExcel(new File([bytes],"test.xlsx"),2025,true);
  assert.equal(parsed.errorCount,0);
  assert.equal(parsed.rows.length,1);
  assert.ok(!JSON.stringify(parsed).includes("가상학생"));
  const row = cleanSchoolResultRow(parsed.rows[0]);
  assert.deepEqual([row.school_id,row.confirmed,row.converted_grade,row.result_year],["30207",true,2.14,2025]);
});

const f = { student_id:"30101",source_id:"a",university:"가상대",department:"수학과",admission_type:"일반전형",probability:20 } as Forecast;
const r = { id:"1",school_id:f.student_id,university:"가상대학교(부산)",department:f.department,admission_type:f.admission_type,category:"학생부위주(교과)",final_stage:"충원합격",confirmed:true,result_year:2026 } as SchoolAdmissionResult;
test("다른 학번·학년도·전형, 잠정 결과 및 중복은 자동 연결하지 않는다",()=>{
  for (const change of [{school_id:"30201"},{result_year:2025},{category:"학생부종합"},{confirmed:false},{admission_type:"지역인재"}])
    assert.equal(matchForecasts([f],[{...r,...change}],[])[0].result,undefined);
  const two=[r,{...r,id:"2"}];
  assert.equal(matchForecasts([f],two,[])[0].result,undefined);
  assert.equal(matchForecasts([f],two,[{source_id:"a",result_id:"2"} as ForecastLink])[0].result?.id,"2");
  assert.ok(matchForecasts([f,{...f,source_id:"b"}],[r],[]).every(m=>!m.result));
});
test("확정본 재등록 시 행 번호가 바뀌어도 기존 예측 유지",()=>{
  const updated = {...r,id:"changed"};
  assert.deepEqual(readTargets([updated,{...r,result_year:2025},{...r,category:"학생부종합"}]),[updated]);
  assert.equal(pendingTargets([updated],[f],new Set()).length,0);
  assert.equal(matchForecasts([f],[updated],[])[0].result?.id,"changed");
  assert.equal(duplicateTargets([r,updated]).size,2);
});
test("구간 경계, 충원, 결과 미입력 및 동일 학생 복수 합격",()=>{
  const cards=[0,20,40,60,80,100].map((probability,i)=>({...f,probability,student_id:String(i)}));
  const rows=cards.map((c,i)=>({...r,school_id:c.student_id,id:String(i),final_stage:i===4?null:r.final_stage}));
  const matches=matchForecasts(cards,rows,[]);
  const bands=probabilityBands(matches,20);
  assert.equal(probabilityBands(matches).length,10);
  for(const size of [5,10,20] as const){
    const groups=probabilityBands(matches,size);
    assert.equal(groups.length,100/size);
    assert.equal(groups.reduce((n,b)=>n+b.count,0),cards.length);
    assert.equal(groups.at(-1)?.end,100);
    assert.equal(groups.at(-1)?.mean,100);
  }
  assert.deepEqual(bands.map(b=>b.count),[1,1,1,1,2]);
  assert.deepEqual([bands[4].n,bands[4].actual,bands[4].mean],[1,100,100]);
  assert.equal(summarize([r,{...r,id:"2"}]).multiple,1);
});
