import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { AlertCircle, ArrowDownUp, CheckCircle2, DownloadCloud, UploadCloud, X } from "lucide-react";
import { getCurrentWindow, ProgressBarStatus } from "@tauri-apps/api/window";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useUploads, type TransferRecord, type UploadItem } from "../store/upload";
import { channelLabel, useChat } from "../store/chat";
import { useSession } from "../store/session";
import { useUi } from "../store/ui";
import { formatBytes } from "../lib/format";
import { isMobileOS, isPopout } from "../lib/platform";
import { Popover } from "./Popover";

function eta(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return "";
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}초`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}분 ${Math.round(seconds % 60)}초`;
  return `${Math.floor(seconds / 3600)}시간 ${Math.round((seconds % 3600) / 60)}분`;
}

function useChannelName() {
  const channels = useChat((s) => s.channels);
  const users = useChat((s) => s.users);
  const me = useSession((s) => s.info?.user_id);
  return (id: number) => (channels[id] ? channelLabel(channels[id], users, me) : "");
}

async function goToChannel(channelId: number) {
  const ui = useUi.getState();
  ui.setView("channel");
  ui.openTab(channelId);
  await useChat.getState().selectChannel(channelId);
}

function ActiveRow({ u, where }: { u: UploadItem; where: string }) {
  const pct = u.total ? Math.min(100, Math.round((u.sent / u.total) * 100)) : 0;
  const left = u.speed && u.total ? (u.total - u.sent) / u.speed : NaN;
  const detail = u.status === "queued" ? "대기 중"
    : [u.speed ? `${formatBytes(u.speed)}/s` : "", isFinite(left) ? `약 ${eta(left)} 남음` : ""].filter(Boolean).join(" · ") || "시작하는 중…";
  return (
    <div className="px-3 py-2">
      <div className="flex items-center gap-2">
        {u.download ? <DownloadCloud className="h-4 w-4 shrink-0 text-[var(--accent)]" /> : <UploadCloud className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
        <span className="min-w-0 flex-1 truncate text-[13px]">{u.fileName}</span>
        {where && <span className="max-w-[90px] shrink-0 truncate text-[11px] text-[var(--fg-muted)]">{where}</span>}
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-[var(--border)]">
        <div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${u.status === "queued" ? 0 : u.total ? pct : 30}%` }} />
      </div>
      <div className="mt-1 flex justify-between gap-2 text-[11.5px] text-[var(--fg-muted)]">
        <span className="truncate">{detail}</span>
        <span className="shrink-0 tabular-nums">{u.total ? `${formatBytes(u.sent)} / ${formatBytes(u.total)} · ${pct}%` : formatBytes(u.sent)}</span>
      </div>
    </div>
  );
}

function RecordRow({ r, where, onClose }: { r: TransferRecord; where: string; onClose: () => void }) {
  const clear = useUploads((s) => s.clearHistory);
  const download = useUploads((s) => s.download);
  const btn = "rounded border border-[var(--border)] px-2 py-0.5 text-[11.5px] hover:bg-[var(--hover)]";
  return (
    <div className="px-3 py-2">
      <div className="flex items-center gap-2">
        {r.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />}
        <span className="min-w-0 flex-1 truncate text-[13px]">{r.fileName}</span>
        <span className="shrink-0 text-[11px] text-[var(--fg-muted)]">{r.download ? "내려받기" : "올리기"}{r.size ? ` · ${formatBytes(r.size)}` : ""}</span>
        <button aria-label="목록에서 지우기" className="shrink-0 text-[var(--fg-muted)] hover:text-[var(--fg)]" onClick={() => clear(r.id)}><X className="h-3.5 w-3.5" /></button>
      </div>
      {!r.ok && r.error && <div className="mt-0.5 text-[11.5px] text-red-500">{r.error}</div>}
      <div className="mt-1 flex flex-wrap gap-1.5">
        {r.ok && r.download && r.path && <button className={btn} onClick={() => void revealItemInDir(r.path!).catch(() => undefined)}>폴더 열기</button>}
        {!r.ok && r.download && r.post && r.path && <button className={btn} onClick={() => void download(r.post!, r.path!)}>다시 받기</button>}
        {where && <button className={btn} onClick={() => { void goToChannel(r.channelId); onClose(); }}>대화방으로 · {where}</button>}
        {!r.ok && !r.download && <span className="text-[11.5px] text-[var(--fg-muted)]">보내던 글과 첨부는 입력창에 돌아와 있어요</span>}
      </div>
    </div>
  );
}

/**
 * Sidebar footer for file transfers: one line with the combined progress, and a list (speed, time left, finished and
 * failed transfers) that opens from it. Also mirrors the progress on the Dock / taskbar icon.
 */
export function TransferIndicator({ collapsed }: { collapsed: boolean }) {
  const items = useUploads((s) => s.items);
  const history = useUploads((s) => s.history);
  const clearHistory = useUploads((s) => s.clearHistory);
  const nameOf = useChannelName();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const active = useMemo(() => Object.values(items).filter((i) => i.status !== "done"), [items]);
  const sum = useMemo(() => {
    const total = active.reduce((a, i) => a + i.total, 0);
    const sent = active.reduce((a, i) => a + Math.min(i.sent, i.total || i.sent), 0);
    return { total, pct: total ? Math.min(100, Math.round((sent / total) * 100)) : 0 };
  }, [active]);
  const failed = history.filter((h) => !h.ok).length;
  const visible = active.length > 0 || history.length > 0;

  // Dock / taskbar progress bar (desktop main window only).
  useEffect(() => {
    if (isMobileOS || isPopout) return;
    const w = getCurrentWindow();
    void (active.length
      ? w.setProgressBar({ status: ProgressBarStatus.Normal, progress: sum.pct })
      : w.setProgressBar({ status: ProgressBarStatus.None })).catch(() => undefined);
  }, [active.length, sum.pct]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  useEffect(() => { if (!visible) setOpen(false); }, [visible]);

  if (!visible) return null;
  const label = active.length ? `전송 ${active.length}건${sum.total ? ` · ${sum.pct}%` : ""}` : failed ? `전송 실패 ${failed}건` : "전송 기록";
  return (
    <div className="titlebar-nodrag shrink-0 border-t border-[var(--border)] px-3 py-2">
      <button
        ref={btn}
        type="button"
        title="전송 목록 열기"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
        className="relative flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[12px] hover:bg-[var(--side-hover)]"
      >
        <ArrowDownUp className={clsx("h-4 w-4 shrink-0", active.length ? "text-[var(--accent)]" : "text-[var(--fg-muted)]")} />
        {!collapsed && <span className="min-w-0 flex-1 truncate text-left">{label}</span>}
        {failed > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-label="실패한 전송 있음" />}
      </button>
      {active.length > 0 && !collapsed && (
        <div className="mx-2 mt-1 h-1 overflow-hidden rounded bg-[var(--border)]">
          <div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${sum.total ? sum.pct : 30}%` }} />
        </div>
      )}
      {open && (
        <Popover anchor={btn.current} align="left" side="top">
          <div className="popover w-[340px] max-h-[70vh] overflow-y-auto py-1" onMouseDown={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-3 py-1.5 text-[12px] font-medium">
              <span>전송</span>
              {history.length > 0 && <button className="text-[11.5px] font-normal text-[var(--fg-muted)] hover:text-[var(--fg)]" onClick={() => clearHistory()}>끝난 기록 지우기</button>}
            </div>
            {active.length === 0 && <div className="px-3 py-2 text-[12px] text-[var(--fg-muted)]">진행 중인 전송이 없어요</div>}
            {active.map((u) => <ActiveRow key={u.id} u={u} where={nameOf(u.channelId)} />)}
            {history.length > 0 && <div className="mt-1 border-t border-[var(--border)] px-3 pb-0.5 pt-2 text-[11px] text-[var(--fg-muted)]">끝난 전송 (10분 동안 보관)</div>}
            {history.map((r) => <RecordRow key={r.id} r={r} where={nameOf(r.channelId)} onClose={() => setOpen(false)} />)}
          </div>
        </Popover>
      )}
    </div>
  );
}
