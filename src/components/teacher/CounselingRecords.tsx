"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CanceledNote, CounselingSlot, Roster } from "@/lib/database.types";
import { compareSlotsForDisplay, formatSlotDisplay } from "@/lib/time";
import { Card } from "@/components/ui/Card";

export function resultLabel(slot: CounselingSlot) {
  if (!slot.is_booked) return "가능";
  if (slot.outcome === "completed") return "완료";
  if (slot.outcome === "absent") return "미참석";
  const last = slot.end_time ?? "23:59:59";
  return Date.parse(slot.date + "T" + last + "+09:00") <= Date.now() ? "결과 미입력" : "예약";
}

function newestFirst(a: CounselingSlot, b: CounselingSlot) {
  return b.date.localeCompare(a.date) || compareSlotsForDisplay(b, a);
}

export function studentRecords(slots: CounselingSlot[], id: string) {
  return slots.filter(s => s.is_booked && s.student_id === id)
    .sort(newestFirst);
}

function CanceledNotes({ id }: { id: string }) {
  const [notes, setNotes] = useState<CanceledNote[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    createClient().from("canceled_counseling_notes").select("*").eq("student_id", id)
      .order("date", { ascending: false }).then(({ data, error }) => {
        if (!active) return;
        setNotes(data ?? []);
        setFailed(!!error);
      });
    return () => { active = false; };
  }, [id, attempt]);
  if (failed) return <button onClick={() => setAttempt(n => n + 1)}>취소된 예약 메모 다시 불러오기</button>;
  if (!notes.length) return null;
  return <details className="text-sm text-slate-600">
    <summary className="cursor-pointer font-bold">취소된 예약의 메모 {notes.length}건</summary>
    {notes.map(n => <p key={n.id} className="mt-2 whitespace-pre-wrap"><strong>{n.date}</strong> {n.memo}</p>)}
  </details>;
}

export function CounselingRecords({ roster, slots, summary, selected, choose, edit }: {
  roster: Roster[];
  slots: CounselingSlot[];
  summary: boolean;
  selected: string;
  choose: (id: string) => void;
  edit: (slot: CounselingSlot) => void;
}) {
  const [onlyPending, setOnlyPending] = useState(false);
  const students = useMemo(() => {
    const byId = new Map<string, CounselingSlot[]>();
    for (const slot of slots) {
      if (!slot.is_booked || !slot.student_id) continue;
      const records = byId.get(slot.student_id) ?? [];
      records.push(slot);
      byId.set(slot.student_id, records);
    }
    return roster.map(r => {
      const records = (byId.get(r.student_id) ?? []).sort(newestFirst);
      const done = records.filter(s => s.outcome === "completed");
      return { ...r, records, done };
    });
  }, [roster, slots]);
  const doneCount = students.filter(s => s.done.length).length;
  const student = students.find(s => s.student_id === selected) ?? students[0];
  if (!student) return <Card>등록된 학생이 없습니다.</Card>;

  if (summary) return (
    <Card className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-3 text-sm">
        <strong>전체 {students.length}명 · 상담 완료 {doneCount}명 · 완료 기록 없음 {students.length - doneCount}명</strong>
        <label className="flex items-center gap-2"><input type="checkbox" checked={onlyPending}
          onChange={e => setOnlyPending(e.target.checked)} />완료 기록 없는 학생만</label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm whitespace-nowrap text-left">
          <thead className="bg-slate-50 text-slate-600">
            <tr>{["학생","완료","예약","미참석","결과 미입력","최근 완료일"].map(t => <th key={t} className="p-3">{t}</th>)}</tr>
          </thead>
          <tbody>{students.filter(r => !onlyPending || !r.done.length).map(r => (
            <tr key={r.student_id} className="border-b border-slate-100">
              <td className="p-3"><button className="font-bold text-indigo-700 hover:underline" onClick={() => choose(r.student_id)}>
                {r.student_id} {r.name}</button></td>
              {["완료","예약","미참석","결과 미입력"].map(t => (
                <td className="p-3 tabular-nums" key={t}>{r.records.filter(s => resultLabel(s) === t).length}</td>
              ))}
              <td className="p-3">{r.done[0]?.date ?? "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {onlyPending && doneCount === students.length && <p>모든 학생에게 완료 기록이 있습니다.</p>}
      <p className="text-xs text-slate-500">학생 이름을 누르면 상담 이력과 메모를 볼 수 있습니다. 완료 횟수는 교사가 완료로 표시한 상담만 집계합니다.</p>
    </Card>
  );

  return (
    <Card className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap text-sm">
        <select aria-label="상담 이력 학생" className="rounded-xl border border-slate-200 p-2 font-bold"
          value={student.student_id} onChange={e => choose(e.target.value)}>
          {students.map(r => <option key={r.student_id} value={r.student_id}>{r.student_id} {r.name}</option>)}
        </select>
        <span>완료 {student.done.length}회 · 전체 예약 기록 {student.records.length}건</span>
      </div>
      {!student.records.length && <p className="text-sm text-slate-500">상담 신청 이력이 없습니다.</p>}
      <CanceledNotes key={student.student_id + "-" + student.records.length} id={student.student_id} />
      {student.records.map(s => (
        <article key={s.id} className="border-t border-slate-200 pt-4 text-sm">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <strong>{s.date} · {formatSlotDisplay(s)} · {resultLabel(s)}</strong>
            <button className="font-bold text-indigo-700" onClick={() => edit(s)}>결과·메모 수정</button>
          </div>
          <p className="mt-2 text-slate-600 whitespace-pre-wrap break-words">{s.memo || "메모 없음"}</p>
        </article>
      ))}
    </Card>
  );
}
