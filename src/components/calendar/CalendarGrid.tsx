"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/Card";
import { getMonthGridCells, toDateString } from "@/lib/calendar-grid";
import { eventGroupKey } from "@/lib/calendar-group";
import { EVENT_TYPE_LABELS, weekdayLabelClass } from "@/lib/calendar-constants";
import { WEEKDAY_KR } from "@/lib/time";
import type { ResolvedCalendarEvent } from "@/lib/hooks/useCalendarEvents";

const MAX_BADGES_PER_DAY = 2;

export function CalendarGrid({
  events,
  onOpenSchedule,
  onAddEvent,
  onEditEvent,
  onDeleteEvent,
  canManageEvent,
  showStudentName,
  loading = false,
  error,
  onRetry,
}: {
  events: ResolvedCalendarEvent[];
  onOpenSchedule: () => void;
  onAddEvent: (defaultDate?: string) => void;
  onEditEvent: (event: ResolvedCalendarEvent) => void;
  onDeleteEvent: (event: ResolvedCalendarEvent) => void;
  canManageEvent: (event: ResolvedCalendarEvent) => boolean;
  /** 교사 화면처럼 "(학생이름) (제목)" 형태로 표시할지 여부. */
  showStudentName?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth() + 1);
  const [selectedDate, setSelectedDate] = useState(toDateString(today));

  const cells = useMemo(() => getMonthGridCells(viewYear, viewMonth), [viewYear, viewMonth]);

  const [filter, setFilter] = useState("");
  const changes = events.filter(e => e.changed).length;
  const eventsByDate = useMemo(() => {
    const map = new Map<string, ResolvedCalendarEvent[]>();
    for (const ev of events) {
      if (!ev.resolvedDate || (filter && ev.type !== filter)) continue;
      const list = map.get(ev.resolvedDate) ?? [];
      list.push(ev);
      map.set(ev.resolvedDate, list);
    }
    return map;
  }, [events, filter]);

  function goPrevMonth() {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }
  function goNextMonth() {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const selectedEvents = eventsByDate.get(selectedDate) ?? [];
  const todayStr = toDateString(today);
  const upcoming = [...eventsByDate.keys()].filter(date => date >= todayStr).sort()
    .flatMap(date => (eventsByDate.get(date) ?? []).map(event => ({
      date, event, days: (Date.parse(date) - Date.parse(todayStr)) / 86400000,
    })));

  function displayTitle(ev: ResolvedCalendarEvent) {
    return showStudentName && ev.studentName ? `${ev.studentName} ${ev.resolvedTitle}` : ev.resolvedTitle;
  }

  if (loading) {
    return (
      <Card className="text-center py-12">
        <p className="text-sm text-slate-400">입시 일정을 불러오는 중...</p>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="text-center py-12 space-y-3">
        <AlertCircle className="w-6 h-6 mx-auto text-rose-500" />
        <p className="text-sm font-bold text-slate-600">{error}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mx-auto px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-xl text-sm font-bold transition flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            다시 불러오기
          </button>
        )}
      </Card>
    );
  }

  return (
    <Card className="space-y-5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <button
            onClick={goPrevMonth}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h3 className="text-base font-bold text-slate-900 w-28 text-center">
            {viewYear}년 {viewMonth}월
          </h3>
          <button
            onClick={goNextMonth}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenSchedule}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>내 원서 일정</span>
            {changes > 0 && <span className="text-indigo-700 font-bold">변경 {changes}건</span>}
          </button>
          <button
            onClick={() => onAddEvent(selectedDate)}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>일정 추가</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.65fr)_minmax(18rem,0.85fr)] gap-5 items-start">
        <div className="min-w-0">
          <div>
            <div className="grid grid-cols-7 mb-1">
              {WEEKDAY_KR.map((label, i) => (
                <div
                  key={label}
                  className={cn("text-center text-xs font-bold py-1.5", weekdayLabelClass(i))}
                >
                  {label}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell, idx) => {
            const dayEvents = eventsByDate.get(cell.dateStr) ?? [];
            const shownEvents = dayEvents.slice(0, MAX_BADGES_PER_DAY);
            const prevShown =
              cell.dayOfWeek !== 0 && idx > 0
                ? (eventsByDate.get(cells[idx - 1].dateStr) ?? []).slice(0, MAX_BADGES_PER_DAY)
                : [];
            const nextShown =
              cell.dayOfWeek !== 6 && idx < cells.length - 1
                ? (eventsByDate.get(cells[idx + 1].dateStr) ?? []).slice(0, MAX_BADGES_PER_DAY)
                : [];
            const isSelected = cell.dateStr === selectedDate;
            const isToday = cell.dateStr === todayStr;
            return (
              <div
                key={cell.dateStr}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedDate(cell.dateStr)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") setSelectedDate(cell.dateStr);
                }}
                className={cn(
                  "min-h-[72px] sm:min-h-[84px] rounded-xl border p-1.5 text-left align-top transition flex flex-col gap-1 cursor-pointer",
                  isSelected
                    ? "border-indigo-500 ring-1 ring-indigo-500 bg-indigo-50/40"
                    : "border-slate-100 hover:border-slate-300",
                  !cell.inMonth && "opacity-40",
                )}
              >
                <span
                  className={cn(
                    "text-xs font-bold w-5 h-5 flex items-center justify-center rounded-full shrink-0",
                    isToday ? "bg-indigo-600 text-white" : weekdayLabelClass(cell.dayOfWeek),
                  )}
                >
                  {cell.day}
                </span>
                <div className="space-y-0.5 min-w-0">
                  {shownEvents.map((ev, i) => {
                    const key = eventGroupKey(ev);
                    const connectLeft = key != null && eventGroupKey(prevShown[i]) === key;
                    const connectRight = key != null && eventGroupKey(nextShown[i]) === key;
                    return (
                      <div
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(cell.dateStr);
                          if (canManageEvent(ev)) onEditEvent(ev);
                        }}
                        className={cn(
                          "relative text-xs font-bold text-white px-1.5 py-0.5 truncate",
                          connectLeft && connectRight
                            ? "rounded-none"
                            : connectLeft
                              ? "rounded-r"
                              : connectRight
                                ? "rounded-l"
                                : "rounded",
                        )}
                        style={{
                          backgroundColor: ev.color,
                          // 셀 오른쪽 padding(0.375rem) + gap(0.25rem) + 셀 테두리(1px) + 다음 셀
                          // padding(0.375rem) + 다음 셀 테두리(1px)를 정확히 메운다. 글자 크기 배율에
                          // 따라 rem 기준 폰트 크기가 바뀌므로 rem/px를 섞지 않고 calc로 그대로 더한다.
                          ...(connectRight
                            ? { marginRight: "calc(-1rem - 2px)", zIndex: 10 }
                            : undefined),
                        }}
                      >
                        {connectLeft ? " " : displayTitle(ev)}
                      </div>
                    );
                  })}
                  {dayEvents.length > MAX_BADGES_PER_DAY && (
                    <div className="text-xs font-bold text-slate-400 px-1.5">
                      +{dayEvents.length - MAX_BADGES_PER_DAY}
                    </div>
                  )}
                </div>
              </div>
            );
              })}
            </div>
          </div>
        </div>
        <div className="xl:border-l xl:border-slate-200 xl:pl-5">
          <div className="border-t border-slate-100 pt-4 xl:border-t-0 xl:pt-0">
            <label className="flex items-center justify-between gap-2 text-xs font-bold text-slate-600 mb-4">
              일정 종류
              <select value={filter} onChange={e => setFilter(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 bg-white">
                <option value="">전체</option>
                {Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <h4 className="text-xs font-bold text-slate-700 mb-2">{selectedDate} 일정</h4>
            {selectedEvents.length === 0 ? (
              <p className="text-xs text-slate-400">표시할 일정이 없습니다.</p>
            ) : (
              <div className="space-y-1.5">
                {selectedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: ev.color }}
                    />
                    <span className="text-xs font-bold text-slate-800 truncate flex-1">
                      {displayTitle(ev)}
                    </span>
                    <span className="text-xs font-bold text-slate-400 shrink-0">
                      {EVENT_TYPE_LABELS[ev.type]}
                    </span>
                    {canManageEvent(ev) && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => onEditEvent(ev)}
                          className="w-6 h-6 rounded-lg hover:bg-slate-200 text-slate-500 flex items-center justify-center"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => onDeleteEvent(ev)}
                          className="w-6 h-6 rounded-lg hover:bg-rose-100 text-rose-500 flex items-center justify-center"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="mt-5 pt-4 border-t border-slate-200">
            <h4 className="text-xs font-bold text-slate-700 mb-2">다가오는 일정</h4>
            {!upcoming.length && <p className="text-xs text-slate-500">예정된 일정이 없습니다.</p>}
            <div className="max-h-64 overflow-y-auto">
              {upcoming.map(({ event, date, days }) => (
                <button type="button" key={event.id} onClick={() => {
                  setSelectedDate(date);
                  setViewYear(Number(date.slice(0, 4)));
                  setViewMonth(Number(date.slice(5, 7)));
                }} className="flex items-center gap-2 w-full py-2 text-xs text-left hover:bg-slate-50">
                  <strong className="w-14 shrink-0 text-indigo-700">{days ? "D-" + days : "오늘"}</strong>
                  <span className="text-slate-500 shrink-0">{date}</span>
                  <span className="text-slate-800 break-words">{displayTitle(event)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
