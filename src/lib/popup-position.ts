/** 입력칸이 든 팝오버가 모바일 키보드·자동 스크롤에 밀리거나 닫히지 않게 하는 공용 규칙. */

/** 팝오버 안 입력칸에 커서가 있는지. 이때는 위치를 다시 잡거나 스크롤로 닫지 않는다. */
export function popupHasFocus(popup: HTMLElement | null): boolean {
  return !!popup && popup.contains(document.activeElement) && document.activeElement !== popup;
}

/**
 * 버튼 바로 아래(공간이 없으면 위)에 팝오버를 놓는다. 좁은 화면(휴대폰)에서는 키보드에 가려지지 않도록
 * 보이는 화면 맨 위쪽에 고정한다. 입력 중에는 건드리지 않는다.
 */
export function placePopup(popup: HTMLElement | null, trigger: HTMLElement | null) {
  if (!popup || !trigger || !popup.matches(":popover-open") || popupHasFocus(popup)) return;
  const rect = trigger.getBoundingClientRect();
  const vv = window.visualViewport;
  if (window.innerWidth < 640) {
    popup.style.left = `${Math.max(8, (window.innerWidth - popup.offsetWidth) / 2)}px`;
    popup.style.top = `${(vv?.offsetTop ?? 0) + 12}px`;
    return;
  }
  popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8))}px`;
  popup.style.top = `${
    rect.bottom + popup.offsetHeight + 12 <= window.innerHeight
      ? rect.bottom + 6
      : Math.max(8, rect.top - popup.offsetHeight - 6)
  }px`;
}
