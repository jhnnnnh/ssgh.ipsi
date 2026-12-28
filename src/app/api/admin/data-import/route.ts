import { editValues, columnsFor, pageSize, tables, type Values } from "@/lib/import-records";
import type { CutoffModelSourceRow } from "@/lib/admission-cut-model";
import { requireAdmin } from "@/lib/supabase/require-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildAdmissionCutModel, fetchAdmissionCutoffModelSource } from "@/lib/admission-cut-model";
import { validImportScope, type ImportScope } from "@/lib/data-import-excel";
import { importRules, isImportDataset } from "@/lib/data-import-datasets";
import type { ParsedAdmissionCutoffRow } from "@/lib/admission-cutoff-excel";
import type { AdmissionCutModelRow } from "@/lib/database.types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const historyFields = "id,dataset,year,period,filename,added_count,previous_count,merged,applied_at,restored_at";

function failure(error: string, status = 400) {
  return Response.json({ error }, { status });
}

function modelFor(sourceRows:CutoffModelSourceRow[]):AdmissionCutModelRow|null {
  const model=buildAdmissionCutModel(sourceRows);
  if (!model.database.length || !model.bins.length) return null;
  return {id:"current",database:model.database,bins:model.bins,competition_correction:model.competitionCorrection,
    source_row_count:sourceRows.length,source_years:[...new Set(sourceRows.map(r=>r.year))].sort((a,b)=>a-b),
    built_at:new Date().toISOString()};
}

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return failure("권한이 없습니다.", 403);
  const db = createAdminClient();
  const params = new URL(request.url).searchParams;
  const dataset = params.get("dataset");
  if (!isImportDataset(dataset)) return failure("자료 종류를 확인해 주세요.");

  // revision을 먼저 읽는다. 뒤에 건수가 바뀌면 반영 때 revision이 달라 거절된다.
  const { data: state, error: stateError } = await db.from("data_import_state").select("revision").eq("dataset", dataset).single();
  if (stateError) return failure("자료 상태를 불러오지 못했습니다.", 500);
  if (params.has("page")) {
    const year = Number(params.get("year")), period = params.get("period"), page = Number(params.get("page"));
    if (!validImportScope(year,period) || (dataset==="schoolResults" && period!=="수시") ||
        !Number.isSafeInteger(page) || page<0 || page>100000) return failure("조회 범위를 확인해 주세요.");
    const school = dataset==="schoolResults";
    const columns = ["id",...columnsFor(dataset).map(([k])=>k)].join(",");
    let query = db.from(tables[dataset]).select(columns,{count:"exact"});
    query = school ? query.filter("result_year","eq",year) : query.filter("year","eq",year).filter("admission_period","eq",period!);
    const words = (params.get("q") ?? "").trim().slice(0,100).split(/\s+/).filter(Boolean);
    const keys = school ? ["school_id","university","department","admission_type","category","main_type","final_stage"] : ["university","department","admission_type","track"];
    for (const word of words) {
      const safe=word.replace(/[^\p{L}\p{N}-]/gu,"");
      if (!safe) return failure("검색어에 글자나 숫자를 입력해 주세요.");
      query=query.or(keys.map(k=>k+".ilike.*"+safe+"*").join(","));
    }
    const result=await query.order("university").order("department").order("id").range(page*pageSize,(page+1)*pageSize-1);
    if (result.error) return failure("등록 자료를 조회하지 못했습니다.",500);
    return Response.json({rows:result.data,count:result.count,revision:state.revision},{headers:{"Cache-Control":"private, no-store"}});
  }
  const [scopes, history, latest] = await Promise.all([
    db.rpc("data_import_scopes", { p_dataset: dataset }),
    db.from("data_import_history").select(historyFields).eq("dataset", dataset).order("applied_at", { ascending: false }).limit(20),
    db.from("data_import_history").select("id").eq("dataset", dataset).is("restored_at", null).order("applied_at", { ascending: false }).limit(1),
  ]);
  if (scopes.error || history.error || latest.error) return failure("등록 현황을 불러오지 못했습니다.", 500);
  return Response.json({
    revision: state.revision, scopes: scopes.data, history: history.data, restoreId: latest.data[0]?.id ?? null,
  });
}

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin) return failure("권한이 없습니다.", 403);
  const body = await request.json().catch(() => null);
  const dataset = body?.dataset;
  if (!isImportDataset(dataset) || typeof body.batch !== "string" || !uuid.test(body.batch)) {
    return failure("업로드 정보가 올바르지 않습니다.");
  }
  const rules = importRules[dataset] as {
    clean: (input: unknown) => unknown; scope: (row: unknown) => ImportScope; key?: (row: unknown) => string;
  };
  const db = createAdminClient();

  try {
    if (body.action === "edit" || body.action === "delete" || body.action === "clear") {
      const {year,period,revision}=body;
      const all=body.action==="clear";
      const id=all ? null : body.id;
      if (!validImportScope(year,period) || (dataset==="schoolResults" && period!=="수시") ||
        typeof revision!=="string" || !uuid.test(revision) || (!all && (typeof id!=="string" || !uuid.test(id))) || (all && (!Number.isInteger(body.count)||body.count<1))) return failure("작업 범위를 확인해 주세요.");
      let patch: Values|null=null;
      let old:Record<string,unknown>={};
      if(!all){
        const {data:row,error}=await db.from(tables[dataset]).select("*").eq("id",id).maybeSingle();
        if(error || !row || rules.scope(row).year!==year || rules.scope(row).period!==period) return failure("대상 자료를 다시 확인해 주세요.",409);
        old=row;
        if(body.action==="edit"){
          try { patch=editValues(dataset,old,body.patch); }
          catch(err){ return failure((err as Error).message); }
        }
      }
      let modelRow:AdmissionCutModelRow|null=null;
      if(dataset==="cutoffs" && period==="수시"){
        const current=await fetchAdmissionCutoffModelSource(db);
        const source=current.filter(r=>all ? r.year!==year : r.id!==id);
        const next={...old,...patch};
        if(patch && next.track==="교과") source.push(next as CutoffModelSourceRow);
        modelRow=modelFor(source);
        if(!modelRow) return failure("계산기에 필요한 연속 4개년 입결이 사라져 변경할 수 없습니다.");
      }
      const {error}=await db.rpc("manage_imported_records",{p_dataset:dataset,p_actor:admin.id,p_year:year,p_period:period,
        p_revision:revision,p_id:id,p_patch:patch,p_model:modelRow,p_count:all ? body.count : 1});
      if(error?.code==="23505") return failure("같은 전형이 이미 등록되어 있습니다.",409);
      if(error) throw error;
      return Response.json({ok:true});
    }
    if (body.action === "restore") {
      const { error } = await db.rpc("restore_data_import", { p_dataset: dataset, p_batch: body.batch });
      if (error) throw error;
      return Response.json({ restored: true });
    }
    if (body.action === "stage") {
      const { rows, part } = body;
      if (!Number.isInteger(part) || part < 0 || part >= 1000 ||
        !Array.isArray(rows) || rows.length < 1 || rows.length > 500) return failure("업로드 묶음이 올바르지 않습니다.");
      let cleaned;
      try { cleaned = rows.map(rules.clean); }
      catch (error) { return failure((error as Error).message); }
      const { error } = await db.from("data_import_chunks").upsert(
        { dataset, actor: admin.id, batch_id: body.batch, part, rows: cleaned },
        { onConflict: "batch_id,actor,part", ignoreDuplicates: true },
      );
      if (error) throw error;
      return Response.json({ staged: cleaned.length });
    }

    if (body.action === "compare") {
      if (!validImportScope(body.year, body.period)) return failure("저장 범위가 올바르지 않습니다.");
      const { data, error } = await db.rpc("compare_data_import", {
        p_dataset: dataset, p_batch: body.batch, p_actor: admin.id, p_year: body.year, p_period: body.period,
      });
      if (error) throw error;
      return Response.json({ universities: data });
    }

    const { year, period, count, filename, revision } = body;
    const merge = body.merge === true;
    if (body.action !== "apply" || !validImportScope(year, period) || !Number.isInteger(count) ||
      count < 1 || count > 50000 || typeof filename !== "string" ||
      typeof revision !== "string" || !uuid.test(revision)) return failure("저장 범위가 올바르지 않습니다.");

    const { data: applied, error: appliedError } = await db.from("data_import_history")
      .select("added_count,restored_at").eq("id", body.batch).eq("dataset", dataset).maybeSingle();
    if (appliedError) throw appliedError;
    if (applied) {
      if (applied.restored_at) return failure("이미 복원된 업로드입니다.", 409);
      return Response.json({ count: applied.added_count });
    }

    const { data: parts, error: partsError } = await db.from("data_import_chunks").select("part,rows")
      .eq("batch_id", body.batch).eq("actor", admin.id).eq("dataset", dataset).order("part");
    if (partsError) throw partsError;
    const rows = parts.flatMap((part) => part.rows);
    if (parts.some((part, index) => part.part !== index) || rows.length !== count ||
      rows.some((row) => rules.scope(row).year !== year || rules.scope(row).period !== period) ||
      (rules.key && new Set(rows.map(rules.key)).size !== count)) return failure("파일의 건수·학년도·중복 여부를 확인해 주세요.");

    let modelRow: AdmissionCutModelRow | null = null;
    if (dataset === "cutoffs" && period === "수시") {
      const existing = await fetchAdmissionCutoffModelSource(db);
      const incoming = (rows as ParsedAdmissionCutoffRow[]).filter((row) => row.track === "교과");
      // 일부만 추가·수정이면 그 학년도에서 파일에 있는 전형만 바뀐다(DB의 match_key와 같은 기준).
      const nameKey = (row: Pick<ParsedAdmissionCutoffRow, "university" | "department" | "admission_type">) =>
        JSON.stringify([row.university, row.department, row.admission_type]);
      const incomingNames = new Set(incoming.map(nameKey));
      const sourceRows = existing
        .filter((row) => row.year !== year || (merge && !incomingNames.has(nameKey(row)))).concat(incoming);
      modelRow=modelFor(sourceRows);
      if(!modelRow) return failure("교체 후 계산기에 필요한 연속 4개년 교과 입결이 부족합니다.");
    }
    const { data, error } = await db.rpc("apply_data_import", {
      p_dataset: dataset, p_batch: body.batch, p_actor: admin.id, p_year: year, p_period: period,
      p_filename: filename.slice(0, 255), p_count: count, p_revision: revision, p_model: modelRow, p_merge: merge,
    });
    if (error) throw error;
    return Response.json({ count: data });
  } catch (error) {
    const dbError = error as { code?: string; message?: string };
    // DB 오류의 details에는 행 값이 들어갈 수 있어 코드와 메시지만 남긴다.
    console.error("[data-import]", dataset, body.action, dbError.code, dbError.message);
    if (dbError.code === "P0001" && dbError.message) return failure(dbError.message, 409);
    return failure("자료를 반영하지 못했습니다. 등록 이력에서 반영 여부를 확인해 주세요.", 500);
  }
}
