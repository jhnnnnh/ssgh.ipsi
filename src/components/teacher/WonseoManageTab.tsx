"use client";

import { WonseoLoadState } from "@/components/wonseo/WonseoLoadState";
import { Archive } from "@/components/ui/Archive";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileSpreadsheet, GraduationCap, Layers, LayoutGrid, Star, Table2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";
import { useToast } from "@/components/providers/ToastProvider";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import { useUngroupedRanked } from "@/lib/hooks/useUngroupedRanked";
import { useWonseoCards } from "@/lib/hooks/useWonseoCards";
import { Card } from "@/components/ui/Card";
import { CsatScoresButton } from "@/components/wonseo/CsatScoresButton";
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
import { WonseoTableView } from "@/components/teacher/WonseoTableView";
import { WonseoListView } from "@/components/teacher/WonseoListView";
import { exportWonseoExcel, exportWonseoListExcel } from "@/lib/wonseo-excel";
import type { WonseoListRow, WonseoListSort } from "@/lib/wonseo-table-data";
import { parseBirthDate } from "@/lib/birth-date";
import { applyCardPatch } from "@/lib/wonseo-result";
import type { AdmissionMode, Roster, WonseoCard, WonseoCardGroup } from "@/lib/database.types";

type ViewMode = "cards" | "table" | "submittedTable";

export function WonseoManageTab({
  roster,
  mode,
  onStudentPatch,
}: {
  roster: Roster[];
  mode: AdmissionMode;
  onStudentPatch: (studentId: string, patch: Partial<Roster>) => void;
}) {
  const showToast = useToast();
  const confirm = useConfirm();
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const { ungroupedRanked, setUngroupedRanked } = useUngroupedRanked(selectedStudentId);

  const [viewMode, setViewMode] = useState<ViewMode>("cards");
  /** 전체 보기·접수한 원서 보기의 표 모양: 학생별 표(원서가 옆으로) / 원서 목록(원서 1장 = 1줄, 필터). */
  const [tableLayout, setTableLayout] = useState<"student" | "list">("student");
  /** 원서 목록에 지금 보이는 줄. 엑셀을 화면 그대로 내보낼 때 쓴다. */
  const [listShown, setListShown] = useState<{ rows: WonseoListRow[]; sort: WonseoListSort }>({
    rows: [],
    sort: "student",
  });
  const [loadedCards, setAllCards] = useState<WonseoCard[]>([]);
  const [allGroups, setAllGroups] = useState<WonseoCardGroup[]>([]);
  // "지망 번호 받기" 스위치는 학생이 수시로 바꾸므로 명단을 읽은 때의 값을 쓰지 않고 표를 열 때 다시 읽는다.
  const [rankSwitches, setRankSwitches] = useState(new Map<string, boolean>());
  const tableRoster = useMemo(
    () => roster.map((r) => ({ ...r, rank_auto_assign: rankSwitches.get(r.student_id) ?? r.rank_auto_assign })),
    [roster, rankSwitches],
  );
  // 모드를 바꾼 직후 새 목록이 오기 전에도 수시와 정시가 섞여 보이지 않게 한다.
  const allCards = useMemo(() => loadedCards.filter((c) => c.admission_period === mode), [loadedCards, mode]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<WonseoCard | null>(null);
  const [exporting, setExporting] = useState(false);
  const [showRecentResults, setShowRecentResults] = useState(false);
  const [studentView, setStudentView] = useState<"all" | "submitted">("all");
  const [cardColumns, setCardColumns] = useCardColumns("wonseo-card-columns:teacher");
  const gridClassName = cardGridClassName(cardColumns);

  const supabase = useMemo(() => createClient(), []);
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
    studentId: selectedStudentId,
    mode,
    ungroupedRanked,
    setUngroupedRanked,
    confirm,
    onError: (message) => showToast(message, "error"),
    onSuccess: (message) => showToast(message, "success"),
  });

  /** 지금 반·모드의 카드만 읽는다. 전체관리자는 전교생 카드를 볼 수 있어 거르지 않으면 한 번에 읽는 한도를 넘는다. */
  const fetchClassCards = () =>
    supabase
      .from("wonseo_cards")
      .select("*")
      .eq("admission_period", mode)
      .in("student_id", roster.map((r) => r.student_id));

  const [tableStatus, setTableStatus] = useState<"loading" | "ready" | "error">("loading");
  const latestRequest = useRef(0);
  const reloadAll = async () => {
    const request = ++latestRequest.current;
    const ids = roster.map((r) => r.student_id);
    const [{ data, error }, { data: groupData, error: groupError }, { data: switches, error: switchError }] = await Promise.all([
      fetchClassCards(),
      // 지망 번호를 카드 보기와 같게 매기려면 그룹 순서도 필요하다.
      supabase.from("wonseo_card_groups").select("*").in("student_id", ids),
      supabase.from("roster").select("student_id, rank_auto_assign").in("student_id", ids),
    ]);
    if (request !== latestRequest.current) return;
    if (error || groupError || switchError) {
      setTableStatus("error");
      return;
    }
    setAllCards(data ?? []);
    setAllGroups(groupData ?? []);
    setRankSwitches(new Map((switches ?? []).map((r) => [r.student_id, r.rank_auto_assign])));
    setTableStatus("ready");
  };

  /** 표 칸에서 고친 값을 화면에 먼저 반영하고 DB에 저장한다. 실패하면 DB 값으로 되돌린다. */
  async function saveBirthDate(studentId: string, raw: string) {
    const value = raw.trim() ? parseBirthDate(raw) : null;
    if (raw.trim() && !value) {
      showToast("생년월일은 080315처럼 입력해 주세요.", "error");
      return;
    }
    const before = roster.find((r) => r.student_id === studentId)?.birth_date ?? null;
    onStudentPatch(studentId, { birth_date: value });
    const { error } = await supabase.from("roster").update({ birth_date: value }).eq("student_id", studentId);
    if (error) {
      showToast("저장에 실패했습니다.", "error");
      onStudentPatch(studentId, { birth_date: before });
    }
  }

  const pendingSaves = useRef(new Map<string, Promise<string | null>>());
  async function patchCard(card: WonseoCard, patch: Partial<WonseoCard>) {
    setAllCards((prev) => applyCardPatch(prev, card, patch));
    // 연달아 고쳐도 충돌하지 않게, 직전 저장이 돌려준 시각으로 이어서 저장한다.
    const previous = pendingSaves.current.get(card.id);
    const write = async () => {
      const stamp = previous ? await previous : card.updated_at;
      if (!stamp) return null;
      const { data, error } = await supabase.from("wonseo_cards").update(patch).eq("id", card.id).eq("updated_at", stamp).select("updated_at").single();
      if (error) {
        showToast("저장에 실패했습니다.", "error");
        return null;
      }
      return data.updated_at;
    };
    const task: Promise<string | null> = Promise.resolve().then(write);
    pendingSaves.current.set(card.id, task);
    await task;
    if (pendingSaves.current.get(card.id) !== task) return;
    await reloadAll();
    if (pendingSaves.current.get(card.id) === task) pendingSaves.current.delete(card.id);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStudentView("all");
  }, [selectedStudentId]);

  function switchView(next: ViewMode) {
    if (viewMode === next) return;
    setTableStatus("loading");
    setListShown({ rows: [], sort: "student" });
    setViewMode(next);
    if (next === "cards") void reloadCards();
    else void reloadAll();
  }

  function openCreate() {
    setEditingCard(null);
    setModalOpen(true);
  }
  function openEdit(card: WonseoCard) {
    setEditingCard(card);
    setModalOpen(true);
  }

  async function handleExportExcel(variant: "all" | "submitted" = "all") {
    if (tableLayout === "list") {
      if (listShown.rows.length === 0) {
        showToast("내보낼 원서가 없습니다.", "error");
        return;
      }
      setExporting(true);
      await exportWonseoListExcel(tableRoster, allCards, listShown.rows, variant, listShown.sort === "student", mode, allGroups);
      setExporting(false);
      return;
    }
    setExporting(true);
    const { data, error } = await fetchClassCards();
    if (error || !data) {
      showToast("엑셀 데이터를 불러오지 못했습니다.", "error");
      setExporting(false);
      return;
    }
    const relevant = variant === "submitted" ? data.filter((c) => c.is_submitted) : data;
    if (relevant.length === 0) {
      showToast(variant === "submitted" ? "접수 표시된 원서가 없습니다." : "등록된 원서 카드가 없습니다.", "error");
      setExporting(false);
      return;
    }
    await exportWonseoExcel(tableRoster, data, variant, mode, allGroups);
    setExporting(false);
  }


  return (
    <div className="space-y-6">
      <Card className="space-y-5">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => switchView("cards")}
            className={cn(
              "shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-sm font-bold transition flex items-center gap-1.5",
              viewMode === "cards"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>카드 보기</span>
          </button>
          <button
            onClick={() => switchView("table")}
            className={cn(
              "shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-sm font-bold transition flex items-center gap-1.5",
              viewMode === "table"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>전체 보기</span>
          </button>
          <button
            onClick={() => switchView("submittedTable")}
            className={cn(
              "shrink-0 whitespace-nowrap px-3.5 py-2 rounded-xl text-sm font-bold transition flex items-center gap-1.5",
              viewMode === "submittedTable"
                ? "bg-amber-500 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            <Star className="w-3.5 h-3.5" fill={viewMode === "submittedTable" ? "currentColor" : "none"} />
            <span>접수한 원서 보기</span>
          </button>
        </div>

        {viewMode === "cards" ? (
          <>
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <label className="text-xs font-bold text-slate-700 shrink-0">대상 학생 선택:</label>
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full sm:w-64 bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- 학생을 선택하세요 --</option>
                  {roster.map((r) => (
                    <option key={r.student_id} value={r.student_id}>
                      {r.student_id} {r.name}
                    </option>
                  ))}
                </select>
                {selectedStudentId && (
                  <SubmittedViewToggle
                    active={studentView === "submitted"}
                    count={cards.filter((c) => c.is_submitted).length}
                    onToggle={() => setStudentView((v) => (v === "all" ? "submitted" : "all"))}
                  />
                )}
                {selectedStudentId && <Archive key={selectedStudentId + mode} studentId={selectedStudentId} mode={mode} reload={reloadCards} />}
                {selectedStudentId && mode === "정시" && <CsatScoresButton studentId={selectedStudentId} />}
              </div>
              {selectedStudentId && (
                <WonseoCardToolbar
                  hidden={studentView !== "all" || cardStatus !== "ready"}
                  showRecentResults={showRecentResults}
                  onToggleRecentResults={() => setShowRecentResults((v) => !v)}
                                                      cardColumns={cardColumns}
                  onChangeCardColumns={setCardColumns}
                  onCreate={openCreate}
                />
              )}
            </div>

            {selectedStudentId ? (
              cardStatus !== "ready" ? <WonseoLoadState status={cardStatus} retry={reloadCards} /> : studentView === "submitted" ? (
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
                <WonseoEmptyState icon={<Layers className="w-6 h-6" />} title="이 학생은 아직 등록한 원서 카드가 없습니다.">
                  <strong className="text-indigo-600">[원서 추가]</strong> 버튼으로 학생 대신 등록할 수 있어요.
                </WonseoEmptyState>
              )
            ) : (
              <WonseoEmptyState icon={<GraduationCap className="w-6 h-6" />} title="학생을 선택해 주세요.">
                상단에서 학생을 선택하면 해당 학생의 {mode} 원서 카드가 표시됩니다.
              </WonseoEmptyState>
            )}
          </>
        ) : tableStatus !== "ready" ? (
          <WonseoLoadState status={tableStatus} retry={() => { setTableStatus("loading"); void reloadAll(); }} />
        ) : viewMode === "table" ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <TableLayoutToggle value={tableLayout} onChange={setTableLayout} />
              <button
                onClick={() => handleExportExcel("all")}
                disabled={exporting}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition flex items-center gap-1.5 disabled:opacity-60"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exporting ? "생성 중..." : "엑셀 일괄 다운로드"}</span>
              </button>
            </div>
            {tableLayout === "list" ? (
              <WonseoListView
                roster={tableRoster}
                cards={allCards} groups={allGroups}
                mode={mode}
                onPatch={patchCard} onBirthChange={saveBirthDate}
                onShownChange={setListShown}
              />
            ) : (
              <WonseoTableView roster={tableRoster} cards={allCards} groups={allGroups} mode={mode} onPatch={patchCard} onBirthChange={saveBirthDate} />
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <TableLayoutToggle value={tableLayout} onChange={setTableLayout} />
              <button
                onClick={() => handleExportExcel("submitted")}
                disabled={exporting}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition flex items-center gap-1.5 disabled:opacity-60"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exporting ? "생성 중..." : "엑셀 일괄 다운로드"}</span>
              </button>
            </div>
            {tableLayout === "list" ? (
              <WonseoListView
                roster={tableRoster}
                cards={allCards} groups={allGroups}
                mode={mode}
                variant="submitted"
                onPatch={patchCard} onBirthChange={saveBirthDate}
                onShownChange={setListShown}
              />
            ) : (
              <WonseoTableView
                roster={tableRoster}
                cards={allCards} groups={allGroups}
                mode={mode}
                variant="submitted"
                onPatch={patchCard} onBirthChange={saveBirthDate}
              />
            )}
          </div>
        )}
      </Card>


      {selectedStudentId && (
        <WonseoCardModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          studentId={selectedStudentId}
          mode={mode}
          editingCard={editingCard}
          nextSortOrder={cards.length}
          onSaved={reloadCards}
        />
      )}
    </div>
  );
}

function TableLayoutToggle({
  value,
  onChange,
}: {
  value: "student" | "list";
  onChange: (value: "student" | "list") => void;
}) {
  const options = [
    { key: "student", label: "학생별 표" },
    { key: "list", label: "원서 목록" },
  ] as const;
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="표 모양">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold transition",
            value === o.key ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
