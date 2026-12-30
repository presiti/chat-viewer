import { useEffect, useRef } from "react";
import { Maximize2, Minimize2, Plus, X } from "lucide-react";
import { emoticonFile, originalFile, useEmoticons, type Emoticon } from "../store/emoticons";
import { useToast } from "../store/toast";
import { useUploads } from "../store/upload";
import { confirmAsk } from "../lib/confirm";

interface Props {
  channelId: number;
  /** Set when the emoticon goes out as a reply. */
  threadId?: number;
  onClose: () => void;
}

/** 내 이모티콘: click one to send it right away as a small image; "+" adds images from this computer. */
export function EmoticonPicker({ channelId, threadId, onClose }: Props) {
  const items = useEmoticons((s) => s.items);
  const add = useEmoticons((s) => s.add);
  const remove = useEmoticons((s) => s.remove);
  const setMode = useEmoticons((s) => s.setMode);
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const asking = useRef(false);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!asking.current && ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const send = async (e: Emoticon) => {
    onClose();
    const original = e.mode === "original";
    let file = original ? await originalFile(e) : null;
    if (original && !file) useToast.getState().push("info", `'${e.name}'은(는) 원본이 저장돼 있지 않아 아이콘으로 보냈어요. 다시 추가하면 원본도 보낼 수 있어요.`);
    file ??= emoticonFile(e);
    const { fileName, bytes } = file;
    void useUploads.getState().start(channelId, { fileName, bytes, threadId: threadId ?? null });
  };

  const del = async (e: Emoticon) => {
    asking.current = true;
    const ok = await confirmAsk(`'${e.name}' 이모티콘을 목록에서 지울까요? (이미 보낸 메시지는 그대로예요)`);
    asking.current = false;
    if (ok) remove(e.id);
  };

  return (
    <div ref={ref} className="popover w-[300px] p-2">
      <div className="flex items-center justify-between px-1 pb-1.5 text-[12px] text-[var(--fg-muted)]">
        <span>내 이모티콘</span>
        <span className="text-[11px]">↗ 아이콘/원본 · 우클릭 삭제</span>
      </div>
      <div className="grid grid-cols-5 gap-1 max-h-[240px] overflow-y-auto">
        {items.map((e) => {
          const original = e.mode === "original";
          return (
            <button
              key={e.id}
              type="button"
              title={`${e.name} ${original ? "원본 크기 사진으로" : "아이콘(64px)으로"} 보내기 · 우클릭으로 삭제`}
              onClick={() => void send(e)}
              onContextMenu={(ev) => { ev.preventDefault(); void del(e); }}
              className="group relative flex h-[52px] w-[52px] items-center justify-center rounded-md hover:bg-[var(--hover)]"
            >
              <img src={e.dataUrl} alt={e.name} className="max-h-11 max-w-11 object-contain" draggable={false} />
              {original && <span className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 rounded bg-[var(--accent)] px-1 text-[9px] leading-[13px] text-[var(--accent-fg)]">원본</span>}
              <span
                role="button"
                aria-label={original ? `${e.name}: 아이콘으로 보내기로 바꾸기` : `${e.name}: 원본으로 보내기로 바꾸기`}
                title={original ? "아이콘(64px)으로 보내기로 바꾸기" : "원본 크기로 보내기로 바꾸기"}
                onClick={(ev) => { ev.stopPropagation(); setMode(e.id, original ? "icon" : "original"); }}
                className="absolute right-0.5 top-0.5 hidden rounded-full bg-[var(--bg)] p-[2px] text-[var(--fg-muted)] shadow group-hover:block hover:text-[var(--accent)]"
              >{original ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}</span>
              <span
                role="button"
                aria-label={`${e.name} 삭제`}
                title="삭제"
                onClick={(ev) => { ev.stopPropagation(); void del(e); }}
                className="absolute left-0.5 top-0.5 hidden rounded-full bg-[var(--bg)] p-[2px] text-[var(--fg-muted)] shadow group-hover:block hover:text-red-500"
              ><X className="h-3 w-3" /></span>
            </button>
          );
        })}
        <button
          type="button"
          title="이미지 추가 (아이콘은 64×64로 줄이고, 원본도 같이 저장)"
          onClick={() => input.current?.click()}
          className="flex h-[52px] w-[52px] items-center justify-center rounded-md border border-dashed border-[var(--border)] text-[var(--fg-muted)] hover:bg-[var(--hover)] hover:text-[var(--fg)]"
        ><Plus className="h-5 w-5" /></button>
      </div>
      {!items.length && <div className="px-1 pt-2 text-[12px] text-[var(--fg-muted)]">+ 를 눌러 PNG·GIF 이미지를 추가하세요. 보내면 다른 앱에서는 작은 사진으로 보여요.</div>}
      <input
        ref={input}
        type="file"
        accept="image/png,image/gif,image/webp,image/jpeg"
        multiple
        hidden
        onChange={(ev) => { const fs = Array.from(ev.target.files ?? []); ev.target.value = ""; void add(fs); }}
      />
    </div>
  );
}
