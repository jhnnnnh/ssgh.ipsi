"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/providers/ToastProvider";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import type { AdmissionMode } from "@/lib/database.types";

type Entry = { item_id: string; label: string; stamp: string };
type Props = { reload: () => void } & (
  { studentId: string; mode: AdmissionMode } | { grade: number; classNo: number }
);

export function Archive(props: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const cards = "studentId" in props;
  const title = cards ? "원서 휴지통" : "학생 보관함";

  async function open() {
    setBusy(true);
    const { data, error } = await createClient().rpc("archive_list", cards
      ? { sid: props.studentId, period: props.mode, gr: null, cl: null }
      : { sid: null, period: null, gr: props.grade, cl: props.classNo });
    setBusy(false);
    if (error) toast(title + "을 열지 못했습니다.", "error");
    else setEntries(data);
  }

  async function change(entry: Entry, operation: "restore" | "purge") {
    const purge = operation === "purge";
    if (purge && !(await confirm({
      message: entry.label + (cards ? " 원서와 연결된 일정" : " 학생 계정과 원서 등 연결된 자료") + "을 영구 삭제할까요? 복원할 수 없습니다.",
      confirmLabel: "영구 삭제", danger: true,
    }))) return;
    setBusy(true);
    const { error } = await createClient().rpc("archive_change", {
      sid: cards ? props.studentId : entry.item_id, cid: cards ? entry.item_id : null,
      operation, expected: entry.stamp,
    });
    setBusy(false);
    if (error) toast("처리하지 못했습니다. 보관 목록을 다시 확인해 주세요.", "error");
    else toast(purge ? "영구 삭제했습니다." : "복원했습니다.", "success");
    props.reload();
    await open();
  }

  return (
    <div className="relative">
      <button type="button" className="text-xs font-bold text-slate-600 whitespace-nowrap" disabled={busy}
        aria-expanded={!!entries} onClick={() => entries ? setEntries(null) : void open()}>{title}</button>
      {entries && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/40 p-4"
          onClick={() => !busy && setEntries(null)} onKeyDown={e => e.key === "Escape" && !busy && setEntries(null)}>
          <section role="dialog" aria-label={title} onClick={e => e.stopPropagation()}
            className="max-h-[80dvh] overflow-auto w-full max-w-lg rounded-xl bg-white p-5 shadow-xl text-sm text-slate-800">
            <div className="flex justify-between mb-4"><strong>{title}</strong>
              <button autoFocus disabled={busy} onClick={() => setEntries(null)}>닫기</button></div>
            {!entries.length && <p>보관된 항목이 없습니다.</p>}
            {entries.map(entry => (
              <div key={entry.item_id} className="flex items-center gap-3 py-3 border-t border-slate-200">
                <div className="flex-1">{entry.label || "이름 없는 원서"}
                  <div className="text-xs text-slate-500">{new Date(entry.stamp).toLocaleString("ko-KR")}</div></div>
                <button disabled={busy} className="text-indigo-700" onClick={() => change(entry,"restore")}>복원</button>
                <button disabled={busy} className="text-rose-700" onClick={() => change(entry,"purge")}>영구 삭제</button>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
