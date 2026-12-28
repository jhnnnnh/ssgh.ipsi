"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/providers/ToastProvider";

/**
 * 합격자 조회에 옮겨 적는 값(생년월일·수험번호). 누르면 바로 복사되고, 고칠 때만 옆의 연필을 누른다.
 * 값이 없으면 빈칸으로 두고, 누르면 입력칸이 된다.
 */
export function CopyCell({
  value,
  label,
  onCommit,
  className,
}: {
  value: string;
  label: string;
  onCommit: (value: string) => void;
  className?: string;
}) {
  const showToast = useToast();
  const [editing, setEditing] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${label} 복사: ${value}`, "success");
    } catch {
      showToast("복사하지 못했습니다.", "error");
    }
  }

  if (editing) {
    return (
      <input
        autoFocus
        defaultValue={value}
        aria-label={label}
        maxLength={30}
        onBlur={(e) => {
          setEditing(false);
          const next = e.target.value.trim();
          if (next !== value) onCommit(next);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.currentTarget.value = value;
            e.currentTarget.blur();
          }
        }}
        className={cn("w-full bg-white rounded px-0.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-300", className)}
      />
    );
  }

  if (!value) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`${label} 입력`}
        title={`${label} 입력`}
        className={cn("block w-full h-4 rounded cursor-text hover:bg-slate-100", className)}
      />
    );
  }

  return (
    <span className={cn("group inline-flex items-center gap-1 max-w-full", className)}>
      <button type="button" onClick={copy} title={`${label} 복사`} className="rounded text-left break-all cursor-copy hover:bg-indigo-50 hover:text-indigo-700">
        {value}
      </button>
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={`${label} 수정`}
        className="shrink-0 text-slate-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
      >
        <Pencil className="w-3 h-3" />
      </button>
    </span>
  );
}
