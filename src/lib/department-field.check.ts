// 실행: npx tsx src/lib/department-field.check.ts
import assert from "node:assert/strict";
import { departmentFields } from "./department-field";

const cases: Record<string, string> = {
  국어국문학과: "인문", 역사고고미술사학과: "인문", 해양영어영문학과: "인문",
  군사학과: "사회·상경", AI융합경영학과: "사회·상경", 인공지능파이낸스학과: "사회·상경", 해양경찰학부: "사회·상경",
  국어교육과: "교육", 체육교육과: "교육",
  생명과학과: "자연", 외식조리학과: "자연", AI수리학과: "자연",
  산업경영공학과: "공학·IT", 스마트가전공학과: "공학·IT", "건축・도시환경학부": "공학·IT",
  간호학과: "의약·보건", 수의예과: "의약·보건", 반려동물보건학과: "의약·보건",
  디자인비즈니스학과: "예체능", 스포츠재활학과: "예체능",
  자유전공학부: "자유전공", 자기설계전공학부: "자유전공", 공학계열자율전공학부: "자유전공,공학·IT",
  인문사회자율전공학부: "자유전공,인문,사회·상경", "항공서비스전공(자유전공)": "사회·상경",
};
for (const [name, expected] of Object.entries(cases)) assert.equal(departmentFields(name).join(), expected, name);
console.log("department-field ok");
