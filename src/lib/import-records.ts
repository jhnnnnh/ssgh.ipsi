import { cutoffColumns } from "./admission-cutoff-excel";
import { offeringColumns } from "./admission-offering-excel";
import { schoolResultColumns } from "./school-results-excel";
import { importRules, type ImportDataset } from "./data-import-datasets";

export const tables = {cutoffs:"admission_cutoffs", offerings:"admission_offerings", schoolResults:"school_admission_results"} as const;
export type Values = Record<string,string|number|null>;
export type RecordPage = { rows:(Values & {id:string})[]; count:number; revision:string };
export const pageSize=20;
export function columnsFor(dataset:ImportDataset) {
  const fields = dataset==="cutoffs" ? cutoffColumns : dataset==="offerings" ? offeringColumns :
    {school_id:"학번",category:"전형유형",main_type:"전형명(대)",converted_grade:"내등급(환산)",registration:"등록여부",...schoolResultColumns};
  return Object.entries(fields).filter(([key])=>!["year","admission_period","result_year"].includes(key));
}

export function editValues(dataset:ImportDataset, original:Record<string,unknown>, patch:Values) {
  const labels = new Map<string,string>(columnsFor(dataset));
  if (!patch || !Object.keys(patch).length || Object.keys(patch).some(k=>!labels.has(k))) throw new Error("수정할 항목을 확인해 주세요.");
  const input = {...original,...patch};
  for (const key of ["converted_grade","gpa"]) {
    const v=patch[key];
    if (v!=null && String(v).trim() && !(Number(v)>=1 && Number(v)<=9)) throw new Error(labels.get(key)+"은 1~9 사이로 입력해 주세요.");
  }
  const clean:Record<string,unknown> = importRules[dataset].clean(input);
  const out:Values = {};
  for(const k of Object.keys(patch)) out[k]=clean[k] as Values[string];
  if(dataset==="offerings" && ["university","department","track","admission_type","recruitment_group","plan_kind","selection_model"].some(k=>Object.hasOwn(out,k)))
    out.offering_code=String(clean.offering_code);
  return out;
}
