import test from "node:test";
import assert from "node:assert/strict";
import { teacherRoleFields, teacherRoles } from "../src/lib/teacher-roles";

const dual = {homeroom:true, administrator:true, grade:3, classNo:2};
test("담임·전체관리자·겸임을 저장한 뒤 다시 열어도 선택 상태 유지",()=>{
  for(const input of [dual,{...dual,homeroom:false},{...dual,administrator:false}]){
    const {fields} = teacherRoleFields(input);
    assert.ok(fields);
    assert.deepEqual(teacherRoles(fields),{homeroom:input.homeroom,administrator:input.administrator});
    assert.equal(fields.grade,input.homeroom ? 3 : null);
    assert.equal(fields.class_no,input.homeroom ? 2 : null);
    assert.equal(fields.admin_mode_enabled,false);
  }
});
test("겸임 유지 시 선택한 모드를 건드리지 않고 해제 시 초기화",()=>{
  assert.ok(!("admin_mode_enabled" in teacherRoleFields(dual,true).fields!));
  const fields=teacherRoleFields({...dual,administrator:false},true).fields!;
  assert.equal(fields.dual_admin,false);
  assert.equal(fields.admin_mode_enabled,false);
});
test("빈 선택, 누락된 반, 잘못된 권한 값 거부",()=>{
  for(const input of [{homeroom:false,administrator:false},{...dual,classNo:null},{...dual,administrator:"false"}]){
    assert.ok(teacherRoleFields(input).error);
  }
});
