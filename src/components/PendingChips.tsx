import { X } from "lucide-react";
import { usePendingFiles, type PendingFile } from "../store/pending";
import { formatBytes } from "../lib/format";
import { FileIcon } from "./FileIcon";

/** 보내기 전에 입력창에 대기 중인 첨부 목록. */
export function PendingChips({ files }: { files: PendingFile[] }) {
  const remove = usePendingFiles((s) => s.remove);
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap gap-2 px-3 pb-2">
      {files.map((f) => (
        <div key={f.id} className="group/att relative flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] pl-1.5 pr-6 py-1 text-[12px] max-w-[260px]">
          {f.previewUrl ? <img src={f.previewUrl} alt="" className="h-8 w-8 rounded object-cover" /> : <FileIcon name={f.fileName} size={28} />}
          <span className="min-w-0">
            <span className="block truncate">{f.fileName}</span>
            {f.size > 0 && <span className="block text-[11px] text-[var(--fg-muted)]">{formatBytes(f.size)}</span>}
          </span>
          <button type="button" title="첨부 제거" className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--fg-muted)] hover:bg-[var(--hover)] hover:text-[var(--fg)]" onClick={() => remove(f.id)}><X className="w-3.5 h-3.5" /></button>
        </div>
      ))}
    </div>
  );
}
