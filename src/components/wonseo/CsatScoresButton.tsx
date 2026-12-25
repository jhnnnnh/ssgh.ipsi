"use client";

import { useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/providers/ToastProvider";
import { createClient } from "@/lib/supabase/client";
import {
  CSAT_ROWS,
  csatSummary,
  csatToForm,
  fieldKey,
  parseCsatForm,
  type CsatForm,
  type CsatRow,
} from "@/lib/csat-scores";
import type { StudentCsatScores } from "@/lib/database.types";

const FIELD_CLASS =
  "w-full min-w-0 bg-slate-50 border border-slate-300 rounded-lg px-2 py-2 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500";

/**
 * 정시원서 화면의 "수능 성적" 버튼과 입력 창. 학생 화면과 교사 화면(선택한 학생)이 같은 성적표를 쓴다.
 * 볼 수 있는 범위는 DB가 막는다(본인·그 반 담임·전체관리자).
 */
export function CsatScoresButton(props: {
  studentId: string;
  /** 성적을 불러오거나 저장할 때마다 알려 준다. 리렌더마다 바뀌지 않는 함수여야 한다. */
  onScores?: (studentId: string, scores: StudentCsatScores | null) => void;
}) {
  // 학생을 바꾸면 이전 학생의 성적이 남지 않게 통째로 새로 만든다.
  return <CsatScores key={props.studentId} {...props} />;
}

function CsatScores({ studentId, onScores }: Parameters<typeof CsatScoresButton>[0]) {
  const showToast = useToast();
  const [saved, setSaved] = useState<StudentCsatScores | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [form, setForm] = useState<CsatForm>(() => csatToForm(null));
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    createClient()
      .from("student_csat_scores")
      .select("*")
      .eq("student_id", studentId)
      .maybeSingle()
      .then(({ data, error: loadError }) => {
        if (!active) return;
        setSaved(data);
        setStatus(loadError ? "error" : "ready");
        if (!loadError) onScores?.(studentId, data);
      });
    return () => {
      active = false;
    };
  }, [studentId, onScores]);

  function openEditor() {
    // 못 불러온 상태에서 빈 칸을 저장하면 기존 성적을 지우게 되므로 열지 않는다.
    if (status !== "ready") {
      showToast(
        status === "error" ? "수능 성적을 불러오지 못했습니다. 새로고침해 주세요." : "수능 성적을 불러오는 중이에요.",
        "error",
      );
      return;
    }
    setForm(csatToForm(saved));
    setError(null);
    setOpen(true);
  }

  async function save() {
    let values: Partial<StudentCsatScores>;
    try {
      values = parseCsatForm(form);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    setError(null);
    setSaving(true);
    const { data, error: saveError } = await createClient()
      .from("student_csat_scores")
      .upsert(
        { ...values, student_id: studentId, updated_at: new Date().toISOString() },
        { onConflict: "student_id" },
      )
      .select("*")
      .single();
    setSaving(false);
    if (saveError || !data) {
      setError("저장하지 못했습니다. 다시 시도해 주세요.");
      return;
    }
    setSaved(data);
    onScores?.(studentId, data);
    setOpen(false);
    showToast("수능 성적을 저장했습니다.", "success");
  }

  const summary = csatSummary(saved);
  const set = (key: keyof CsatForm, value: string) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <>
      <button
        type="button"
        onClick={openEditor}
        className="shrink-0 whitespace-nowrap text-xs font-bold px-2.5 py-1 rounded-full border border-slate-300 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-600 transition flex items-center gap-1"
      >
        <ClipboardList className="w-3 h-3" aria-hidden="true" />
        수능 성적
        {summary ? ` ${summary}` : status === "ready" ? " 입력" : ""}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="수능 성적"
        footer={
          <>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition disabled:opacity-60"
            >
              {saving ? "저장 중..." : "저장하기"}
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-500">
          성적표에 있는 값을 그대로 적어 주세요. 학생 본인과 담임 선생님, 전체관리자만 볼 수 있어요.
        </p>
        <div className="divide-y divide-slate-100">
          {CSAT_ROWS.map((row) => (
            <ScoreRow key={row.key} row={row} form={form} onChange={set} />
          ))}
        </div>
        {error && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
            {error}
          </p>
        )}
      </Modal>
    </>
  );
}

function ScoreRow({
  row,
  form,
  onChange,
}: {
  row: CsatRow;
  form: CsatForm;
  onChange: (key: keyof CsatForm, value: string) => void;
}) {
  const input = (kind: "standard" | "percentile" | "grade", label: string) => {
    const key = fieldKey(row, kind);
    return (
      <label className="block min-w-0 text-xs font-semibold text-slate-500">
        {label}
        <input
          value={form[key]}
          onChange={(e) => onChange(key, e.target.value)}
          inputMode="numeric"
          maxLength={3}
          aria-label={`${row.label} ${label}`}
          className={FIELD_CLASS}
        />
      </label>
    );
  };
  return (
    <div className="space-y-1.5 py-3">
      <p className="text-sm font-bold text-slate-800">{row.label}</p>
      <div className="grid grid-cols-6 gap-2">
        {row.subjects && (
          <label
            className={`block min-w-0 text-xs font-semibold text-slate-500 ${row.standardMax ? "col-span-3" : "col-span-4"}`}
          >
            과목
            <select
              value={form[fieldKey(row, "subject")]}
              onChange={(e) => onChange(fieldKey(row, "subject"), e.target.value)}
              aria-label={`${row.label} 과목`}
              className={FIELD_CLASS}
            >
              <option value="">선택</option>
              {row.subjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
        {row.standardMax && input("standard", "표준점수")}
        {row.standardMax && input("percentile", "백분위")}
        {input("grade", "등급")}
      </div>
    </div>
  );
}
