import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { BookOpen, Download, Maximize2, Settings2 } from "lucide-react";
import type { Post } from "../api/types";
import { chat, files } from "../api/client";
import { useChat, userBadge, userLabel } from "../store/chat";
import { useSession } from "../store/session";
import { formatBytes, renderMessageHtml } from "../lib/format";
import { highlight, langFromFilename } from "../lib/highlight";
import { emojiFromShortname } from "../lib/emoji";
import { isStickerName, stickerStyle } from "../lib/stickers";
import { EMOTICON_SIZE, isEmoticonFile } from "../store/emoticons";
import { isSettingsPost } from "../lib/settingsFile";
import { IconButton } from "./IconButton";
import { downloadPost } from "./ImageViewer";
import { isMarkdownName, useTextViewer } from "./TextViewer";
import { useImageViewer } from "../store/imageViewer";
import { VoteCard } from "./VoteCard";
import { FileIcon } from "./FileIcon";
import { Popover } from "./Popover";

/** 게시물의 내용 부분(글·스티커·투표·첨부·반응). 채널 메시지와 답글이 같이 쓴다. */

function ImageAttachment({ post }: { post: Post }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    chat.thumbnailUrl(post.post_id).then((u) => alive && setSrc(u)).catch(() => null);
    return () => { alive = false; };
  }, [post.post_id]);
  const fp = post.file_props!;
  const ratio = fp.image ? fp.image.width / fp.image.height : 4 / 3;
  const w = Math.min(360, Math.max(120, Math.round(240 * ratio)));
  return (
    <>
      {src ? (
        <img
          src={src}
          alt={fp.name}
          title={`${fp.name} · ${formatBytes(fp.size)}`}
          onClick={() => useImageViewer.getState().open(post.channel_id, post.post_id)}
          className="rounded-lg border border-[var(--border)] object-contain bg-[var(--bg-muted)] cursor-zoom-in"
          style={{ maxWidth: 360, maxHeight: 320 }}
          loading="lazy"
          draggable={false}
        />
      ) : (
        <div className="rounded-lg bg-[var(--bg-muted)] animate-pulse" style={{ width: w, height: Math.round(w / ratio) }} />
      )}
    </>
  );
}

/** 내 이모티콘으로 보낸 그림: 첨부 테두리 없이 작게. 클릭하면 보통 사진처럼 크게 본다. */
function EmoticonAttachment({ post }: { post: Post }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    chat.thumbnailUrl(post.post_id).then((u) => alive && setSrc(u)).catch(() => null);
    return () => { alive = false; };
  }, [post.post_id]);
  const name = post.file_props!.name.replace(/^emoticon-/, "").replace(/\.[^.]+$/, "");
  return src ? (
    <img
      src={src}
      alt={name}
      title={name}
      onClick={() => useImageViewer.getState().open(post.channel_id, post.post_id)}
      className="object-contain cursor-zoom-in"
      style={{ maxWidth: EMOTICON_SIZE, maxHeight: EMOTICON_SIZE }}
      loading="lazy"
      draggable={false}
    />
  ) : (
    <div className="rounded-md bg-[var(--bg-muted)] animate-pulse" style={{ width: EMOTICON_SIZE, height: EMOTICON_SIZE }} />
  );
}

/** Copies the whole snippet (not just the preview shown in the list). */
function SnippetCopy({ post, whole }: { post: Post; whole: boolean }) {
  const [label, setLabel] = useState("복사");
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setLabel("복사 중…");
    try {
      const text = whole ? post.file_props?.snippet_preview ?? "" : await files.readText(post.post_id);
      await navigator.clipboard.writeText(text);
      setLabel("복사됨");
    } catch { setLabel("복사 실패"); }
    setTimeout(() => setLabel("복사"), 1400);
  };
  return <button className="copy-btn" type="button" onClick={(e) => void copy(e)}>{label}</button>;
}

/** 스니펫은 목록에서 앞부분만 보여 주고, 전체는 큰 창(TextViewer)에서 연다. */
function SnippetAttachment({ post }: { post: Post }) {
  const fp = post.file_props!;
  const lang = langFromFilename(fp.name);
  const preview = fp.snippet_preview ?? "";
  // The list only holds the server's preview; the copy button fetches the whole file when it is bigger.
  const truncated = (fp.size ?? 0) > new TextEncoder().encode(preview).length + 16;
  return (
    <div className="msg-body max-w-[720px]">
      <div className="flex items-center justify-between rounded-t-lg border border-b-0 border-[var(--border)] bg-[var(--bg-muted)] pl-3 pr-1 py-0.5 text-[12px]">
        <span className="font-medium truncate">{fp.name}</span>
        <span className="text-[var(--fg-muted)] flex items-center gap-0.5">
          <span className="mr-1.5">{formatBytes(fp.size)}</span>
          <IconButton size="sm" label="전체 보기" onClick={() => useTextViewer.getState().open(post)}><Maximize2 /></IconButton>
          <IconButton size="sm" label="다운로드" onClick={() => void downloadPost(post)}><Download /></IconButton>
        </span>
      </div>
      <pre className="code-block !mt-0 !rounded-t-none" data-lang={lang ?? ""}>
        <SnippetCopy post={post} whole={!truncated} />
        <code dangerouslySetInnerHTML={{ __html: highlight(preview, lang) }} />
      </pre>
    </div>
  );
}

function FileAttachment({ post }: { post: Post }) {
  const fp = post.file_props!;
  return (
    <div className="inline-flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)] pl-3 pr-1.5 py-1.5 max-w-[420px]">
      <FileIcon name={fp.name} size={36} />
      <div className="min-w-0">
        <div className="truncate font-medium text-[13px]">{fp.name}</div>
        <div className="text-[12px] text-[var(--fg-muted)]">{fp.type?.toUpperCase()} · {formatBytes(fp.size)}</div>
      </div>
      {isMarkdownName(fp.name) && <IconButton size="sm" label="문서로 보기" onClick={() => useTextViewer.getState().open(post)}><BookOpen /></IconButton>}
      <IconButton size="sm" label="다운로드" onClick={() => void downloadPost(post)}><Download /></IconButton>
    </div>
  );
}

/** One reaction chip; hovering shows who reacted (above the chip, never under the composer). */
function ReactionChip({ post, name, ids, count }: { post: Post; name: string; ids: number[]; count: number }) {
  const me = useSession((s) => s.info?.user_id);
  const users = useChat((s) => s.users);
  const toggle = useChat((s) => s.toggleReaction);
  const [hover, setHover] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const mine = !!me && ids.includes(me);
  const names = ids.map((id) => (id === me ? "나" : userLabel(users[id]) + (userBadge(users[id]) ? ` (${userBadge(users[id])})` : "")));
  const emoji = emojiFromShortname(name) ?? `:${name}:`;
  const shown = names.slice(0, 12);
  const rest = names.length - shown.length;
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={`${emoji} ${names.join(", ")}`}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={() => void toggle(post, name)}
        className={clsx(
          "inline-flex items-center gap-1 rounded-full border px-2 py-[1px] text-[12px] leading-[18px]",
          mine ? "border-[var(--accent)] bg-[var(--accent)]/12" : "border-[var(--border)] bg-[var(--bg-muted)] hover:border-[var(--fg-muted)]",
        )}
      >
        <span className="text-[14px]">{emoji}</span>
        <span>{count}</span>
      </button>
      {/* Always below the chip, over the composer if needed: covering the input beats covering the message. */}
      {hover && ids.length > 0 && (
        <Popover anchor={btn.current} align="left" side="bottom" gap={6} flip={false}>
          {/* Names wrap between people, never inside a name. */}
          <div className="popover !shadow-[0_2px_8px_rgba(0,0,0,.12)] !rounded-md max-w-[320px] px-2.5 py-1.5 text-[12px] leading-[1.6] pointer-events-none flex flex-wrap gap-x-1 gap-y-0.5">
            {shown.map((n, i) => <span key={i} className="whitespace-nowrap">{n}{i < shown.length - 1 || rest > 0 ? "," : ""}</span>)}
            {rest > 0 && <span className="whitespace-nowrap text-[var(--fg-muted)]">외 {rest}명</span>}
          </div>
        </Popover>
      )}
    </>
  );
}

/** A post that arrived without text or attachments (a half-filled socket event). Re-fetches it once, then offers a manual retry. */
function MissingBody({ post }: { post: Post }) {
  const refresh = useChat((s) => s.refreshPost);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { await refresh(post.channel_id, post.post_id); } finally { setBusy(false); setTried(true); } };
  useEffect(() => { if (post.channel_id) void run(); /* once per mount */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.post_id]);
  return (
    <div className="text-[12.5px] text-[var(--fg-muted)] italic">
      {busy || !tried ? "내용을 불러오는 중…" : "내용을 불러오지 못했습니다."}
      {tried && !busy && <button type="button" className="ml-2 not-italic underline hover:text-[var(--fg)]" onClick={() => void run()}>다시 시도</button>}
    </div>
  );
}

export function Reactions({ post, className }: { post: Post; className?: string }) {
  if (!post.reactions?.length) return null;
  return (
    <div className={className ?? "flex flex-wrap gap-1 mt-1"}>
      {post.reactions.map((r, i) => {
        const name = r.sticker_name ?? r.name ?? "";
        const ids = r.user_ids ?? [];
        return <ReactionChip key={`${name}-${i}`} post={post} name={name} ids={ids} count={ids.length || r.count || 0} />;
      })}
    </div>
  );
}

export function PostContent({ post }: { post: Post }) {
  const users = useChat((s) => s.users);
  const host = useSession((s) => s.info?.host ?? "");
  const fp = post.file_props;
  const isFile = post.type === "file" && !!fp;
  const isReply = !!post.thread_id && post.thread_id !== post.post_id;
  const stickerName = post.type === "sticker" ? post.message.replace(/^:|:$/g, "") : null;
  const sticker = stickerName && isStickerName(stickerName) ? stickerStyle(host, stickerName, 160) : null;
  return (
    <>
      {post.type === "vote" ? (
        <VoteCard post={post} />
      ) : sticker ? (
        <div style={sticker} title={`:${stickerName}:`} />
      ) : post.message && !(isFile && fp.is_snippet) ? (
        <div className={clsx("msg-body whitespace-pre-wrap break-words", isReply ? "leading-[1.5] text-[13.5px]" : "leading-[1.55] text-[14px]")} dangerouslySetInnerHTML={{ __html: renderMessageHtml(post.message, users) }} />
      ) : stickerName ? (
        <div className="text-[13px] text-[var(--fg-muted)]">스티커 :{stickerName}:</div>
      ) : post.type === undefined ? (
        <div className="space-y-1.5 py-1" role="status" aria-label="메시지를 불러오는 중"><div className="skeleton h-3 w-48 max-w-full rounded" /><div className="skeleton h-3 w-32 max-w-full rounded" /></div>
      ) : !isFile && !post.url_props?.length && post.type !== "system" && !post._pending ? (
        <MissingBody post={post} />
      ) : null}
      {isFile && isSettingsPost(post) && (
        <div className="mt-1 inline-flex items-center gap-2 rounded-md border border-dashed border-[var(--border)] px-3 py-1.5 text-[12px] text-[var(--fg-muted)]">
          <Settings2 className="w-3.5 h-3.5" /> Chat Viewer 설정 파일 (자동 관리) — 삭제하지 마세요
        </div>
      )}
      {isFile && !isSettingsPost(post) && (
        <div className="mt-1">
          {fp.is_snippet ? <SnippetAttachment post={post} /> : fp.is_image && isEmoticonFile(fp.name) ? <EmoticonAttachment post={post} /> : fp.is_image ? <ImageAttachment post={post} /> : <FileAttachment post={post} />}
          {fp.is_snippet && post.message && <div className={clsx("msg-body whitespace-pre-wrap break-words mt-1", isReply ? "leading-[1.5] text-[13.5px]" : "leading-[1.55] text-[14px]")} dangerouslySetInnerHTML={{ __html: renderMessageHtml(post.message, users) }} />}
        </div>
      )}
      {post.props?.encrypted && <div className="text-[12px] text-[var(--fg-muted)] italic">암호화된 메시지 (미지원)</div>}
    </>
  );
}
