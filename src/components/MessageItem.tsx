import { memo, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { createPortal } from "react-dom";
import { Bookmark, Copy, Forward, MessageSquare, MoreHorizontal, Pencil, Pin, Smile, Trash2, Loader2 } from "lucide-react";
import { openExternal } from "../lib/external";
import type { Post } from "../api/types";
import { chat } from "../api/client";
import { useChat, userBadge, userLabel } from "../store/chat";
import { useSession } from "../store/session";
import { formatTime } from "../lib/format";
import { emojiFromShortname } from "../lib/emoji";
import { Avatar } from "./Avatar";
import { IconButton } from "./IconButton";
import { EmojiPicker } from "./EmojiPicker";
import { PostContent, Reactions } from "./PostContent";
import { ThreadReplies } from "./ThreadReplies";
import { SystemMessage } from "./SystemMessage";
import { openUserCard } from "./UserCard";
import { Popover } from "./Popover";
import { ForwardDialog } from "./dialogs/ForwardDialog";
import { useUi } from "../store/ui";
import { ReadBadge } from "./ReadBadge";
import { confirmAsk } from "../lib/confirm";

interface Props {
  post: Post;
  /** True when the previous message is from the same author within a short window. */
  continued: boolean;
  isMine: boolean;
  flash?: boolean;
  /** First message after a day/time separator: no extra top gap (the rule already separates it). */
  afterBreak?: boolean;
}

export const MessageItem = memo(function MessageItem({ post, continued, isMine, flash, afterBreak }: Props) {
  const user = useChat((s) => s.users[post.creator_id]);
  const toggleReaction = useChat((s) => s.toggleReaction);
  const me = useSession((s) => s.info?.user_id);
  const onPostUpdate = useChat((s) => s.onPostUpdate);
  const onPostDelete = useChat((s) => s.onPostDelete);
  const setEditingPost = useUi((s) => s.setEditingPost);
  const [picker, setPicker] = useState(false);
  const [more, setMore] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [replying, setReplying] = useState(false);
  const pickerBtn = useRef<HTMLButtonElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!more) return;
    const close = () => setMore(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [more]);

  const retrySend = useChat((s) => s.retrySend);
  const discardSend = useChat((s) => s.discardSend);
  const togglePin = async () => {
    const next = !post.is_sticky;
    onPostUpdate({ ...post, is_sticky: next, last_pin_at: next ? Date.now() : 0 });
    try { await chat.pinPost(post.post_id, next); } catch (e) { onPostUpdate(post); alert(`고정 실패: ${(e as { message?: string })?.message ?? e}`); }
  };
  const toggleStar = async () => {
    const next = !post.is_star;
    onPostUpdate({ ...post, is_star: next });
    try { await chat.starPost(post.post_id, next); } catch (e) { onPostUpdate(post); alert(`북마크 실패: ${(e as { message?: string })?.message ?? e}`); }
  };
  const remove = async () => {
    if (!await confirmAsk("이 메시지를 삭제할까요?")) return;
    try { await chat.deletePost(post.post_id); onPostDelete(post.channel_id, post.post_id); } catch (e) { alert(`삭제 실패: ${(e as { message?: string })?.message ?? e}`); }
  };

  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    const a = t.closest("a");
    if (a?.href) { e.preventDefault(); openExternal(a.href); return; }
    const copy = t.closest("[data-copy]");
    if (copy) {
      const code = copy.parentElement?.querySelector("code")?.textContent ?? "";
      void navigator.clipboard.writeText(code);
      copy.textContent = "복사됨";
      setTimeout(() => (copy.textContent = "복사"), 1200);
    }
  };

  if (post.type === "system") return <SystemMessage post={post} flash={flash} />;

  const fp = post.file_props;
  const isFile = post.type === "file" && !!fp;

  return (
    <div
      data-msg
      data-sender={userLabel(user)}
      data-at={post.create_at}
      data-file={isFile ? fp.name : undefined}
      className={clsx(
        "group relative flex gap-4 px-5 hover:bg-[var(--hover)]",
        // A new sender gets breathing room above; continued lines stay tight.
        continued ? "py-[2px]" : afterBreak ? "pt-2 pb-[2px]" : "pt-4 pb-[2px]",
        post._pending && "opacity-60",
        post._failed && "bg-red-500/10",
        flash && "msg-flash",
      )}
      onClick={onClick}
    >
      {/* Fixed 36px column in both states so the text edge lines up exactly. */}
      <div className="w-9 shrink-0">
        {continued ? (
          <div className="relative w-9 pt-[2px]">
            <div className="text-right text-[10.5px] leading-[18px] text-[var(--fg-muted)] opacity-0 group-hover:opacity-100 select-none tabular-nums whitespace-nowrap">{formatTime(post.create_at)}</div>
            {/* Unread count sits where the time appears on hover, so a continued line costs no extra height. */}
            {isMine && <div className="absolute inset-x-0 top-[2px] flex justify-end group-hover:hidden"><ReadBadge post={post} /></div>}
          </div>
        ) : (
          <button type="button" title="프로필 보기" className="block rounded-lg hover:ring-2 hover:ring-[var(--accent)]/50" onClick={openUserCard(post.creator_id)}>
            <Avatar userId={post.creator_id} size={36} />
          </button>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!continued && (
          <div className="flex items-baseline gap-2 leading-tight">
            <button type="button" title="프로필 보기" className={clsx("font-semibold text-[14px] hover:underline", isMine && "text-[var(--accent)]", userBadge(user) && "text-[var(--fg-muted)]")} onClick={openUserCard(post.creator_id)}>{userLabel(user)}</button>
            {userBadge(user) && <span className="rounded px-1 text-[10px] leading-[16px] bg-[var(--bg-muted)] text-[var(--fg-muted)] border border-[var(--border)]">{userBadge(user)}</span>}
            <span className="text-[11px] text-[var(--fg-muted)]">{formatTime(post.create_at)}</span>
            {isMine && <ReadBadge post={post} />}
            {post.update_at > 0 && <span className="text-[11px] text-[var(--fg-muted)]">(편집됨)</span>}
            {post.is_sticky && <span className="inline-flex items-center gap-[2px] text-[11px] text-[var(--accent)]"><Pin className="w-3 h-3" />고정</span>}
            {post.is_star && <Bookmark className="w-3 h-3 text-yellow-500 fill-current" />}
          </div>
        )}
        {continued && (post.is_sticky || post.is_star) && (
          <div className="flex items-center gap-2 text-[11px] leading-tight">
            {post.is_sticky && <span className="inline-flex items-center gap-[2px] text-[var(--accent)]"><Pin className="w-3 h-3" />고정</span>}
            {post.is_star && <Bookmark className="w-3 h-3 text-yellow-500 fill-current" />}
          </div>
        )}
        <PostContent post={post} />
        <Reactions post={post} />
        {!post._pending && (post.comment_count > 0 || replying) && (
          <ThreadReplies post={post} forceOpen={replying} onCloseReply={() => setReplying(false)} />
        )}
        {post._pending && <div className="anim-fade mt-0.5 flex items-center gap-1 text-[11px] text-[var(--fg-muted)]"><Loader2 className="h-3 w-3 animate-spin" />전송 중…</div>}
        {post._failed && (
          <div className="mt-1 flex items-center gap-2 text-[12px] text-red-500">
            <span>전송 실패{post._error ? `: ${post._error}` : ""}</span>
            <button type="button" className="rounded px-2 py-[2px] bg-red-500 text-white hover:bg-red-600" onClick={() => void retrySend(post.channel_id, post.post_id).catch(() => undefined)}>재전송</button>
            <button type="button" className="rounded px-2 py-[2px] border border-[var(--border)] text-[var(--fg)] hover:bg-[var(--hover)]" onClick={() => discardSend(post.channel_id, post.post_id)}>취소</button>
          </div>
        )}
      </div>

      {!post._pending && (
        <div className={clsx("absolute right-4 -top-3 items-center gap-[2px] rounded-md border border-[var(--border)] bg-[var(--bg)] shadow-sm p-[2px]", picker || more ? "flex" : "hidden group-hover:flex")}>
          {["thumbsup", "white_check_mark", "eyes"].map((n) => (
            <button key={n} type="button" title={`:${n}:`} onClick={() => void toggleReaction(post, n)} className="w-7 h-7 rounded text-[16px] hover:bg-[var(--hover)]">
              {emojiFromShortname(n)}
            </button>
          ))}
          <IconButton ref={pickerBtn} size="sm" label="반응 추가" active={picker} onMouseDown={(e) => e.stopPropagation()} onClick={() => setPicker((v) => !v)}><Smile /></IconButton>
          <span className="w-px h-4 bg-[var(--border)] mx-[2px]" />
          <IconButton size="sm" label="댓글 달기" active={replying} onClick={() => setReplying(true)}><MessageSquare /></IconButton>
          <IconButton size="sm" label={post.is_star ? "북마크 해제" : "북마크"} active={post.is_star} onClick={() => void toggleStar()}><Bookmark className={clsx(post.is_star && "fill-current")} /></IconButton>
          <IconButton size="sm" label={post.is_sticky ? "고정 해제" : "채널에 고정"} active={post.is_sticky} onClick={() => void togglePin()}><Pin className={clsx(post.is_sticky && "fill-current")} /></IconButton>
          <IconButton ref={moreBtn} size="sm" label="더보기" active={more} onMouseDown={(e) => e.stopPropagation()} onClick={() => setMore((v) => !v)}><MoreHorizontal /></IconButton>
        </div>
      )}
      {more && (
        <Popover anchor={moreBtn.current} align="right">
        <div className="popover w-[170px] py-1 text-[13px]" onMouseDown={(e) => e.stopPropagation()}>
          <button className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--hover)]" onClick={() => { void navigator.clipboard.writeText(post.message); setMore(false); }}><Copy className="w-4 h-4" /> 텍스트 복사</button>
          {(post.type === "normal" || post.type === "file") && (
            <button className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--hover)]" onClick={() => { setMore(false); setForwarding(true); }}><Forward className="w-4 h-4" /> 전달…</button>
          )}
          {post.creator_id === me && post.type === "normal" && (
            <button className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--hover)]" onClick={() => { setEditingPost(post); setMore(false); }}><Pencil className="w-4 h-4" /> 편집</button>
          )}
          {post.creator_id === me && (
            <button className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--hover)] text-red-500" onClick={() => { setMore(false); void remove(); }}><Trash2 className="w-4 h-4" /> 삭제</button>
          )}
        </div>
        </Popover>
      )}
      {forwarding && createPortal(<ForwardDialog post={post} onClose={() => setForwarding(false)} />, document.body)}
      {picker && (
        <Popover anchor={pickerBtn.current} align="right">
          <EmojiPicker onClose={() => setPicker(false)} onPick={(name) => { setPicker(false); void toggleReaction(post, name); }} />
        </Popover>
      )}
    </div>
  );
});
