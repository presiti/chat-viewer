import { useMemo } from "react";
import { CheckCircle2, DownloadCloud, Loader2, UploadCloud } from "lucide-react";
import { useUploads, type UploadItem } from "../store/upload";
import { formatBytes } from "../lib/format";
import { Collapsible } from "./Collapsible";

const MAX_ROWS = 3;

/** One progress bar for a file being sent. Used under the channel's input and, for replies, inside the reply list. */
export function UploadRow({ u }: { u: UploadItem }) {
  const pct = u.total ? Math.round((u.sent / u.total) * 100) : 0;
  const processing = u.status === "uploading" && !!u.total && u.sent >= u.total && !u.download;
  const label = u.status === "queued" ? "대기 중" : u.status === "done" ? "완료" : processing ? "서버 처리 중…" : u.total ? `${pct}% · ${formatBytes(u.sent)} / ${formatBytes(u.total)}` : u.download ? `${formatBytes(u.sent)} 받는 중…` : "업로드 중…";
  const icon = u.status === "done" ? <CheckCircle2 className="h-4 w-4 text-emerald-500" />
    : processing ? <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
    : u.download ? <DownloadCloud className="h-4 w-4 text-[var(--accent)]" /> : <UploadCloud className="h-4 w-4 text-[var(--accent)]" />;
  return (
    <div className="flex items-center gap-3 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-3 py-1.5 text-[12px]">
      <span className="shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex justify-between gap-2">
          <span className="truncate">{u.download ? "내려받기 · " : ""}{u.fileName}</span>
          <span className="shrink-0 text-[var(--fg-muted)]">{label}</span>
        </div>
        <div className="h-1 mt-1 rounded bg-[var(--border)] overflow-hidden">
          <div className={u.status === "done" ? "h-full bg-emerald-500" : "h-full bg-[var(--accent)] transition-[width]"} style={{ width: `${u.status === "done" ? 100 : u.total ? pct : 30}%` }} />
        </div>
      </div>
    </div>
  );
}

/** Uploads sent as replies to one message (shown in that message's reply list). */
export function useReplyUploads(channelId: number, threadId: number): UploadItem[] {
  const all = useUploads((s) => s.items);
  return useMemo(() => Object.values(all).filter((i) => i.channelId === channelId && i.threadId === threadId), [all, channelId, threadId]);
}

export function UploadQueue({ channelId }: { channelId: number }) {
  // Select the stable map and derive the filtered list; a selector returning a fresh array re-renders forever.
  const all = useUploads((s) => s.items);
  // Reply uploads show up inside their reply list instead.
  const items = useMemo(() => Object.values(all).filter((i) => i.channelId === channelId && !i.threadId), [all, channelId]);
  if (!items.length) return null;
  const shown = items.slice(0, MAX_ROWS);
  const hidden = items.length - shown.length;
  return (
    <Collapsible open>
      <div className="anim-pop px-5 pb-1 space-y-1">
        {shown.map((u) => <UploadRow key={u.id} u={u} />)}
        {hidden > 0 && <div className="px-1 text-[11px] text-[var(--fg-muted)]">외 {hidden}개 대기·진행 중</div>}
      </div>
    </Collapsible>
  );
}
