"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { createClient } from "@/lib/supabase/client";
import {
  UNGROUPED_SECTION_ID,
  buildCardSections,
  buildJeongsiSections,
  computeJeongsiRankLabels,
  computeSectionRankLabels,
} from "@/lib/wonseo-rank";
import type { AdmissionMode, ScheduleEvent, WonseoCard, WonseoImage, WonseoCardGroup } from "@/lib/database.types";
import { applyCardPatch, type CardResult } from "@/lib/wonseo-result";

/** 빈 구역에도 카드를 끌어다 놓을 수 있게 구역마다 두는 드롭 영역의 id 접두어. */
export const SECTION_DROPPABLE_PREFIX = "section:";

type ConfirmOptions = {
  message: string;
  confirmLabel?: string;
  danger?: boolean;
};

type UseWonseoCardsOptions = {
  /** 학생 화면은 본인 학번, 교사 화면은 선택한 학생의 학번을 넘긴다. */
  studentId: string;
  /** 이 모집시기의 카드만 읽고 정렬한다. 수시와 정시의 순서는 서로 영향을 주지 않는다. */
  mode: AdmissionMode;
  /** 미분류 카드가 지망 번호를 받는지(학생별). */
  ungroupedRanked: boolean;
  setUngroupedRanked: (enabled: boolean) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  onError: (message: string) => void;
  onSuccess: (message: string) => void;
};

/**
 * 학생·교사 원서 화면이 공통으로 쓰는 카드 저장 규칙이다. 두 화면의 UI와 권한 범위는
 * 각각 유지하고, 카드 정렬·접수 표시·지망 순위처럼 어느 화면에서 해도 같은 결과여야 하는
 * DB 변경만 여기에서 한 번 관리한다.
 */
export function useWonseoCards({
  studentId,
  mode,
  ungroupedRanked,
  setUngroupedRanked,
  confirm,
  onError,
  onSuccess,
}: UseWonseoCardsOptions) {
  const supabase = useMemo(() => createClient(), []);
  const [loadedCards, setCards] = useState<WonseoCard[]>([]);
  // 학생이나 모드를 바꾼 직후 이전 목록이 잠깐이라도 섞여 보이지 않게 지금 조건의 카드만 쓴다.
  const cards = useMemo(
    () => loadedCards.filter((c) => c.student_id === studentId && c.admission_period === mode),
    [loadedCards, mode, studentId],
  );
  const scope = studentId + mode;
  const activeScope = useRef(scope);
  useEffect(() => { activeScope.current = scope; }, [scope]);
  const [loadedScope, setLoadedScope] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const latestRequest = useRef(0);
  const [groups, setGroups] = useState<WonseoCardGroup[]>([]);

  const reloadCards = useCallback(async () => {
    if (scope !== activeScope.current) return;
    const request = ++latestRequest.current;
    if (!studentId) {
      setCards([]);
      setGroups([]);
      return;
    }
    setLoadFailed(false);
    const [{ data, error }, { data: groupData, error: groupError }] = await Promise.all([
      supabase
        .from("wonseo_cards")
        .select("*, wonseo_images(id, card_id, student_id, storage_path, created_at)")
        .eq("student_id", studentId)
        .eq("admission_period", mode)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })
        .order("created_at", { referencedTable: "wonseo_images" })
        .returns<(WonseoCard & { wonseo_images: WonseoImage[] })[]>(),
      supabase
        .from("wonseo_card_groups")
        .select("*")
        .eq("student_id", studentId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);
    // 늦게 도착한 이전 요청이 지금 목록을 덮지 않게 한다.
    if (request !== latestRequest.current) return;
    if (error || groupError) {
      setLoadedScope("");
      setLoadFailed(true);
      return;
    }
    setLoadedScope(scope);
    setCards(data ?? []);
    setGroups(groupData ?? []);
  }, [mode, scope, studentId, supabase]);

  const sections = useMemo(
    () => (mode === "정시" ? buildJeongsiSections(cards) : buildCardSections(cards, groups, ungroupedRanked)),
    [cards, groups, mode, ungroupedRanked],
  );
  const rankLabels = useMemo(
    () => (mode === "정시" ? computeJeongsiRankLabels(sections) : computeSectionRankLabels(sections)),
    [mode, sections],
  );

  /** 화면 구역 순서를 그대로 펼쳐 sort_order·group_id를 다시 매기고, 바뀐 카드만 저장한다. */
  const saveSectionLayout = useCallback(
    async (nextSections: { id: string; cards: WonseoCard[] }[]) => {
      const flattened = nextSections.flatMap((section) =>
        section.cards.map((card) => ({
          ...card,
          // 정시 구역은 모집군이라 그룹이 없다.
          group_id: mode === "정시" || section.id === UNGROUPED_SECTION_ID ? null : section.id,
        })),
      );
      const next = flattened.map((card, index) => ({ ...card, sort_order: index }));
      const previous = new Map(cards.map((card) => [card.id, card]));
      const changed = next.filter((card) => {
        const before = previous.get(card.id);
        return !before || before.sort_order !== card.sort_order || before.group_id !== card.group_id;
      });
      if (!changed.length) return;
      const { error } = await supabase.rpc("save_card_order", {
        kind: "card",
        items: changed.map(c => ({ id: c.id, pos: c.sort_order, gid: c.group_id, stamp: c.updated_at })),
      });
      if (error) onError("순서 저장에 실패했습니다. 최신 목록을 확인해 주세요.");
      await reloadCards();
    },
    [cards, mode, onError, reloadCards, supabase],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reloadCards();
  }, [reloadCards]);

  const deleteCard = useCallback(
    async (card: WonseoCard) => {
      const ok = await confirm({
        message: `${card.university || "해당"} 원서 카드를 휴지통으로 옮길까요? 연결된 일정도 복원할 때까지 숨겨집니다.`,
        confirmLabel: "휴지통으로 이동",
      });
      if (!ok) return;
      const { error } = await supabase.rpc("archive_change", {
        sid: card.student_id, cid: card.id, operation: "archive", expected: card.updated_at,
      });
      if (error) {
        onError("휴지통으로 옮기지 못했습니다. 최신 원서를 확인해 주세요.");
        return;
      }
      onSuccess("휴지통으로 옮겼습니다.");
      await reloadCards();
    },
    [confirm, onError, onSuccess, reloadCards, supabase],
  );

  const toggleSubmitted = useCallback(
    async (card: WonseoCard) => {
      const turningOn = !card.is_submitted;
      // 별표 목록의 순서는 일반 카드 순서와 독립적이다. 새 카드는 접수 목록 마지막에 붙인다.
      const patch: { is_submitted: boolean; submitted_sort_order?: number } = { is_submitted: turningOn };
      if (turningOn) patch.submitted_sort_order = Math.max(-1, ...cards.filter((item) => item.is_submitted).map((item) => item.submitted_sort_order)) + 1;

      const { error } = await supabase.from("wonseo_cards").update(patch).eq("id", card.id).eq("updated_at", card.updated_at).select("id").single();
      if (error) {
        onError(error.code === "PGRST116" ? "다른 곳에서 정보가 변경되었습니다. 새로고침 후 다시 확인해 주세요." : "저장에 실패했습니다.");
        return;
      }
      await reloadCards();
    },
    [cards, onError, reloadCards, supabase],
  );

  /** 같은 구역 안에서 순서를 바꾸거나, 다른 구역의 카드(또는 구역 빈칸) 위에 놓으면 그 구역으로 옮긴다. */
  const reorderCards = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const activeId = String(active.id);
      const overId = String(over.id);

      const fromSection = sections.find((s) => s.cards.some((c) => c.id === activeId));
      const toSection = overId.startsWith(SECTION_DROPPABLE_PREFIX)
        ? sections.find((s) => s.id === overId.slice(SECTION_DROPPABLE_PREFIX.length))
        : sections.find((s) => s.cards.some((c) => c.id === overId));
      if (!fromSection || !toSection) return;
      if (mode === "정시" && fromSection !== toSection) {
        onError("모집군은 대학이 정한 값이라 끌어서 바꿀 수 없어요. 카드 수정에서 바꿔 주세요.");
        return;
      }

      const nextSections = sections.map((s) => ({ id: s.id, cards: [...s.cards] }));
      const from = nextSections.find((s) => s.id === fromSection.id)!;
      const to = nextSections.find((s) => s.id === toSection.id)!;

      if (from === to) {
        const oldIndex = from.cards.findIndex((c) => c.id === activeId);
        const newIndex = from.cards.findIndex((c) => c.id === overId);
        if (oldIndex === -1 || newIndex === -1) return;
        from.cards = arrayMove(from.cards, oldIndex, newIndex);
      } else {
        const oldIndex = from.cards.findIndex((c) => c.id === activeId);
        const [moved] = from.cards.splice(oldIndex, 1);
        const overIndex = to.cards.findIndex((c) => c.id === overId);
        to.cards.splice(overIndex === -1 ? to.cards.length : overIndex, 0, moved);
      }
      await saveSectionLayout(nextSections);
    },
    [mode, onError, saveSectionLayout, sections],
  );

  /** 카드 메뉴의 "그룹 이동": 대상 구역 맨 끝으로 옮긴다(휴대폰에서 드래그 대신 쓴다). */
  const moveCardToGroup = useCallback(
    async (card: WonseoCard, groupId: string | null) => {
      const targetId = groupId ?? UNGROUPED_SECTION_ID;
      const nextSections = sections.map((s) => ({
        id: s.id,
        cards: s.cards.filter((c) => c.id !== card.id),
      }));
      const target = nextSections.find((s) => s.id === targetId);
      if (!target) return;
      target.cards.push(card);
      await saveSectionLayout(nextSections);
    },
    [saveSectionLayout, sections],
  );

  const createGroup = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return false;
      const { error } = await supabase.from("wonseo_card_groups").insert({
        student_id: studentId,
        name: trimmed.slice(0, 20),
        sort_order: groups.length === 0 ? 0 : Math.max(...groups.map((g) => g.sort_order)) + 1,
        is_ranked: false,
      });
      if (error) {
        onError("그룹을 만들지 못했습니다.");
        return false;
      }
      await reloadCards();
      return true;
    },
    [groups, onError, reloadCards, studentId, supabase],
  );

  const renameGroup = useCallback(
    async (group: WonseoCardGroup, name: string) => {
      const trimmed = name.trim().slice(0, 20);
      if (!trimmed || trimmed === group.name) return;
      const { error } = await supabase.from("wonseo_card_groups").update({ name: trimmed }).eq("id", group.id).eq("name", group.name).eq("is_ranked", group.is_ranked).select("id").single();
      if (error) {
        onError("이름을 바꾸지 못했습니다.");
        return;
      }
      await reloadCards();
    },
    [onError, reloadCards, supabase],
  );

  const toggleGroupRanked = useCallback(
    async (group: WonseoCardGroup) => {
      const { error } = await supabase
        .from("wonseo_card_groups")
        .update({ is_ranked: !group.is_ranked })
        .eq("id", group.id).eq("name", group.name).eq("is_ranked", group.is_ranked).select("id").single();
      if (error) {
        onError(error.code === "PGRST116" ? "다른 곳에서 정보가 변경되었습니다. 새로고침 후 다시 확인해 주세요." : "저장에 실패했습니다.");
        return;
      }
      await reloadCards();
    },
    [onError, reloadCards, supabase],
  );

  /** 그룹 순서를 한 칸 위(-1)/아래(+1)로 옮긴다. 순서는 지망 번호 순서에도 반영된다. */
  const moveGroup = useCallback(
    async (group: WonseoCardGroup, direction: -1 | 1) => {
      const ordered = [...groups].sort((a, b) => a.sort_order - b.sort_order);
      const index = ordered.findIndex((g) => g.id === group.id);
      const swapIndex = index + direction;
      if (index === -1 || swapIndex < 0 || swapIndex >= ordered.length) return;
      const reordered = arrayMove(ordered, index, swapIndex);
      const { error } = await supabase.rpc("save_card_order", {
        kind: "group",
        items: reordered.map((g, pos) => ({ id: g.id, pos, previous: g.sort_order })),
      });
      if (error) onError("그룹 순서 저장에 실패했습니다.");
      await reloadCards();
    },
    [groups, onError, reloadCards, supabase],
  );

  const deleteGroup = useCallback(
    async (group: WonseoCardGroup) => {
      const count = cards.filter((c) => c.group_id === group.id).length;
      const ok = await confirm({
        message:
          count > 0
            ? `"${group.name}" 그룹을 삭제할까요? 안에 있는 카드 ${count}개는 지워지지 않고 미분류로 옮겨집니다.`
            : `"${group.name}" 그룹을 삭제할까요?`,
        confirmLabel: "삭제",
        danger: true,
      });
      if (!ok) return;
      const { error } = await supabase.from("wonseo_card_groups").delete().eq("id", group.id).eq("name", group.name).eq("is_ranked", group.is_ranked).select("id").single();
      if (error) {
        onError("휴지통으로 옮기지 못했습니다. 최신 원서를 확인해 주세요.");
        return;
      }
      await reloadCards();
    },
    [cards, confirm, onError, reloadCards, supabase],
  );

  const reorderSubmittedCards = useCallback(
    async (event: DragEndEvent, submittedCards: WonseoCard[]) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const oldIndex = submittedCards.findIndex((card) => card.id === active.id);
      const newIndex = submittedCards.findIndex((card) => card.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;

      const reordered = arrayMove(submittedCards, oldIndex, newIndex).map((card, index) => ({
        ...card,
        submitted_sort_order: index,
      }));
      const { error } = await supabase.rpc("save_card_order", {
        kind: "submitted",
        items: reordered.map(c => ({ id: c.id, pos: c.submitted_sort_order, stamp: c.updated_at })),
      });
      if (error) onError("접수 순서 저장에 실패했습니다.");
      await reloadCards();
    },
    [onError, reloadCards, supabase],
  );

  // 연달아 입력한 수험번호와 일정은 직전 저장이 반환한 시각으로 이어서 저장한다.
  const pending = useRef(new Map<string, Promise<string | null>>());
  const saveSubmittedFields = useCallback(
    async (card: WonseoCard, fields: { applicationNumber: string; scheduleEvents: ScheduleEvent[] }) => {
      const previous = pending.current.get(card.id);
      const write = async () => {
        const stamp = previous ? await previous : card.updated_at;
        if (!stamp) return null;
        const { data, error } = await supabase.from("wonseo_cards")
          .update({
            application_number: fields.applicationNumber.trim() || null,
            schedule_events: fields.scheduleEvents,
          })
          .eq("id", card.id).eq("updated_at", stamp).select().single();
        if (error) {
          onError(error.code === "PGRST116" ? "원서가 변경되었습니다. 입력 내용을 복사한 후 다시 열어 주세요." : "수험번호·일정 저장에 실패했습니다.");
          return null;
        }
        if (pending.current.get(card.id) === task) {
          setCards(rows => rows.map(c => c.id === card.id ? { ...c, ...data } : c));
        }
        return data.updated_at;
      };
      const task: Promise<string | null> = Promise.resolve().then(write);
      pending.current.set(card.id, task);
      await task;
      if (pending.current.get(card.id) === task) pending.current.delete(card.id);
    },
    [onError, supabase],
  );

  /** 발표 결과는 버튼 한 번에 바로 바뀌어 보이도록 화면을 먼저 고치고 저장한다. */
  const saveResult = useCallback(
    async (card: WonseoCard, result: CardResult) => {
      // 예비 번호를 연달아 입력해도 충돌하지 않게, 직전 저장이 돌려준 시각으로 이어서 저장한다.
      const previous = pending.current.get(card.id);
      setCards((prev) => applyCardPatch(prev, card, result));
      const write = async () => {
        const stamp = previous ? await previous : card.updated_at;
        if (!stamp) return null;
        const { data, error } = await supabase.from("wonseo_cards").update(result).eq("id", card.id).eq("updated_at", stamp).select("updated_at").single();
        if (error) {
          onError("결과 저장에 실패했습니다.");
          return null;
        }
        return data.updated_at;
      };
      const task: Promise<string | null> = Promise.resolve().then(write);
      pending.current.set(card.id, task);
      await task;
      // 뒤에 이어진 저장이 있으면 그쪽에서 다시 읽는다. 다시 읽기 전까지는 card.updated_at이 낡아서 기록을 남겨 둔다.
      if (pending.current.get(card.id) !== task) return;
      await reloadCards();
      if (pending.current.get(card.id) === task) pending.current.delete(card.id);
    },
    [onError, reloadCards, supabase],
  );

  const saveRank = useCallback(
    async (card: WonseoCard, text: string) => {
      const value = text.trim() || null;
      if (value === card.rank) return;
      const { error } = await supabase.from("wonseo_cards").update({ rank: value }).eq("id", card.id).eq("updated_at", card.updated_at).select("id").single();
      if (error) {
        onError("지망 칸 저장에 실패했습니다.");
        return;
      }
      await reloadCards();
    },
    [onError, reloadCards, supabase],
  );

  /** 미분류 구역의 "지망 번호 받기" 스위치. 카드에 적어 둔 메모(rank)는 그대로 둔다. */
  const toggleUngroupedRanked = useCallback(async () => {
    const next = !ungroupedRanked;
    const { error } = await supabase.from("roster").update({ rank_auto_assign: next }).eq("student_id", studentId);
    if (error) {
      onError("변경에 실패했습니다.");
      return;
    }
    setUngroupedRanked(next);
  }, [onError, setUngroupedRanked, studentId, supabase, ungroupedRanked]);

  return {
    cards,
    groups,
    sections,
    rankLabels,
    moveCardToGroup,
    createGroup,
    renameGroup,
    toggleGroupRanked,
    moveGroup,
    deleteGroup,
    reloadCards,
    cardStatus: loadFailed ? "error" as const : loadedScope === scope ? "ready" as const : "loading" as const,
    deleteCard,
    toggleSubmitted,
    reorderCards,
    reorderSubmittedCards,
    saveSubmittedFields,
    saveResult,
    saveRank,
    toggleUngroupedRanked,
  };
}
