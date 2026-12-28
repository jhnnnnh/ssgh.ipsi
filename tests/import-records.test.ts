import assert from "node:assert/strict";
import test from "node:test";
import { editValues, type Values } from "../src/lib/import-records";

const sample={year:2026,admission_period:"수시",university:"가상대",department:"수학과",track:"교과",admission_type:"일반"};
test("입결 수정은 바뀐 값만 반환하며 학년도·기본 키는 변경하지 않는다",()=>{
  assert.deepEqual(editValues("cutoffs",sample,{grade_50:" 1.45 "}),{grade_50:"1.45"});
  const invalid:Values[]=[{year:2027},{id:"a"},{grade_50:"12"}];
  for(const patch of invalid)
    assert.throws(()=>editValues("cutoffs",sample,patch));
});
test("모집요강 전형 변경 시 전형 코드도 갱신하고 원본 열은 보존",()=>{
  const patch=editValues("offerings",{...sample,track:"학생부교과",selection_model:"일괄합산",min_standard_applied:"N",raw:{a:1}},{department:"영어과"});
  assert.ok(String(patch.offering_code).includes("영어과"));
  assert.ok(!("raw" in patch));
});
test("합불 정보의 학번·환산등급·결과를 검증하고 확정 여부는 개별 편집하지 않는다",()=>{
  const row={...sample,result_year:2026,confirmed:true};
  assert.deepEqual(editValues("schoolResults",row,{converted_grade:"2.4",final_stage:"충원합격"}),{converted_grade:2.4,final_stage:"충원합격"});
  assert.throws(()=>editValues("schoolResults",row,{school_id:"010"}));
  assert.throws(()=>editValues("schoolResults",row,{converted_grade:"11"}));
  assert.throws(()=>editValues("schoolResults",row,{confirmed:"true"}));
});
