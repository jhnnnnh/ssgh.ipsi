"use client";

import { WonseoLoadState } from "@/components/wonseo/WonseoLoadState";
import { Archive } from "@/components/ui/Archive";

import { useState } from "react";
import { Layers } from "lucide-react";
import { useToast } from "@/components/providers/ToastProvider";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import { useUngroupedRanked } from "@/lib/hooks/useUngroupedRanked";
import { useWonseoCards } from "@/lib/hooks/useWonseoCards";
import { WonseoCardModal } from "@/components/wonseo/WonseoCardModal";
import { WonseoCardBoard } from "@/components/wonseo/WonseoCardBoard";
import {
  SubmittedCardList,
  SubmittedViewToggle,
  WonseoCardToolbar,
  WonseoEmptyState,
  cardGridClassName,
  useCardColumns,
} from "@/components/wonseo/WonseoCardControls";
import { CsatScoresButton } from "@/components/wonseo/CsatScoresButton";
import type { AdmissionMode, WonseoCard } from "@/lib/database.types";

export function WonseoTab({ studentId, mode }: { studentId: string; mode: AdmissionMode }) {
  const showToast = useToast();
  const confirm = useConfirm();
  const { ungroupedRanked, setUngroupedRanked } = useUngroupedRanked(studentId);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<WonseoCard | null>(null);
  const [showRecentResults, setShowRecentResults] = useState(false);
  const [view, setView] = useState<"all" | "submitted">("all");
  const [cardColumns, setCardColumns] = useCardColumns(`wonseo-card-columns:${studentId}`);
  const gridClassName = cardGridClassName(cardColumns);

  const {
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
    cardStatus,
    deleteCard,
    toggleSubmitted,
    reorderCards,
    reorderSubmittedCards,
    saveSubmittedFields,
    saveResult,
    saveRank,
    toggleUngroupedRanked,
  } = useWonseoCards({
    studentId,
    mode,
    ungroupedRanked,
    setUngroupedRanked,
    confirm,
    onError: (message) => showToast(message, "error"),
    onSuccess: (message) => showToast(message, "success"),
  });

  function openCreate() {
    setEditingCard(null);
    setModalOpen(true);
  }
  function openEdit(card: WonseoCard) {
    setEditingCard(card);
    setModalOpen(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">나의 {mode} 카드</h3>
          <Archive key={studentId + mode} studentId={studentId} mode={mode} reload={reloadCards} />
          <SubmittedViewToggle
            active={view === "submitted"}
            count={cards.filter((c) => c.is_submitted).length}
            onToggle={() => setView((v) => (v === "all" ? "submitted" : "all"))}
          />
          {mode === "정시" && <CsatScoresButton studentId={studentId} />}
        </div>
        <WonseoCardToolbar
          hidden={view !== "all" || cardStatus !== "ready"}
          showRecentResults={showRecentResults}
          onToggleRecentResults={() => setShowRecentResults((v) => !v)}
          cardColumns={cardColumns}
          onChangeCardColumns={setCardColumns}
          onCreate={openCreate}
        />
      </div>

      {cardStatus !== "ready" ? <WonseoLoadState status={cardStatus} retry={reloadCards} /> : view === "submitted" ? (
        <SubmittedCardList
          cards={cards}
          gridClassName={gridClassName}
          onEdit={openEdit}
          onDelete={(card) => void deleteCard(card)}
          onToggleSubmitted={(card) => void toggleSubmitted(card)}
          onRankChange={(card, text) => void saveRank(card, text)}
          onReorder={(e, submitted) => void reorderSubmittedCards(e, submitted)}
          onSubmittedFieldsCommit={(card, fields) => void saveSubmittedFields(card, fields)}
          onResultChange={(card, result) => void saveResult(card, result)}
        />
      ) : cards.length > 0 ? (
        <WonseoCardBoard
          fixedSections={mode === "정시"}
          sections={sections}
          groups={groups}
          rankLabels={rankLabels}
          gridClassName={gridClassName}
          showRecentResults={showRecentResults}
          onEdit={openEdit}
          onDelete={(card) => void deleteCard(card)}
          onToggleSubmitted={(card) => void toggleSubmitted(card)}
          onRankChange={(card, text) => void saveRank(card, text)}
          onReorder={(e) => void reorderCards(e)}
          onMoveCardToGroup={(card, groupId) => void moveCardToGroup(card, groupId)}
          onCreateGroup={createGroup}
          onRenameGroup={(group, name) => void renameGroup(group, name)}
          onToggleGroupRanked={(group) => void toggleGroupRanked(group)}
          onToggleUngroupedRanked={() => void toggleUngroupedRanked()}
          onMoveGroup={(group, direction) => void moveGroup(group, direction)}
          onDeleteGroup={(group) => void deleteGroup(group)}
        />
      ) : (
        <WonseoEmptyState icon={<Layers className="w-6 h-6" />} title={`등록된 ${mode} 원서 카드가 없습니다.`}>
          상단의 <strong className="text-indigo-600">[원서 추가]</strong> 버튼을 눌러{" "}
          {mode === "정시" ? "모집군별" : "지망 순위별"} 대학 및 모집단위 정보를 등록해 보세요.
        </WonseoEmptyState>
      )}

      <WonseoCardModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        studentId={studentId}
        mode={mode}
        editingCard={editingCard}
        nextSortOrder={cards.length}
        onSaved={reloadCards}
      />
    </div>
  );
}
