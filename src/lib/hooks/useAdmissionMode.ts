"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { AdmissionMode } from "@/lib/database.types";

const STORAGE_KEY = "admission-mode";
const CHANGE_EVENT = "admission-mode-change";
/** 브라우저 저장소를 못 쓰는 환경에서도 이번 화면에서는 전환되게 한다. */
let fallback: AdmissionMode | null = null;

function read(): AdmissionMode {
  if (fallback) return fallback;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "정시" ? "정시" : "수시";
  } catch {
    return "수시";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** 머리글의 수시·정시 선택. 마지막 선택을 이 브라우저에 기억한다(처음에는 수시). */
export function useAdmissionMode(): [AdmissionMode, (mode: AdmissionMode) => void] {
  const mode = useSyncExternalStore(subscribe, read, () => "수시" as const);
  const setMode = useCallback((next: AdmissionMode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      fallback = null;
    } catch {
      fallback = next;
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [mode, setMode];
}
