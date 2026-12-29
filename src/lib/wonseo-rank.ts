import { RECRUITMENT_GROUPS } from "@/lib/wonseo-constants";
import type { WonseoCard, WonseoCardGroup } from "@/lib/database.types";

/** "접수한 원서" 화면: 카드 목록(이미 그 화면 순서)을 그대로 세어 "N지망"을 매긴다. */
export function computeAutoRankLabels(cards: WonseoCard[]): string[] {
  return cards.map((card, i) => card.recruitment_group ?? `${i + 1}지망`);
}

/** 정시 카드의 모집군 순서(가→나→다→구분 없음). 수시 카드는 모두 같은 값이라 원래 순서가 유지된다. */
export function groupOrder(card: Pick<WonseoCard, "recruitment_group">): number {
  return card.recruitment_group ? RECRUITMENT_GROUPS.indexOf(card.recruitment_group) : 0;
}

/**
 * "접수한 원서" 순서: 정시는 군별로 모으고, 그 안에서 학생이 정한 순서를 따른다. 번호가 겹친 카드는
 * 카드 순서로 가른다. 읽어 온 순서에 맡기면 정렬 없이 읽는 교사 표와 카드 보기가 어긋난다.
 */
export function submittedInOrder(cards: WonseoCard[]): WonseoCard[] {
  return cards
    .filter((c) => c.is_submitted)
    .sort(
      (a, b) =>
        groupOrder(a) - groupOrder(b) ||
        a.submitted_sort_order - b.submitted_sort_order ||
        a.sort_order - b.sort_order ||
        (a.created_at ?? "").localeCompare(b.created_at ?? ""),
    );
}

/**
 * 접수 표시가 2곳 이상인 군. 일반대는 군마다 1곳만 지원할 수 있어 학생이 확인하게 알려 준다.
 * '군 구분 없음'(전문대·산업대 등)은 이 제한이 없어 뺀다.
 */
export function overbookedGroups(submitted: WonseoCard[]): string[] {
  return RECRUITMENT_GROUPS.filter(
    (g) => g !== "군 구분 없음" && submitted.filter((c) => c.recruitment_group === g).length > 1,
  );
}

export const UNGROUPED_SECTION_ID = "ungrouped";

export type WonseoCardSection = {
  /** 그룹 id, 미분류면 UNGROUPED_SECTION_ID. */
  id: string;
  group: WonseoCardGroup | null;
  cards: WonseoCard[];
  /** 이 구역 카드가 N지망 번호를 받는지. */
  ranked: boolean;
};

/**
 * 카드 보기 화면의 구역 목록. 그룹을 sort_order 순으로 먼저 보여주고 미분류를 마지막에 둔다.
 * 지망 번호는 "지망 번호 받기"를 켠 구역의 카드만 받는다. 미분류의 스위치는 학생별 값
 * (ungroupedRanked, 기본 켜짐)이라 그룹을 안 쓰는 학생은 예전처럼 모든 카드가 번호를 받는다.
 */
export function buildCardSections(
  cards: WonseoCard[],
  groups: WonseoCardGroup[],
  ungroupedRanked: boolean,
): WonseoCardSection[] {
  const groupIds = new Set(groups.map((g) => g.id));
  const sortedGroups = [...groups].sort((a, b) => a.sort_order - b.sort_order);
  const sections: WonseoCardSection[] = sortedGroups.map((group) => ({
    id: group.id,
    group,
    cards: cards.filter((c) => c.group_id === group.id),
    ranked: group.is_ranked,
  }));
  sections.push({
    id: UNGROUPED_SECTION_ID,
    group: null,
    cards: cards.filter((c) => !c.group_id || !groupIds.has(c.group_id)),
    ranked: ungroupedRanked,
  });
  return sections;
}

/**
 * 정시 카드 보기의 구역. 가·나·다군은 비어 있어도 항상 보이고 '군 구분 없음'은 카드가 있을 때만 나온다.
 * 구역 id가 곧 모집군 이름이다.
 */
export function buildJeongsiSections(cards: WonseoCard[]): WonseoCardSection[] {
  return RECRUITMENT_GROUPS.map((name, i) => ({
    id: name,
    group: { id: name, student_id: "", name, sort_order: i, is_ranked: true, created_at: "" },
    cards: cards.filter((c) => c.recruitment_group === name),
    ranked: true,
  })).filter((s) => s.id !== "군 구분 없음" || s.cards.length > 0);
}

/** 군 안에서의 순서 라벨(예: "가군 1순위"). 수시처럼 군을 넘어 이어 세지 않는다. */
export function computeJeongsiRankLabels(sections: WonseoCardSection[]): Map<string, string> {
  return new Map(sections.flatMap((s) => s.cards.map((card, i) => [card.id, `${s.id} ${i + 1}순위`] as const)));
}

/** 화면 순서대로 번호 받는 구역의 카드에만 "N지망"을 매긴다. 번호가 없으면 결과에 없다. */
export function computeSectionRankLabels(sections: WonseoCardSection[]): Map<string, string> {
  const labels = new Map<string, string>();
  let rank = 0;
  for (const section of sections) {
    if (!section.ranked) continue;
    for (const card of section.cards) {
      rank += 1;
      labels.set(card.id, `${rank}지망`);
    }
  }
  return labels;
}
