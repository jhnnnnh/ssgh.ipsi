"use client";

import { useEffect, useState } from "react";
import { ImportRecords } from "./ImportRecords";
import { Database, Download, Upload } from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import type { ParsedImport } from "@/lib/data-import-excel";
import { importRules, type ImportDataset, type ImportRows } from "@/lib/data-import-datasets";
import type { Database as DatabaseTypes } from "@/lib/database.types";

type HistoryItem = DatabaseTypes["public"]["Tables"]["data_import_history"]["Row"];
type Comparison = DatabaseTypes["public"]["Functions"]["compare_data_import"]["Returns"];
type Summary = {
  revision: string;
  scopes: { year: number; period: string; row_count: number }[];
  history: HistoryItem[];
  restoreId: string | null;
};
const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul",
});
const buttonClass = "inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50";
const encoder = new TextEncoder();

async function request<T>(dataset: ImportDataset, body?: object): Promise<T> {
  const response = await fetch(body ? "/api/admin/data-import" : `/api/admin/data-import?dataset=${dataset}`, body && {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataset, ...body }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? "등록 요청을 처리하지 못했습니다.");
  return data;
}

/** 표준 양식 → 파일 선택 → 미리보기 → 반영 → 이력·복원. 데이터 관리의 자료 3종이 같이 쓴다. */
export function DataImportCard<D extends ImportDataset>({
  dataset, name, controls, onChanged, onlyYear, scopeLabel, downloadTemplate, parse, describeRow,
}: {
  dataset: D;
  name: string;
  /** 파일을 고르기 전에 정해야 하는 입력(예: 지원 연도). */
  controls?: React.ReactNode;
  onChanged?: () => void;
  onlyYear?: number;
  scopeLabel: (year: number, period: string) => string;
  downloadTemplate: () => Promise<void>;
  parse: (file: File) => Promise<ParsedImport<ImportRows[D]>>;
  describeRow: (row: ImportRows[D]) => string;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [scope,setScope]=useState<Summary["scopes"][number]>();
  const [summary, setSummary] = useState<Summary>();
  const [summaryError, setSummaryError] = useState("");
  const [preview, setPreview] = useState<ParsedImport<ImportRows[D]> & {
    filename: string; previous?: { count: number; revision: string };
    /** 일부만 추가·수정: 올려 둔 묶음과 현재 자료를 비교한 결과. */
    merge?: { batch: string; universities: Comparison };
  }>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const scopeOf = (row: ImportRows[D]) => importRules[dataset].scope(row);

  async function reload() {
    try {
      setSummary(await request<Summary>(dataset));
      setSummaryError("");
    } catch (error) {
      setSummaryError((error as Error).message);
    }
  }

  useEffect(() => {
    let active = true;
    request<Summary>(dataset).then((data) => {
      if (active) setSummary(data);
    }).catch((error: Error) => {
      if (active) setSummaryError(error.message);
    });
    return () => { active = false; };
  }, [dataset]);

  async function selectFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setPreview(undefined);
    setBusy("엑셀 검증 중…");
    try {
      const result = await parse(file);
      setPreview({ ...result, filename: file.name });
      if (result.errorCount) return;
      if (result.rows.length > 50000) throw new Error("한 파일에는 최대 50,000건까지 등록할 수 있습니다.");
      const { year, period } = scopeOf(result.rows[0]);
      const current = await request<Summary>(dataset);
      setSummary(current);
      const count = current.scopes.find((scope) => scope.year === year && scope.period === period)?.row_count ?? 0;
      setPreview({ ...result, filename: file.name, previous: { count, revision: current.revision } });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function stageRows(rows: ImportRows[D][]) {
    const batch = crypto.randomUUID();
    let offset = 0;
    let part = 0;
    while (offset < rows.length) {
      const chunk = [];
      let size = 0;
      while (offset < rows.length && chunk.length < 500 && size < 2_900_000) {
        const row = rows[offset++];
        chunk.push(row);
        size += encoder.encode(JSON.stringify(row)).length + 1;
      }
      setBusy(`업로드 준비 중 · ${offset.toLocaleString()} / ${rows.length.toLocaleString()}`);
      await request(dataset, { action: "stage", batch, part: part++, rows: chunk });
    }
    return batch;
  }

  async function compare() {
    if (!preview?.previous || busy) return;
    setError("");
    try {
      const batch = await stageRows(preview.rows);
      setBusy("현재 자료와 비교하는 중…");
      const { universities } = await request<{ universities: Comparison }>(dataset, {
        action: "compare", batch, ...scopeOf(preview.rows[0]),
      });
      setPreview({ ...preview, merge: { batch, universities } });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function apply() {
    if (!preview?.previous || busy) return;
    const { rows, filename, previous, merge } = preview;
    const { year, period } = scopeOf(rows[0]);
    setBusy("등록 확인 중…");
    setError("");
    try {
      const label = `${scopeLabel(year, period)} ${name}`;
      const ok = await confirm({
        message: merge
          ? `${label}에서 파일에 있는 전형만 추가·수정할까요? 나머지는 그대로 둡니다.`
          : previous.count
          ? `${label} ${previous.count.toLocaleString()}건을 새 파일 ${rows.length.toLocaleString()}건으로 교체할까요?`
          : `${label} ${rows.length.toLocaleString()}건을 등록할까요?`,
        confirmLabel: "반영하기", danger: !merge && previous.count > 0,
      });
      if (!ok) return;
      const batch = merge?.batch ?? await stageRows(rows);
      setBusy("자료를 반영하는 중…");
      const result = await request<{ count: number }>(dataset, {
        action: "apply", batch, filename, year, period, count: rows.length, revision: previous.revision, merge: !!merge,
      });
      toast(`${name} ${result.count.toLocaleString()}건을 반영했습니다.`, "success");
      setPreview(undefined);
      onChanged?.();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      await reload();
      setBusy("");
    }
  }

  async function restore(item: HistoryItem) {
    if (busy) return;
    setBusy("복원 확인 중…");
    setError("");
    try {
      if (!await confirm({
        message: `${scopeLabel(item.year, item.period)} ${name} 자료를 이 변경 전 상태로 되돌릴까요?`,
        confirmLabel: "복원하기", danger: true,
      })) return;
      setBusy("복원 중…");
      await request(dataset, { action: "restore", batch: item.id });
      toast(`이전 ${name} 자료를 복원했습니다.`, "success");
      setPreview(undefined);
      onChanged?.();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      await reload();
      setBusy("");
    }
  }

  async function download() {
    try { await downloadTemplate(); }
    catch { setError("양식을 다운로드하지 못했습니다."); }
  }

  // 같은 전형을 찾을 기준이 있는 자료에, 이미 등록된 것이 있을 때만 일부 수정을 고를 수 있다.
  const canMerge = !!importRules[dataset].key && !!preview?.previous?.count;
  const previewScope = preview?.rows[0] && scopeOf(preview.rows[0]);

  const scopes=summary?.scopes.filter(s=>onlyYear==null || s.year===onlyYear) ?? [];
  const history=summary?.history.filter(h=>onlyYear==null || h.year===onlyYear) ?? [];
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="flex items-center gap-2 font-bold text-slate-900">
        <Database className="size-4" /> {name}
      </h3>
      {summary && (scopes.length>0 || !onlyYear) && (
        <ul className="divide-y divide-slate-100 border-y border-slate-200 text-sm text-slate-600" aria-label={`${name} 등록 상태`}>
          {scopes.length === 0 && <li>등록된 자료가 없습니다.</li>}
          {scopes.map((scope) => (
            <li key={`${scope.year}${scope.period}`} className="flex items-center justify-between gap-2 py-2">
              <span>
              {scopeLabel(scope.year, scope.period)} <b className="text-slate-900">{scope.row_count.toLocaleString()}건</b></span>
              <button type="button" className="shrink-0 rounded-lg px-2 py-1.5 font-bold text-indigo-700 hover:bg-slate-50"
                disabled={!!busy} onClick={()=>setScope(scope)}>조회·관리</button>
            </li>
          ))}
        </ul>
      )}
      {scope && <ImportRecords dataset={dataset} label={name+" · "+scopeLabel(scope.year,scope.period)}
        allowClear={!onlyYear} year={scope.year} period={scope.period} onClose={()=>setScope(undefined)}
        onChange={()=>{setPreview(undefined); void reload();onChanged?.();}}/>}
      {controls}
      <div className="flex flex-wrap gap-2">
        {!onlyYear && <button type="button" className={buttonClass} onClick={download}>
          <Download className="size-4" /> 표준 양식
        </button>}
        <label className={`${buttonClass} relative focus-within:ring-2 focus-within:ring-indigo-500 ${busy ? "opacity-50" : "cursor-pointer"}`}>
          <Upload className="size-4" /> {onlyYear ? "대교협 엑셀 선택" : "엑셀 선택"}
          <input aria-label={`${name} 엑셀 선택`} type="file" accept=".xlsx" disabled={!!busy} onChange={selectFile} className="sr-only" />
        </label>
      </div>
      {busy && <p role="status" className="text-sm text-slate-600">{busy}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {summaryError && <p role="alert" className="text-sm text-red-700">{summaryError}</p>}
      {preview && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="break-all text-sm font-semibold">{preview.filename}</p>
          {preview.errorCount > 0 ? (
            <div role="alert" className="space-y-1 text-sm text-red-700">
              <p>오류 {preview.errorCount.toLocaleString()}건을 수정한 뒤 다시 올려 주세요.</p>
              <ul>{preview.errors.map((line) => <li key={line}>{line}</li>)}</ul>
              {preview.errorCount > preview.errors.length && <p>처음 {preview.errors.length}건을 표시했습니다.</p>}
            </div>
          ) : (
            <>
              <p className="text-sm">
                {previewScope && scopeLabel(previewScope.year, previewScope.period)} · 새 파일 {preview.rows.length.toLocaleString()}건
                {preview.previous && ` · 기존 ${preview.previous.count.toLocaleString()}건`}
              </p>
              {preview.notes?.map((note) => <p key={note} className="text-sm text-amber-700">{note}</p>)}
              <ul className="text-sm text-slate-600">
                {preview.rows.slice(0, 5).map((row, index) => <li key={index}>{describeRow(row)}</li>)}
              </ul>
              {preview.merge ? (
                <MergeSummary universities={preview.merge.universities} existing={preview.previous?.count ?? 0} />
              ) : canMerge && (
                <p className="text-sm text-slate-600">
                  전체 교체는 파일에 없는 기존 자료를 지웁니다. 일부 대학·전형만 담은 파일이면 ‘일부만 추가·수정’을 고르세요.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {preview.merge ? (
                  <>
                    <button type="button" disabled={!!busy} onClick={apply} className={`${buttonClass} bg-indigo-700 text-white`}>추가·수정 반영</button>
                    <button type="button" disabled={!!busy} onClick={() => setPreview({ ...preview, merge: undefined })} className={buttonClass}>뒤로</button>
                  </>
                ) : canMerge ? (
                  <>
                    <button type="button" disabled={!!busy} onClick={compare} className={buttonClass}>일부만 추가·수정</button>
                    <button type="button" disabled={!!busy} onClick={apply} className={buttonClass}>전체 교체</button>
                  </>
                ) : (
                  <button type="button" disabled={!!busy || !preview.previous} onClick={apply} className={`${buttonClass} bg-indigo-700 text-white`}>이 자료 반영</button>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {summary && history.length > 0 && (
        <details className="border-t border-slate-200 pt-3">
          <summary className="cursor-pointer text-sm font-semibold">최근 변경 이력</summary>
          <ul className="mt-2 divide-y divide-slate-200">
            {history.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 break-words">
                  {dateFormat.format(new Date(item.applied_at))} · {scopeLabel(item.year, item.period)} · {item.added_count || item.previous_count}건{item.merged && !item.filename.startsWith("개별 ") && " 추가·수정"} · {item.filename}
                  {item.restored_at && " · 복원됨"}
                </span>
                {item.id === summary.restoreId && (
                  <button type="button" disabled={!!busy} className={buttonClass} onClick={() => restore(item)}>이전 자료 복원</button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function MergeSummary({ universities, existing }: { universities: Comparison; existing: number }) {
  const sum = (key: "added" | "replaced" | "replacing" | "cleared") => universities.reduce((total, row) => total + row[key], 0);
  const cleared = sum("cleared");
  return (
    <div className="space-y-2 text-sm">
      <p>
        새로 추가 <b>{sum("added").toLocaleString()}건</b> · 수정 <b>기존 {sum("replaced").toLocaleString()}건 → {sum("replacing").toLocaleString()}건</b>
        {" "}· 그대로 <b>{(existing - sum("replaced")).toLocaleString()}건</b>
      </p>
      {cleared > 0 && (
        <p className="text-amber-700">수정되는 기존 {cleared.toLocaleString()}건은 값이 있던 칸이 파일에서 빈칸이라 지워집니다. 의도한 것인지 확인해 주세요.</p>
      )}
      <ul className="max-h-48 overflow-y-auto text-slate-600">
        {universities.map((row) => (
          <li key={row.university}>
            {row.university} · 추가 {row.added.toLocaleString()} · 수정 {row.replacing.toLocaleString()}
            {row.cleared > 0 && ` · 빈칸으로 바뀜 ${row.cleared.toLocaleString()}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
