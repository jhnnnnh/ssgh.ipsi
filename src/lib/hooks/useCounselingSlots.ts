"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { batchRefresh } from "../batch-refresh";
import { createClient } from "@/lib/supabase/client";
import type { CounselingSlot, StudentCounselingSlot } from "@/lib/database.types";

type Client = ReturnType<typeof createClient>;

export function useStudentCounselingSlots() {
  const read = useCallback(async (client: Client) => {
    const { data, error } = await client.rpc("student_counseling_slots");
    if (error) throw error;
    return data ?? [];
  }, []);
  return useSlotList<StudentCounselingSlot>(read);
}

export function useCounselingSlots(classFilter: { grade: number; classNo: number } | null) {
  const grade = classFilter?.grade;
  const classNo = classFilter?.classNo;
  const read = useCallback(async (client: Client) => {
    if (grade == null || classNo == null) return [];
    const { data, error } = await client
      .from("counseling_slots")
      .select("*")
      .eq("grade", grade)
      .eq("class_no", classNo)
      .order("date")
      .order("start_time");
    if (error) throw error;
    return data ?? [];
  }, [grade, classNo]);
  return useSlotList<CounselingSlot>(read);
}

// 변경 알림으로는 예약 정보를 받지 않는다. 연결이 복구되면 현재 권한으로 다시 조회한다.
function useSlotList<T>(read: (client: Client) => Promise<T[]>) {
  const supabase = useMemo(() => createClient(), []);
  const instanceId = useId();
  const requestId = useRef(0);
  const [slots, setSlots] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const data = await read(supabase);
      if (request !== requestId.current) return;
      setSlots(data);
      setError(null);
    } catch {
      if (request !== requestId.current) return;
      setSlots([]);
      setError("상담 슬롯을 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [read, supabase]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (active) void reload();
    };
    refresh();
    const batch = batchRefresh(refresh);
    const channel = supabase
      .channel(`counseling_changes:${instanceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "counseling_changes" }, batch.schedule)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });
    window.addEventListener("focus", refresh);
    return () => {
      batch.dispose();
      active = false;
      window.removeEventListener("focus", refresh);
      void supabase.removeChannel(channel);
    };
  }, [instanceId, reload, supabase]);

  return { slots, loading, error, reload };
}
