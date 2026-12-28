"use client";

import { useEffect, useState } from "react";
import { PencilLine } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/providers/ToastProvider";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import { autoFormatTime, isValidTime } from "@/lib/time";
import { studentRecords } from "./CounselingRecords";
import type { CounselingSlot, Roster } from "@/lib/database.types";

export function EditSlotModal({
  slots, roster,
  slot,
  onClose,
  onSaved,
}: {
  slots: CounselingSlot[];
  roster: Roster[];
  slot: CounselingSlot | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const showToast = useToast();
  const confirm = useConfirm();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [studentId, setStudentId] = useState("");
  const [studentName, setStudentName] = useState("");
  const [outcome, setOutcome] = useState<CounselingSlot["outcome"]>(null);
  const [memo, setMemo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (slot) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStart(slot.start_time ? slot.start_time.slice(0, 5) : "");
      setEnd(slot.end_time ? slot.end_time.slice(0, 5) : "");
      setStudentId(slot.student_id ?? "");
      setStudentName(slot.student_name ?? "");
      setOutcome(slot.outcome ?? null);
      setMemo(slot.memo ?? "");
    }
  }, [slot]);

  if (!slot) return null;
  const prior = studentRecords(slots, studentId.trim()).filter(s => s.memo && s.id !== slot.id &&
    (s.date < slot.date || (s.date === slot.date && (s.start_time ?? "24") < (slot.start_time ?? "24"))));
  const isLabelSlot = slot.label != null;

  async function saveSlot(studentIdValue: string, studentNameValue: string) {
    if (!isLabelSlot && (!isValidTime(start) || !isValidTime(end) || start >= end)) {
      showToast("올바른 시간 형식(HH:MM), 종료 > 시작을 확인해 주세요.", "error");
      return false;
    }
    const trimmedId = studentIdValue.trim();
    const trimmedName = studentNameValue.trim();
    const willBeBooked = Boolean(trimmedId && trimmedName);
    if (Boolean(trimmedId) !== Boolean(trimmedName) || (willBeBooked &&
        !roster.some(r => r.student_id === trimmedId && r.name === trimmedName) && (trimmedId !== slot!.student_id || trimmedName !== slot!.student_name))) {
      showToast("담당 반 학생의 학번과 이름을 확인해 주세요.", "error");
      return false;
    }
    if (willBeBooked && trimmedId !== slot!.student_id && slot!.is_booked) {
      showToast("학생을 바꾸려면 기존 예약을 먼저 취소해 주세요.", "error");
      return false;
    }
    setSaving(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("counseling_slots")
      .update({
        ...(isLabelSlot ? {} : { start_time: start, end_time: end }),
        outcome: willBeBooked ? outcome : null,
        is_booked: willBeBooked,
        student_id: willBeBooked ? trimmedId : null,
        student_name: willBeBooked ? trimmedName : null,
        booked_at: willBeBooked ? (slot!.booked_at ?? new Date().toISOString()) : null,
        memo: memo.trim() || null,
      })
      .eq("id", slot!.id).eq("revision", slot!.revision ?? 0).select("id").single();
    setSaving(false);
    if (error) {
      showToast(["23P01","P0001"].includes(error.code) ? error.message : "저장하지 못했습니다. 예약 변경 여부를 확인해 주세요.", "error");
      return false;
    }
    return true;
  }

  async function handleSave() {
    if (slot?.is_booked && !studentId.trim() && !studentName.trim()) {
      await handleCancelReservation();
      return;
    }
    const ok = await saveSlot(studentId, studentName);
    if (!ok) return;
    showToast("슬롯 정보가 수정되었습니다.", "success");
    onSaved();
    onClose();
  }

  async function handleCancelReservation() {
    const ok = await confirm({
      message: "예약을 취소하면 상담 결과는 사라지고 메모는 취소된 예약으로 분리됩니다. 취소할까요?",
      confirmLabel: "예약 취소",
      danger: true,
    });
    if (!ok) return;
    const saved = await saveSlot("", "");
    if (!saved) return;
    showToast("예약이 취소되었습니다.", "success");
    onSaved();
    onClose();
  }

  return (
    <Modal
      open={!!slot}
      onClose={onClose}
      title="상담 슬롯 정보 수정"
      icon={<PencilLine className="w-4 h-4 text-indigo-600" />}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition"
          >
            취소
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-60"
          >
            저장하기
          </button>
        </>
      }
    >
      {isLabelSlot ? (
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">이름</label>
          <p className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-800">
            {slot.label}
          </p>
          <p className="text-xs text-slate-400 mt-1">정해진 시각이 없는 예비 슬롯이라 이름은 바꿀 수 없어요.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">시작 시간</label>
            <input
              value={start}
              onChange={(e) => setStart(autoFormatTime(e.target.value))}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono text-slate-800"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">종료 시간</label>
            <input
              value={end}
              onChange={(e) => setEnd(autoFormatTime(e.target.value))}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono text-slate-800"
            />
          </div>
        </div>
      )}

      <div className="border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between mb-2">
          <label className="block text-xs font-bold text-slate-700">예약 학생 정보</label>
          {slot.is_booked && (
            <button
              onClick={handleCancelReservation}
              disabled={saving}
              className="text-xs font-bold text-rose-600 hover:underline disabled:opacity-50"
            >
              예약 취소
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            placeholder="학번"
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800"
          />
          <input
            value={studentName}
            onChange={(e) => setStudentName(e.target.value)}
            placeholder="이름"
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800"
          />
        </div>
        <p className="text-xs text-slate-400 mt-1.5">
          학번과 이름을 모두 입력하면 예약으로 등록되고, 비워두면 예약이 해제됩니다.
        </p>
      </div>

      <div className="border-t border-slate-100 pt-3">
        {studentId.trim() && (
          <div className="mb-4">
            <label className="block text-xs font-bold mb-2">상담 결과</label>
            <div className="flex gap-2">
              {([null, "completed", "absent"] as const).map((value, i) => (
                <button key={i} aria-pressed={outcome === value} onClick={() => setOutcome(value)}
                  className={outcome === value ? "rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white" : "rounded-lg border border-slate-200 px-3 py-2 text-xs"}>
                  {["예약·미입력", "완료", "미참석"][i]}
                </button>
              ))}
            </div>
          </div>
        )}
        {prior.length > 0 && <details className="mb-3 text-xs text-slate-600">
          <summary className="cursor-pointer font-bold">이전 상담 메모 {prior.length}건</summary>
          {prior.map(s => <p key={s.id} className="mt-2 whitespace-pre-wrap"><strong>{s.date}</strong> {s.memo}</p>)}
        </details>}
        <label className="block text-xs font-bold text-slate-700 mb-1">교사 메모</label>
        <textarea
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          rows={2}
          placeholder="이 상담/예약에 대한 메모를 남겨보세요."
          className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs text-slate-800 resize-y"
        />
      </div>
    </Modal>
  );
}
