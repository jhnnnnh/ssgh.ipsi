/** 연속된 변경 알림은 한 번에 읽고, 계속 바뀌어도 첫 알림부터 한 구간만 기다린다. */
export function batchRefresh(reload: () => void, delay = 150) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  return {
    schedule() {
      if (stopped || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        reload();
      }, delay);
    },
    dispose() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
