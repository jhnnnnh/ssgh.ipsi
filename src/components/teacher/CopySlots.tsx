"use client";

import { useState } from "react";
import { CalendarPicker } from "@/components/ui/DatePicker";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/providers/ToastProvider";
import { createClient } from "@/lib/supabase/client";
import type { CounselingSlot } from "@/lib/database.types";
import { formatSlotDisplay } from "@/lib/time";

export function CopySlots({ source, onSaved }: { source: CounselingSlot[]; onSaved: (day: string) => void }) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const button = "flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50";

  async function submit() {
    if (!source.length || !dates.length || busy) return;
    setBusy(true);
    const rows = dates.flatMap(date => source.map(({ grade, class_no, label, start_time, end_time }) =>
      ({ date, grade, class_no, label, start_time, end_time })));
    const { error } = await createClient().from("counseling_slots").insert(rows);
    setBusy(false);
    if (error) {
      toast(error.code === "23P01" ? error.message + " 전체 등록을 취소했습니다." : "시간표를 등록하지 못했습니다. 날짜와 시간 중복을 확인해 주세요.", "error");
      return;
    }
    toast(dates.length + "일에 상담 슬롯 " + rows.length + "개를 등록했습니다.", "success");
    setOpen(false);
    setDates([]);
    onSaved(dates[0]);
  }

  return <>
    <button type="button" className={button} onClick={() => setOpen(true)}>시간표 복사</button>
    <Modal open={open} onClose={() => !busy && setOpen(false)} title="여러 날짜에 시간표 등록"
      footer={<button disabled={busy || !dates.length} onClick={submit}
        className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
        {busy ? "저장 중…" : dates.length + "일 · " + source.length * dates.length + "개 등록"}
      </button>}>
      <div className="space-y-4 text-sm">
        <strong>{source[0]?.date} · {source.length}개</strong>
        <p>{source.map(formatSlotDisplay).join(" / ")}</p>
        <p className="text-xs text-slate-500">시간과 슬롯 이름만 복사합니다. 기존 일정과 겹치면 전체 등록을 취소합니다.</p>
        <CalendarPicker value={dates.at(-1) ?? source[0]?.date ?? ""} label="대상 날짜 추가" className={button}
          onChange={date => {
            if (source[0]?.date === date || dates.includes(date)) return toast("다른 날짜를 선택해 주세요.", "error");
            setDates(prev => [...prev, date].sort());
          }} />
        <div className="flex flex-wrap gap-2">
          {dates.map(date => <button key={date} disabled={busy} className="rounded-lg bg-slate-100 p-2" aria-label={date + " 제외"}
            onClick={() => setDates(prev => prev.filter(d => d !== date))}>{date} ×</button>)}
        </div>
      </div>
    </Modal>
  </>;
}
