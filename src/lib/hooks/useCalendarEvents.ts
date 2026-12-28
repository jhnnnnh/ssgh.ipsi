"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { batchRefresh } from "../batch-refresh";
import { createClient } from "@/lib/supabase/client";
import { compareSchedule } from "../calendar-review";
import type { CalendarEvent, WonseoCard } from "@/lib/database.types";

export type ResolvedCalendarEvent = CalendarEvent & {
  changed?: boolean;
  resolvedTitle: string;
  resolvedDate: string | null;
  studentName: string | null;
};

type RawRow = CalendarEvent & {
  roster: { name: string } | null;
  wonseo_cards: Pick<WonseoCard, "is_submitted" | "university" | "schedule_events"> | null;
};

/** RLS가 이미 보이는 범위를 걸러주므로, 여기서는 그냥 전부 불러와서 화면에서 월별로 나눠 쓴다. */
export function useCalendarEvents() {
  const supabase = useMemo(() => createClient(), []);
  const [events, setEvents] = useState<ResolvedCalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const request = useRef(0);
  const reload = useCallback(async () => {
    const current = ++request.current;
    setError(null);
    try {
      const { data, error: queryError } = await supabase
        .from("calendar_events")
        .select("*, roster(name), wonseo_cards(is_submitted, university, schedule_events)")
        .returns<RawRow[]>();
      if (current !== request.current) return;
      if (queryError) throw queryError;

      const resolved: ResolvedCalendarEvent[] = (data ?? []).map((row) => {
        const { roster, wonseo_cards: card, ...event } = row;
        const source = card?.is_submitted && card.university && card.schedule_events.find(s => s.id === event.kind);
        const changed = source && card?.university ? compareSchedule(event, card.university, source)?.status === "changed" : false;
        return {
          ...event,
          changed,
          resolvedTitle: event.title ?? "",
          resolvedDate: event.date,
          studentName: roster?.name ?? null,
        };
      });
      setEvents(resolved);
    } catch {
      if (current !== request.current) return;
      setEvents([]);
      setError("입시 일정을 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    const batch = batchRefresh(reload);
    const channel = supabase
      .channel("calendar_events_changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, batch.schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "wonseo_cards" }, batch.schedule)
      .subscribe();
    window.addEventListener("focus", reload);
    return () => {
      batch.dispose();
      window.removeEventListener("focus", reload);
      supabase.removeChannel(channel);
    };
  }, [reload, supabase]);

  return { events, loading, error, reload };
}
