import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Bell, BellOff, Bold, Bookmark, Code, Italic, List, Strikethrough, ChevronDown, ChevronRight, CodeSquare, MessageSquare, MoreHorizontal, Paperclip, Reply as ReplyIcon, SendHorizontal, Smile, Sticker, X } from "lucide-react";
import { createPortal } from "react-dom";
import { EditorContent } from "@tiptap/react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { useUploads } from "../store/upload";
import { usePendingFiles, queueBrowserFile, queuePath } from "../store/pending";
import { PostContent, Reactions } from "./PostContent";
import { PendingChips } from "./PendingChips";
import { SnippetDialog } from "./SnippetDialog";
import type { Post } from "../api/types";
import { chat, describeSendError } from "../api/client";
import { useChat, userLabel } from "../store/chat";
import { useSession } from "../store/session";
import { useUi } from "../store/ui";
import { formatTime } from "../lib/format";
import { docToMarkup, markupToEditorHtml } from "../lib/markup";
import { useSynoEditor } from "./editor/useSynoEditor";
import { SuggestPopup } from "./editor/SuggestPopup";
import { Avatar } from "./Avatar";
import { IconButton } from "./IconButton";
import { EmojiPicker } from "./EmojiPicker";
import { EmoticonPicker } from "./EmoticonPicker";
import { Popover } from "./Popover";
import { MessageSkeleton } from "./MessageSkeleton";
import { PostMoreMenu } from "./PostMenu";
import { ForwardDialog } from "./dialogs/ForwardDialog";
import { UploadRow, useReplyUploads } from "./UploadQueue";

function Reply({ post, isMine }: { post: Post; isMine: boolean }) {
  const user = useChat((s) => s.users[post.creator_id]);
  const retryReply = useChat((s) => s.retryReply);
  const discardReply = useChat((s) => s.discardReply);
  const toggleReaction = useChat((s) => s.toggleReaction);
  const [picker, setPicker] = useState(false);
  const [more, setMore] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [editing, setEditing] = useState(false);
  const pickerBtn = useRef<HTMLButtonElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  // Links and copy buttons are handled by the parent message row (the click bubbles up to it).
  const settled = !post._pending && !post._failed;
  return (
    <div className={clsx("group/reply relative flex gap-3 py-1", post._pending && "opacity-60", post._failed && "bg-red-500/10")}>
      <Avatar userId={post.creator_id} size={24} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 leading-tight">
          <span className={clsx("font-semibold text-[13px]", isMine && "text-[var(--accent)]")}>{userLabel(user)}</span>
          <span className="text-[11px] text-[var(--fg-muted)]">{formatTime(post.create_at)}</span>
          {post.update_at > 0 && <span className="text-[11px] text-[var(--fg-muted)]">(편집됨)</span>}
          {post.is_star && <Bookmark className="w-3 h-3 text-yellow-500 fill-current" />}
        </div>
        {editing ? (
          <ReplyBox channelId={post.channel_id} threadId={post.thread_id} edit={post} autoFocus onCancel={() => setEditing(false)} />
        ) : (
          <>
            <PostContent post={post} />
            <Reactions post={post} />
          </>
        )}
        {post._failed && (
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-red-500">
            <span>전송 실패{post._error ? `: ${post._error}` : ""}</span>
            <button type="button" className="rounded px-1.5 py-[1px] bg-red-500 text-white hover:bg-red-600" onClick={() => void retryReply(post.channel_id, post.thread_id, post.post_id).catch(() => undefined)}>재전송</button>
            <button type="button" className="rounded px-1.5 py-[1px] border border-[var(--border)] text-[var(--fg)] hover:bg-[var(--hover)]" onClick={() => discardReply(post.thread_id, post.post_id)}>취소</button>
          </div>
        )}
      </div>
      {/* Smaller than a channel message's toolbar (a reply is a small row), but with the same two entries: react, more. */}
      {settled && !editing && (
        <div className={clsx("absolute right-0 -top-2.5 z-[1] items-center rounded-md border border-[var(--border)] bg-[var(--bg)] shadow-sm p-[1px]", picker || more ? "flex" : "hidden group-hover/reply:flex")}>
          <IconButton ref={pickerBtn} size="sm" label="반응 추가" active={picker} onMouseDown={(e) => e.stopPropagation()} onClick={() => setPicker((v) => !v)}><Smile /></IconButton>
          <IconButton ref={moreBtn} size="sm" label="더보기" active={more} onMouseDown={(e) => e.stopPropagation()} onClick={() => setMore((v) => !v)}><MoreHorizontal /></IconButton>
        </div>
      )}
      {more && <PostMoreMenu post={post} anchor={moreBtn.current} withStar onClose={() => setMore(false)} onEdit={() => setEditing(true)} onForward={() => setForwarding(true)} />}
      {forwarding && createPortal(<ForwardDialog post={post} onClose={() => setForwarding(false)} />, document.body)}
      {picker && (
        <Popover anchor={pickerBtn.current} align="right">
          <EmojiPicker onClose={() => setPicker(false)} onPick={(name) => { setPicker(false); void toggleReaction(post, name); }} />
        </Popover>
      )}
    </div>
  );
}

function ReplyBox({ channelId, threadId, autoFocus, onCancel, edit }: { channelId: number; threadId: number; autoFocus?: boolean; onCancel: () => void; /** Set to edit this reply in place instead of writing a new one. */ edit?: Post }) {
  const sendReply = useChat((s) => s.sendReply);
  const onPostUpdate = useChat((s) => s.onPostUpdate);
  const startUpload = useUploads((s) => s.start);
  const [error, setError] = useState<string | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showSnippet, setShowSnippet] = useState(false);
  const emojiBtn = useRef<HTMLButtonElement>(null);
  const [showEmoticon, setShowEmoticon] = useState(false);
  const emoticonBtn = useRef<HTMLButtonElement>(null);
  const submitRef = useRef<() => void>(() => undefined);
  const { editor, state, suggest, insertEmoji } = useSynoEditor({
    placeholder: edit ? "댓글 편집…" : "댓글 달기…",
    onSubmit: () => submitRef.current(),
    // Pasted images and files wait as attachments and go out with the reply.
    onFiles: (files) => { for (const f of files) void queueBrowserFile(channelId, f, threadId); },
  });
  useEffect(() => {
    if (!editor) return;
    if (edit) { editor.commands.setContent(markupToEditorHtml(edit.message, useChat.getState().users)); editor.commands.focus("end"); }
    else if (autoFocus) editor.commands.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus, editor]);
  // The typed text goes away with the box, so attachments waiting in it go too (otherwise they reappear alone next time).
  useEffect(() => (edit ? undefined : () => usePendingFiles.getState().clear(channelId, threadId)), [channelId, threadId, edit]);
  useEffect(() => {
    const onFailed = (ev: Event) => {
      const d = (ev as CustomEvent<{ channelId: number; threadId?: number; message?: string }>).detail;
      if (!editor || d.channelId !== channelId || d.threadId !== threadId || !d.message || !editor.isEmpty) return;
      editor.commands.setContent(markupToEditorHtml(d.message, useChat.getState().users));
      editor.commands.focus("end");
    };
    window.addEventListener("chat:upload-failed", onFailed);
    return () => window.removeEventListener("chat:upload-failed", onFailed);
  }, [editor, channelId, threadId]);
  const pending = usePendingFiles((s) => s.items);
  const attachments = useMemo(() => pending.filter((p) => p.channelId === channelId && p.threadId === threadId), [pending, channelId, threadId]);
  const submit = async () => {
    if (!editor) return;
    const msg = docToMarkup(editor.getJSON());
    if (edit) {
      if (!msg) return;
      if (msg === edit.message) { onCancel(); return; }
      try {
        const updated = await chat.editPostText(edit, msg);
        onPostUpdate({ ...edit, ...(updated ?? {}), message: msg, update_at: Date.now() });
        onCancel();
      } catch (e) { setError(`편집 실패: ${describeSendError(e)}`); }
      return;
    }
    const files = usePendingFiles.getState().items.filter((p) => p.channelId === channelId && p.threadId === threadId);
    if (!msg && !files.length) return;
    editor.commands.clearContent();
    setError(null);
    if (files.length) {
      usePendingFiles.getState().clear(channelId, threadId);
      // The first file carries the text; one at a time, like the channel composer.
      for (const [i, a] of files.entries()) await startUpload(channelId, { threadId, path: a.path, bytes: a.bytes, fileName: a.fileName, message: i === 0 ? msg || undefined : undefined });
      return;
    }
    try { await sendReply(channelId, threadId, msg); } catch (e) { setError(`전송 실패: ${describeSendError(e)}`); }
  };
  submitRef.current = () => void submit();
  const pickFiles = async () => {
    const picked = await openFileDialog({ multiple: true, directory: false });
    const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
    for (const p of paths) queuePath(channelId, p, threadId);
    editor?.commands.focus();
  };
  const fmt = (label: string, active: boolean, icon: React.ReactNode, run: () => void) => (
    <IconButton size="sm" label={label} active={active} onMouseDown={(e) => { e.preventDefault(); run(); }}>{icon}</IconButton>
  );
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && !suggest && !showEmoji && !showSnippet) { e.stopPropagation(); onCancel(); }
  };
  return (
    <div className="relative mt-1" onKeyDown={onKeyDown} data-reply-thread={edit ? undefined : threadId}>
      {showSnippet && <SnippetDialog channelId={channelId} threadId={threadId} onClose={() => setShowSnippet(false)} />}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] focus-within:border-[var(--accent)]">
        {/* Same formatting buttons as the channel input, fewer of them: a reply box is small. mousedown keeps the focus in the text. */}
        <div className="flex items-center gap-[2px] px-1.5 pt-1">
          {fmt("굵게 (⌘B)", state.bold, <Bold />, () => editor?.chain().focus().toggleBold().run())}
          {fmt("기울임 (⌘I)", state.italic, <Italic />, () => editor?.chain().focus().toggleItalic().run())}
          {fmt("취소선 (⌘⇧S)", state.strike, <Strikethrough />, () => editor?.chain().focus().toggleStrike().run())}
          <span className="w-px h-4 bg-[var(--border)] mx-1" />
          {fmt("목록", state.list, <List />, () => editor?.chain().focus().toggleBulletList().run())}
          {fmt("인라인 코드 (⌘E)", state.code, <Code />, () => editor?.chain().focus().toggleCode().run())}
          {fmt("코드 블록", state.codeBlock, <CodeSquare />, () => editor?.chain().focus().toggleCodeBlock().run())}
        </div>
        <div className="flex items-end gap-1 pl-3 pr-1 py-1">
          <EditorContent editor={editor} className="flex-1 min-w-0 max-h-[160px] overflow-y-auto text-[13.5px]" />
          <IconButton ref={emojiBtn} size="sm" label="이모지" active={showEmoji} onMouseDown={(e) => e.stopPropagation()} onClick={() => setShowEmoji((v) => !v)}><Smile /></IconButton>
          {!edit && <IconButton ref={emoticonBtn} size="sm" label="내 이모티콘" active={showEmoticon} onMouseDown={(e) => e.stopPropagation()} onClick={() => setShowEmoticon((v) => !v)}><Sticker /></IconButton>}
          {!edit && <IconButton size="sm" label="파일 첨부" onClick={() => void pickFiles()}><Paperclip /></IconButton>}
          {!edit && <IconButton size="sm" label="스니펫" onClick={() => setShowSnippet(true)}><CodeSquare /></IconButton>}
          <IconButton size="sm" label={edit ? "저장 (Enter)" : "댓글 보내기 (Enter)"} disabled={state.empty && (!!edit || attachments.length === 0)} onMouseDown={(e) => { e.preventDefault(); void submit(); }}><SendHorizontal /></IconButton>
          <IconButton size="sm" label="닫기 (Esc)" onMouseDown={(e) => { e.preventDefault(); onCancel(); }}><X /></IconButton>
        </div>
        <PendingChips files={attachments} />
      </div>
      {showEmoticon && <Popover anchor={emoticonBtn.current} align="right" side="top"><EmoticonPicker channelId={channelId} threadId={threadId} onClose={() => setShowEmoticon(false)} /></Popover>}
      {showEmoji && <Popover anchor={emojiBtn.current} align="right" side="top"><EmojiPicker onClose={() => setShowEmoji(false)} onPick={(n, c) => { insertEmoji(n, c); setShowEmoji(false); }} /></Popover>}
      <SuggestPopup suggest={suggest} className="absolute left-0 bottom-[calc(100%+2px)]" />
      {error && <div className="text-[11px] text-red-500 mt-0.5">{error}</div>}
    </div>
  );
}

/**
 * Replies shown inline under a parent message. Expanded by default (user preference),
 * collapsible per thread. `forceOpen` is used right after the user clicks "댓글 달기".
 */
export function ThreadReplies({ post, forceOpen, onCloseReply }: { post: Post; forceOpen?: boolean; onCloseReply?: () => void }) {
  const thread = useChat((s) => s.threads[post.post_id]);
  const loadThread = useChat((s) => s.loadThread);
  const me = useSession((s) => s.info?.user_id);
  const threadsExpanded = useUi((s) => s.threadsExpanded);
  const override = useUi((s) => s.threadOverrides[post.post_id]);
  const toggleThread = useUi((s) => s.toggleThread);
  const muted = useUi((s) => !!s.replyNotify.mutedThreads[post.post_id]);
  const toggleThreadMute = useUi((s) => s.toggleThreadMute);
  const open = forceOpen || (threadsExpanded ? !override : !!override);
  const count = post.comment_count;
  // The reply editor appears only after the user asks for it ("댓글 달기" on the message, or "답글 쓰기" below the replies).
  const [composing, setComposing] = useState(false);
  const writing = forceOpen || composing;
  const closeReply = () => { setComposing(false); onCloseReply?.(); };

  useEffect(() => {
    if (open && count > 0 && !thread?.loaded && !thread?.loading) void loadThread(post.channel_id, post.post_id);
  }, [open, count, thread?.loaded, thread?.loading, loadThread, post.channel_id, post.post_id]);

  // Reload when new comments arrived while the thread wasn't loaded (e.g. count changed externally).
  useEffect(() => {
    if (open && thread?.loaded && count > thread.items.length && !thread.loading) void loadThread(post.channel_id, post.post_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  const uploads = useReplyUploads(post.channel_id, post.post_id);
  if (count === 0 && !forceOpen && !uploads.length) return null;

  return (
    <div className="mt-1.5 max-w-[720px]">
      <button
        type="button"
        onClick={() => { if (writing) closeReply(); else toggleThread(post.post_id); }}
        className="inline-flex items-center gap-1 text-[12px] text-[var(--accent)] hover:underline"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        <MessageSquare className="w-3.5 h-3.5" />
        {count > 0 ? `댓글 ${count}개` : "댓글"}
        <span className="text-[var(--fg-muted)] ml-1">{open ? "접기" : "펼치기"}</span>
      </button>
      {count > 0 && (
        <button
          type="button"
          title={muted ? "이 스레드 알림 다시 받기 (이 앱에서만 적용)" : "이 스레드 알림 끄기 (이 앱에서만 적용)"}
          onClick={() => toggleThreadMute(post.post_id)}
          className={clsx("ml-2 inline-flex items-center gap-1 align-middle text-[11px] hover:text-[var(--accent)]", muted ? "text-[var(--accent)]" : "text-[var(--fg-muted)]")}
        >
          {muted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}{muted ? "알림 꺼짐" : "알림 끄기"}
        </button>
      )}
      {/* Files being sent as replies show their progress here, in the list they will land in. */}
      {uploads.length > 0 && <div className="mt-1 pl-3 space-y-1">{uploads.map((u) => <UploadRow key={u.id} u={u} />)}</div>}
      {open && (
        <div className="mt-1 pl-3 border-l-2 border-[var(--border)]">
          {thread?.loading && !thread.loaded && <MessageSkeleton rows={Math.min(count, 2) || 1} compact />}
          {thread?.items.map((r) => <Reply key={r.post_id} post={{ ...r, channel_id: r.channel_id || post.channel_id, thread_id: post.post_id }} isMine={r.creator_id === me} />)}
          {writing ? (
            <ReplyBox channelId={post.channel_id} threadId={post.post_id} autoFocus onCancel={closeReply} />
          ) : (
            <button
              type="button"
              onClick={() => setComposing(true)}
              className="mt-1 inline-flex items-center gap-1 text-[12px] text-[var(--fg-muted)] hover:text-[var(--accent)]"
            >
              <ReplyIcon className="w-3.5 h-3.5" />답글 쓰기
            </button>
          )}
        </div>
      )}
    </div>
  );
}
