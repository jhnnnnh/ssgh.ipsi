"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarX, CircleCheck, Clock, History, RefreshCw, X } from "lucide-react";
import { useStudentCounselingSlots } from "@/lib/hooks/useCounselingSlots";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/providers/ToastProvider";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import { DateTabs } from "@/components/ui/DateTabs";
import { compareSlotsForDisplay, formatDateFull, formatSlotDisplay } from "@/lib/time";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/Card";

export function SlotBookingTab() {
  const { slots, loading, error, reload } = useStudentCounselingSlots();
  const showToast = useToast();
  const confirm = useConfirm();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showPastDates, setShowPastDates] = useState(false);

  const dates = useMemo(
    () => Array.from(new Set(slots.map((s) => s.date))).sort(),
    [slots],
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    // 상담은 분 단위이므로 분이 바뀔 때만 화면을 갱신한다.
    let timer: number;
    function tick() {
      refresh();
      timer = window.setTimeout(tick, 60000 - Date.now() % 60000);
    }
    timer = window.setTimeout(tick, 60000 - Date.now() % 60000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const today = new Date(now + 9 * 3600000).toISOString().slice(0, 10);
  function closed(slot: (typeof slots)[number]) {
    return slot.start_time
      ? Date.parse(slot.date + "T" + slot.start_time + "+09:00") <= now
      : slot.date < today;
  }
  const visibleDates = useMemo(
    () => (showPastDates ? dates : dates.filter((d) => d >= today)),
    [dates, showPastDates, today],
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const activeDate = selectedDate && visibleDates.includes(selectedDate) ? selectedDate : visibleDates[0] ?? null;

  const daySlots = useMemo(
    () => slots.filter((s) => s.date === activeDate).sort(compareSlotsForDisplay),
    [slots, activeDate],
  );

  const myReservations = useMemo(
    () =>
      slots
        .filter((s) => s.is_mine)
        .sort((a, b) => (a.date === b.date ? compareSlotsForDisplay(a, b) : a.date.localeCompare(b.date))),
    [slots],
  );

  const upcoming = myReservations.filter(s => !closed(s));
  const previous = myReservations.filter(closed).reverse();

  async function handleBook(slotId: string) {
    setBusyId(slotId);
    const supabase = createClient();
    const { error } = await supabase.rpc("book_slot", { p_slot_id: slotId });
    setBusyId(null);
    if (error) {
      showToast(error.message, "error");
      await reload();
      return;
    }
    showToast("상담이 신청되었습니다.", "success");
    await reload();
  }

  async function handleCancel(slotId: string) {
    const ok = await confirm({
      message: "신청한 상담을 취소하시겠습니까?",
      confirmLabel: "취소하기",
      danger: true,
    });
    if (!ok) return;
    setBusyId(slotId);
    const supabase = createClient();
    const { error } = await supabase.rpc("cancel_slot", { p_slot_id: slotId });
    setBusyId(null);
    if (error) {
      showToast(error.message, "error");
      await reload();
      return;
    }
    showToast("상담 신청이 취소되었습니다.", "success");
    await reload();
  }

  if (loading) {
    return (
      <Card className="text-center py-12">
        <p className="text-sm text-slate-400">상담 슬롯을 불러오는 중...</p>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="text-center py-12 space-y-3">
        <AlertCircle className="w-6 h-6 mx-auto text-rose-500" />
        <p className="text-sm font-bold text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => void reload()}
          className="mx-auto px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-xl text-sm font-bold transition flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          다시 불러오기
        </button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {upcoming.length > 0 && (
        <div className="bg-white border border-indigo-200 rounded-3xl p-4 sm:p-5">
          <h3 className="text-lg font-bold text-indigo-900 mb-3 flex items-center gap-2">
            <CircleCheck className="w-4 h-4 text-indigo-600" />
            <span>예정된 상담</span>
          </h3>
          <div className="space-y-2.5">
            {upcoming.map((r, index) => (
              <div
                key={r.id}
                className="flex items-center justify-between bg-indigo-50/60 border border-indigo-100 rounded-2xl px-4 py-3"
              >
                <div className="text-xs font-bold text-indigo-900">
                  {index === 0 && <span className="mr-2 text-indigo-600">다음 상담</span>}
                  {formatDateFull(r.date)} · {formatSlotDisplay(r)}
                </div>
                <button
                  onClick={() => handleCancel(r.id)}
                  disabled={busyId === r.id}
                  className="text-sm font-bold text-rose-600 hover:underline disabled:opacity-50 flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  취소
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {previous.length > 0 && (
        <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer font-bold text-slate-700">지난 상담 신청 내역 · {previous.length}건</summary>
          {previous.map(r => (
            <div className="mt-3 border-t border-slate-100 pt-3 text-slate-600" key={r.id}>
              {formatDateFull(r.date)} · {formatSlotDisplay(r)}
            </div>
          ))}
        </details>
      )}

      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200 space-y-4">
        <div className="border-b border-slate-100 pb-4">
          <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
            <Clock className="w-4 h-4 text-indigo-600" />
            <span>상담 가능 시간 슬롯</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            * 원하는 날짜 탭을 선택한 후 시간을 확인해 신청해 주세요. (하루 최대 1개 가능)
          </p>
        </div>

        <div className="space-y-2">
          <div className="overflow-x-auto pb-1 -mx-1 px-1">
            <DateTabs dates={visibleDates} selected={activeDate} onSelect={setSelectedDate} />
          </div>
          <button
            onClick={() => setShowPastDates((v) => !v)}
            className={cn(
              "shrink-0 px-4 py-2 rounded-xl text-sm font-bold border transition whitespace-nowrap flex items-center gap-1.5",
              showPastDates
                ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50",
            )}
          >
            <History className="w-3.5 h-3.5" />
            <span>지난 날짜 보기</span>
          </button>
        </div>

        {daySlots.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5 pt-2">
            {daySlots.map((slot) => {
              const isMine = slot.is_mine;
              const isTaken = slot.is_booked && !isMine;
              return (
                <div
                  key={slot.id}
                  className={cn(
                    "rounded-2xl border p-4 flex flex-row items-center justify-between gap-3 sm:flex-col sm:items-stretch",
                    isMine && "bg-indigo-50 border-indigo-300",
                    isTaken && "bg-slate-100 border-indigo-200",
                    !slot.is_booked && "bg-white border-indigo-200",
                  )}
                >
                  <div
                    className={cn(
                      "text-lg font-bold",
                      isTaken ? "text-slate-400" : "text-slate-900",
                    )}
                  >
                    {formatSlotDisplay(slot)}
                  </div>

                  {isMine &&
                    (closed(slot) ? (
                      <span className="shrink-0 w-24 h-9 sm:w-full flex items-center justify-center bg-indigo-100 text-indigo-500 rounded-xl text-sm font-bold text-center">
                        신청 완료
                      </span>
                    ) : (
                      <button
                        onClick={() => handleCancel(slot.id)}
                        disabled={busyId === slot.id}
                        className="shrink-0 w-24 h-9 sm:w-full flex items-center justify-center bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition disabled:opacity-60"
                      >
                        취소하기
                      </button>
                    ))}
                  {isTaken && (
                    <span className="shrink-0 w-24 h-9 sm:w-full flex items-center justify-center bg-slate-200 text-slate-500 rounded-xl text-sm font-bold text-center">
                      마감
                    </span>
                  )}
                  {!slot.is_booked &&
                    (closed(slot) ? (
                      <span className="shrink-0 w-24 h-9 sm:w-full flex items-center justify-center bg-slate-100 text-slate-400 rounded-xl text-sm font-bold text-center">
                        지난 일정
                      </span>
                    ) : (
                      <button
                        onClick={() => handleBook(slot.id)}
                        disabled={busyId === slot.id}
                        className="shrink-0 w-24 h-9 sm:w-full flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold transition disabled:opacity-60"
                      >
                        신청
                      </button>
                    ))}
                </div>
              );
            })}
          </div>
        )}

        {daySlots.length === 0 && (
          <div className="text-center py-12">
            <div className="w-12 h-12 mx-auto bg-slate-100 rounded-2xl flex items-center justify-center text-slate-400 mb-2">
              <CalendarX className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-slate-600">개설된 상담 슬롯이 없습니다.</p>
            <p className="text-xs text-slate-400 mt-1">
              선생님께서 상담 일정을 개설할 때까지 기다려 주세요.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
