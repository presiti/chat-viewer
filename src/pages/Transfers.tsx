import { useMemo, useState } from "react";
import clsx from "clsx";
import { useUploads } from "../store/upload";
import { ActiveRow, RecordRow, useChannelName } from "../components/TransferPanel";

type Filter = "all" | "upload" | "download" | "failed";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "upload", label: "올리기" },
  { key: "download", label: "내려받기" },
  { key: "failed", label: "실패" },
];

/** Full-page transfer view (opened from the sidebar's 전송 button): running transfers on top, then the history. */
export function Transfers() {
  const items = useUploads((s) => s.items);
  const history = useUploads((s) => s.history);
  const clearHistory = useUploads((s) => s.clearHistory);
  const nameOf = useChannelName();
  const [filter, setFilter] = useState<Filter>("all");
  const active = useMemo(() => Object.values(items).filter((i) => i.status !== "done"), [items]);
  const rows = useMemo(() => history.filter((r) => filter === "all" || (filter === "failed" ? !r.ok : filter === "download" ? r.download : !r.download)), [history, filter]);
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <header className="titlebar-drag h-[52px] shrink-0 flex items-center justify-between px-5 border-b border-[var(--border)]">
        <div className="font-semibold text-[15px]">전송</div>
        {history.length > 0 && <button className="titlebar-nodrag text-[12.5px] text-[var(--fg-muted)] hover:text-[var(--fg)]" onClick={() => clearHistory()}>기록 모두 지우기</button>}
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full max-w-[760px] px-5 py-4">
          <h2 className="mb-1 text-[12px] font-semibold text-[var(--fg-muted)]">진행 중 {active.length > 0 && `· ${active.length}건`}</h2>
          <div className="rounded-lg border border-[var(--border)]">
            {active.length === 0 ? <div className="px-3 py-4 text-[13px] text-[var(--fg-muted)]">진행 중인 전송이 없어요</div> : active.map((u) => <ActiveRow key={u.id} u={u} where={nameOf(u.channelId)} />)}
          </div>
          <div className="mb-1 mt-6 flex items-center justify-between">
            <h2 className="text-[12px] font-semibold text-[var(--fg-muted)]">기록 <span className="font-normal">(30일 동안 보관)</span></h2>
            <div className="flex gap-1">
              {FILTERS.map((f) => (
                <button key={f.key} onClick={() => setFilter(f.key)} className={clsx("rounded-md px-2 py-0.5 text-[12px]", filter === f.key ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "text-[var(--fg-muted)] hover:bg-[var(--hover)]")}>{f.label}</button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
            {rows.length === 0 ? <div className="px-3 py-4 text-[13px] text-[var(--fg-muted)]">{history.length === 0 ? "아직 전송한 파일이 없어요" : "조건에 맞는 기록이 없어요"}</div> : rows.map((r) => <RecordRow key={r.id} r={r} where={nameOf(r.channelId)} onClose={() => undefined} showTime />)}
          </div>
        </div>
      </div>
    </div>
  );
}
