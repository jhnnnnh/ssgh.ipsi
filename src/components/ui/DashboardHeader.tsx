"use client";

import type { ReactNode } from "react";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import type { AdmissionMode } from "@/lib/database.types";

const MODES: AdmissionMode[] = ["수시", "정시"];

/** 학생·교사·전체관리자가 공유하는 앱 이름, 주요 탭, 계정 도구 머리글. */
export function DashboardHeader({
  context,
  mode,
  onModeChange,
  items,
  active,
  onChange,
  actions,
}: {
  context: string;
  /** 원서·대입정보·합격률계산기를 수시용과 정시용으로 바꾼다. 지금 보던 탭은 그대로 둔다. */
  mode: AdmissionMode;
  onModeChange: (mode: AdmissionMode) => void;
  items: TabItem[];
  active: string;
  onChange: (key: string) => void;
  actions: ReactNode;
}) {
  return (
    <header className="app-header">
      <div className="app-header-brand">
        <span className="app-name">삼성여고 2026 입시</span>
        <div className="mode-switch" role="group" aria-label="모집시기">
          {MODES.map((option) => (
            <button key={option} type="button" aria-pressed={mode === option} onClick={() => onModeChange(option)}>
              {option}
            </button>
          ))}
        </div>
        <span className="app-context">{context}</span>
      </div>
      <Tabs items={items} active={active} onChange={onChange} />
      <div className="app-header-actions">{actions}</div>
    </header>
  );
}
