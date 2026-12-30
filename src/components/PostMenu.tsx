import { useEffect } from "react";
import clsx from "clsx";
import { Bookmark, Copy, Forward, Pencil, Trash2 } from "lucide-react";
import type { Post } from "../api/types";
import { chat } from "../api/client";
import { useChat } from "../store/chat";
import { useSession } from "../store/session";
import { confirmAsk } from "../lib/confirm";
import { Popover } from "./Popover";

/** Bookmark on/off for a post (a channel message or a reply), shown at once and rolled back if the server refuses. */
export function useToggleStar(post: Post) {
  const onPostUpdate = useChat((s) => s.onPostUpdate);
  return async () => {
    const next = !post.is_star;
    onPostUpdate({ ...post, is_star: next });
    try { await chat.starPost(post.post_id, next); } catch (e) { onPostUpdate(post); alert(`북마크 실패: ${(e as { message?: string })?.message ?? e}`); }
  };
}

/**
 * The "더보기" menu of a message or a reply: copy, forward, (bookmark), edit, delete. Channel messages keep their
 * bookmark button in the hover toolbar, so only replies list it here (`withStar`).
 */
export function PostMoreMenu({ post, anchor, onClose, onEdit, onForward, withStar }: {
  post: Post;
  anchor: HTMLElement | null;
  onClose: () => void;
  onEdit: () => void;
  onForward: () => void;
  withStar?: boolean;
}) {
  const me = useSession((s) => s.info?.user_id);
  const onPostDelete = useChat((s) => s.onPostDelete);
  const toggleStar = useToggleStar(post);
  const isReply = !!post.thread_id && post.thread_id !== post.post_id;

  useEffect(() => {
    document.addEventListener("mousedown", onClose);
    return () => document.removeEventListener("mousedown", onClose);
  }, [onClose]);

  const remove = async () => {
    if (!await confirmAsk(isReply ? "이 댓글을 삭제할까요?" : "이 메시지를 삭제할까요?")) return;
    try { await chat.deletePost(post.post_id); onPostDelete(post.channel_id, post.post_id, isReply ? post.thread_id : undefined); } catch (e) { alert(`삭제 실패: ${(e as { message?: string })?.message ?? e}`); }
  };
  const item = "w-full flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--hover)]";
  return (
    <Popover anchor={anchor} align="right">
      <div className="popover w-[170px] py-1 text-[13px]" onMouseDown={(e) => e.stopPropagation()}>
        <button className={item} onClick={() => { void navigator.clipboard.writeText(post.message); onClose(); }}><Copy className="w-4 h-4" /> 텍스트 복사</button>
        {(post.type === "normal" || post.type === "file") && (
          <button className={item} onClick={() => { onClose(); onForward(); }}><Forward className="w-4 h-4" /> 전달…</button>
        )}
        {withStar && (
          <button className={item} onClick={() => { onClose(); void toggleStar(); }}><Bookmark className={clsx("w-4 h-4", post.is_star && "fill-current text-yellow-500")} /> {post.is_star ? "북마크 해제" : "북마크"}</button>
        )}
        {post.creator_id === me && (post.type === "normal" || (post.type === "file" && !post.file_props?.is_snippet)) && (
          <button className={item} onClick={() => { onClose(); onEdit(); }}><Pencil className="w-4 h-4" /> 편집</button>
        )}
        {post.creator_id === me && (
          <button className={clsx(item, "text-red-500")} onClick={() => { onClose(); void remove(); }}><Trash2 className="w-4 h-4" /> 삭제</button>
        )}
      </div>
    </Popover>
  );
}
