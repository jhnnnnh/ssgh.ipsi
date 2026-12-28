"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { LEVEL_EMPHASIS_STYLE, LEVEL_OPTIONS } from "@/lib/wonseo-constants";
import { InlineEditableDate, InlineEditableText } from "@/components/wonseo/WonseoCardView";
import { CopyCell } from "@/components/teacher/CopyCell";
import { WonseoResultBadge } from "@/components/wonseo/WonseoResultBadge";
import { placePopup, popupHasFocus } from "@/lib/popup-position";
import { scheduleText } from "@/lib/wonseo-table-data";
import type { ScheduleEvent, SupportLevel, WonseoCard } from "@/lib/database.types";

/** 표 칸에서 카드 한 장의 일부 컬럼을 바로 저장한다(화면 먼저 고치고 DB 저장). */
export type PatchCard = (card: WonseoCard, patch: Partial<WonseoCard>) => void;

type TextField = "university" | "department" | "category" | "sub_category" | "application_number";
/** 비우면 안 되는 칸(비우면 무시한다). 나머지는 비우면 null. */
const REQUIRED: TextField[] = ["university", "category"];

const TEXT_CLASS = "block w-full font-semibold text-slate-800";
const INPUT_CLASS =
  "w-full bg-white focus:outline-none focus:ring-1 focus:ring-indigo-300 rounded px-0.5 text-xs font-semibold text-slate-800";

export function TextCell({ card, field, onPatch }: { card: WonseoCard; field: TextField; onPatch: PatchCard }) {
  const current = card[field] ?? "";
  return (
    <InlineEditableText
      value={current}
      placeholder="-"
      onCommit={(text) => {
        const value = text.trim();
        if (value === current || (!value && REQUIRED.includes(field))) return;
        onPatch(card, { [field]: value || null } as Partial<WonseoCard>);
      }}
      displayClassName={TEXT_CLASS}
      inputClassName={INPUT_CLASS}
    />
  );
}

export function ApplicationNumberCell({ card, onPatch }: { card: WonseoCard; onPatch: PatchCard }) {
  return (
    <CopyCell
      value={card.application_number ?? ""}
      label="수험번호"
      onCommit={(value) => onPatch(card, { application_number: value || null })}
    />
  );
}

/** 기존 지원정도 배지 모양 그대로 두고, 그 위에 투명한 선택 상자를 덮어 누르면 바로 고르게 한다. */
export function LevelCell({ card, onPatch }: { card: WonseoCard; onPatch: PatchCard }) {
  return (
    <span
      className={cn(
        "relative inline-block px-2 py-0.5 rounded-md font-bold",
        LEVEL_EMPHASIS_STYLE[card.level].badge,
      )}
    >
      {card.level}
      <select
        value={card.level}
        aria-label="지원정도"
        title="지원정도 바꾸기"
        onChange={(e) => onPatch(card, { level: e.target.value as SupportLevel })}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        {LEVEL_OPTIONS.map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
    </span>
  );
}

export function ResultCell({ card, onPatch }: { card: WonseoCard; onPatch: PatchCard }) {
  return <WonseoResultBadge card={card} onChange={(result) => onPatch(card, result)} />;
}

/** 칸에는 일정을 한 줄 요약으로만 보여주고, 누르면 편집 창(일정 이름·날짜·삭제·추가)이 뜬다. */
export function ScheduleCell({ card, onPatch }: { card: WonseoCard; onPatch: PatchCard }) {
  const popupRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const events = card.schedule_events ?? [];
  const summary = scheduleText(card);
  const save = (next: ScheduleEvent[]) => onPatch(card, { schedule_events: next });
  const edit = (id: string, key: "label" | "date", value: string) =>
    save(events.map((s) => (s.id === id ? { ...s, [key]: value } : s)));

  const place = () => placePopup(popupRef.current, triggerRef.current);
  // 일정이 늘면 창 높이도 바뀌므로 위치를 다시 잡는다.
  useEffect(place);
  useEffect(() => {
    if (!isOpen) return;
    const close = (e: Event) => {
      const popup = popupRef.current;
      if (popupHasFocus(popup)) return;
      if (popup && !(e.target instanceof Node && popup.contains(e.target))) popup.hidePopover();
    };
    document.addEventListener("scroll", close, true);
    return () => document.removeEventListener("scroll", close, true);
  }, [isOpen]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        title={summary || "일정 추가"}
        onClick={() => {
          const popup = popupRef.current;
          if (!popup) return;
          if (popup.matches(":popover-open")) popup.hidePopover();
          else {
            popup.showPopover();
            place();
          }
        }}
        className={cn(
          "block w-full truncate text-left rounded hover:bg-slate-100 transition",
          isOpen && "ring-2 ring-indigo-300",
        )}
      >
        {summary || <span className="text-slate-400">-</span>}
      </button>
      <div
        ref={popupRef}
        popover="auto"
        onToggle={(e) => setIsOpen(e.currentTarget.matches(":popover-open"))}
        className="m-0 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-lg text-xs"
      >
        <div className="space-y-1.5">
          {events.length === 0 && <p className="text-slate-400">등록된 일정이 없어요.</p>}
          {events.map((s) => (
            <div key={s.id} className="flex items-center gap-1.5">
              <InlineEditableText
                value={s.label}
                placeholder="논술 등"
                onCommit={(text) => edit(s.id, "label", text)}
                displayClassName="w-20 shrink-0 truncate font-semibold text-slate-800"
                inputClassName="w-20 shrink-0 bg-transparent focus:outline-none focus:ring-1 focus:ring-indigo-300 rounded px-0.5 text-xs font-semibold text-slate-800"
              />
              <InlineEditableDate
                value={s.date}
                placeholder="날짜"
                onCommit={(text) => edit(s.id, "date", text)}
                className="text-xs font-semibold text-slate-800"
              />
              <button
                type="button"
                aria-label="일정 삭제"
                onClick={() => save(events.filter((e) => e.id !== s.id))}
                className="ml-auto text-slate-300 hover:text-rose-500"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => save([...events, { id: crypto.randomUUID(), label: "", date: "" }])}
          className="mt-2 px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-bold flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          일정 추가
        </button>
      </div>
    </>
  );
}

/** 학생별 표의 행 이름 → 그 행에 맞는 편집 칸. */
export function CardFieldCell({ card, label, onPatch }: { card: WonseoCard; label: string; onPatch: PatchCard }) {
  switch (label) {
    case "지원정도":
      return <LevelCell card={card} onPatch={onPatch} />;
    case "지망대학":
      return <TextCell card={card} field="university" onPatch={onPatch} />;
    case "학과":
      return <TextCell card={card} field="department" onPatch={onPatch} />;
    case "전형유형":
      return <TextCell card={card} field="category" onPatch={onPatch} />;
    case "세부전형명":
      return <TextCell card={card} field="sub_category" onPatch={onPatch} />;
    case "결과":
      return <ResultCell card={card} onPatch={onPatch} />;
    case "수험번호":
      return <ApplicationNumberCell card={card} onPatch={onPatch} />;
    case "일정":
      return <ScheduleCell card={card} onPatch={onPatch} />;
    default:
      return null;
  }
}
