export function WonseoLoadState({ status, retry }: { status: "loading" | "error"; retry: () => void }) {
  return (
    <div className="py-10 text-center text-sm text-slate-600" role="status">
      {status === "loading" ? "원서 목록을 불러오는 중입니다." : (
        <>
          <p>원서 목록을 불러오지 못했습니다.</p>
          <button type="button" className="mt-3 rounded-xl border border-slate-200 px-4 py-2 font-bold hover:bg-slate-50" onClick={retry}>
            다시 불러오기
          </button>
        </>
      )}
    </div>
  );
}
