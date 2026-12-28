"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { batchRefresh } from "../batch-refresh";
import { createClient } from "@/lib/supabase/client";
import { useActiveClass } from "@/components/providers/ActiveClassProvider";
import type { Roster } from "@/lib/database.types";

export function useRoster(includeAccountStatus = false, enabled = true) {
  const supabase = useMemo(() => createClient(), []);
  const { grade, classNo } = useActiveClass();
  // 이 훅을 여러 컴포넌트가 동시에 쓸 수 있어서(예: 상위 페이지와 그 안의 탭이 각자
  // useRoster를 호출), 채널 이름이 고정값이면 "같은 이름으로 이미 구독 중"이라는
  // 런타임 에러로 화면이 통째로 죽는다. 훅 인스턴스마다 고유한 채널 이름을 쓴다.
  const instanceId = useId();
  const [roster, setRoster] = useState<Roster[]>([]);
  const [passwordSetIds, setPasswordSetIds] = useState<Set<string>>(new Set());
  const scope = enabled ? [grade, classNo].join("-") : "";
  const [loadedScope, setLoadedScope] = useState(scope);
  const latestRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoadedScope(scope);
    if (!scope || grade == null || classNo == null) {
      setRoster([]);
      setPasswordSetIds(new Set());
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [rosterResult, profileResult] = await Promise.all([
        supabase
          .from("roster")
          .select("*")
          .eq("grade", grade)
          .eq("class_no", classNo)
          .order("student_id", { ascending: true }),
        includeAccountStatus
          ? supabase.from("profiles").select("student_id").eq("role", "student").like("student_id", `${grade}_${classNo}__`)
          : null,
      ]);
      if (request !== latestRequest.current) return;
      if (rosterResult.error) throw rosterResult.error;
      if (profileResult?.error) throw profileResult.error;
      setRoster(rosterResult.data ?? []);
      setPasswordSetIds(new Set(profileResult?.data?.flatMap((p) => p.student_id ? [p.student_id] : [])));
    } catch {
      if (request !== latestRequest.current) return;
      setRoster([]);
      setPasswordSetIds(new Set());
      setError("학생 명단을 불러오지 못했습니다. 다시 시도해 주세요.");
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [classNo, grade, includeAccountStatus, scope, supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    if (!enabled) return;
    const batch = batchRefresh(reload);
    const channel = supabase.channel("roster_changes:" + instanceId)
      .on("postgres_changes", { event: "*", schema: "public", table: "roster" }, batch.schedule);
    if (includeAccountStatus) {
      channel.on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, batch.schedule);
    }
    channel.subscribe();
    return () => {
      batch.dispose();
      void supabase.removeChannel(channel);
    };
  }, [enabled, includeAccountStatus, instanceId, reload, supabase]);

  // 화면에서 고친 값은 실시간 알림을 기다리지 않고 바로 반영해야 탭을 오가도 남는다.
  const patchStudent = useCallback((studentId: string, patch: Partial<Roster>) => {
    setRoster((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, ...patch } : r)));
  }, []);

  if (loadedScope !== scope) {
    return { roster: [], passwordSetIds: new Set<string>(), loading: true, error: null, reload, patchStudent };
  }
  return { roster, passwordSetIds, loading, error, reload, patchStudent };
}
