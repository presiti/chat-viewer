import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { Marked } from "marked";
import DOMPurify from "dompurify";
import { Check, Code2, Copy, Download, FileText, Loader2, X } from "lucide-react";
import type { Post } from "../api/types";
import { chat, files } from "../api/client";
import { escapeHtml, highlight, langFromFilename } from "../lib/highlight";
import { openExternal } from "../lib/external";
import { formatBytes } from "../lib/format";
import { IconButton } from "./IconButton";
import { downloadPost } from "./ImageViewer";

/** Markdown by file name: the viewer renders these as documents, everything else as highlighted text. */
export const isMarkdownName = (name?: string) => !!name && /\.(md|markdown|mdown|mkd)$/i.test(name);

interface TextViewerState {
  post: Post | null;
  open: (post: Post) => void;
  close: () => void;
}
export const useTextViewer = create<TextViewerState>((set) => ({
  post: null,
  open: (post) => set({ post }),
  close: () => set({ post: null }),
}));

/** Mermaid code blocks are left as placeholders and drawn after the HTML is in the page. */
function renderMarkdown(src: string): { html: string; diagrams: string[] } {
  const diagrams: string[] = [];
  const md = new Marked({ gfm: true, breaks: false });
  md.use({
    renderer: {
      // The sanitizer drops every <input> (documents come from others), so task boxes are drawn as text.
      checkbox: ({ checked }) => `<span class="md-check" role="img" aria-label="${checked ? "완료" : "미완료"}">${checked ? "☑" : "☐"}</span> `,
      code({ text, lang }) {
        const l = (lang ?? "").trim().split(/\s+/)[0].toLowerCase();
        if (l === "mermaid") {
          diagrams.push(text);
          return `<div class="md-mermaid" data-mermaid="${diagrams.length - 1}"><pre>${escapeHtml(text)}</pre></div>`;
        }
        return `<pre class="code-block" data-lang="${escapeHtml(l)}"><button class="copy-btn" data-copy type="button">복사</button><code>${highlight(text, l || undefined)}</code></pre>`;
      },
    },
  });
  const raw = md.parse(src, { async: false }) as string;
  // Documents come from other people. The webview can reach the app's native commands, so nothing executable may
  // survive: no scripts, event handlers, javascript: links, frames, forms or inline styles.
  const html = DOMPurify.sanitize(raw, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "input", "textarea", "select", "iframe", "object", "embed", "link", "meta", "base"],
    FORBID_ATTR: ["style"],
    ADD_TAGS: ["button"],
    ADD_ATTR: ["data-copy", "data-lang", "data-mermaid", "type"],
  });
  return { html, diagrams };
}

const isDarkNow = () => document.documentElement.classList.contains("dark");

let mermaidSeq = 0;
/**
 * Draws (or redraws, after a theme change) every mermaid placeholder under `root`. Each block is fully replaced, so it
 * can run again on the same nodes; `isCurrent` stops a draw that a newer one (or unmount) has overtaken.
 */
async function drawDiagrams(root: HTMLElement, diagrams: string[], dark: boolean, isCurrent: () => boolean) {
  if (!diagrams.length) return;
  const { default: mermaid } = await import("mermaid");
  if (!isCurrent()) return;
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark ? "dark" : "default", fontFamily: "inherit" });
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-mermaid]"))) {
    const src = diagrams[Number(el.dataset.mermaid)];
    if (src === undefined) continue;
    const id = `md-mermaid-${++mermaidSeq}`;
    try {
      const { svg } = await mermaid.render(id, src);
      if (!isCurrent()) return;
      el.innerHTML = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true, html: true }, ADD_TAGS: ["foreignObject"], HTML_INTEGRATION_POINTS: { foreignobject: true } });
      el.classList.add("md-mermaid-ok");
    } catch (e) {
      document.getElementById(`d${id}`)?.remove(); // mermaid leaves its scratch node behind on errors
      if (!isCurrent()) return;
      el.classList.remove("md-mermaid-ok");
      el.innerHTML = `<div class="md-mermaid-error">도표를 그리지 못했습니다: ${escapeHtml(String((e as { message?: string })?.message ?? e).split("\n")[0])}</div><pre>${escapeHtml(src)}</pre>`;
    }
  }
}

/** Largest document the viewer renders; matches the Rust `read_text` cap. Bigger files are only offered for download. */
export const MAX_DOC_BYTES = 5 * 1024 * 1024;
const TOO_BIG = "파일이 너무 커서(5MB 초과) 미리 볼 수 없습니다";

async function loadText(post: Post): Promise<string> {
  if (post.file_props?.is_snippet) {
    // Snippets come back whole from the server, so check the size the post reports before reading, and again after.
    if ((post.file_props.size ?? 0) > MAX_DOC_BYTES) throw new Error(TOO_BIG);
    const text = await chat.getSnippet(post.post_id);
    if (new Blob([text]).size > MAX_DOC_BYTES) throw new Error(TOO_BIG);
    return text;
  }
  return files.readText(post.post_id);
}

/** Rendered Markdown (sanitized HTML, mermaid diagrams, copy buttons, safe links). Used inline and in the viewer. */
export function MarkdownDoc({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const rendered = useMemo(() => renderMarkdown(text), [text]);
  useEffect(() => {
    const root = ref.current;
    if (!root || !rendered.diagrams.length) return;
    // Diagrams bake the theme's colors into their SVG, so they are redrawn whenever light/dark switches.
    let gen = 0;
    let dark = isDarkNow();
    const draw = () => { const mine = ++gen; void drawDiagrams(root, rendered.diagrams, dark, () => mine === gen); };
    draw();
    const obs = new MutationObserver(() => { if (isDarkNow() !== dark) { dark = isDarkNow(); draw(); } });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { obs.disconnect(); gen++; };
  }, [rendered]);
  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    const a = t.closest("a");
    if (a) {
      e.preventDefault();
      e.stopPropagation(); // the message row would open it as a plain link
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("#")) {
        const id = decodeURIComponent(href.slice(1));
        ref.current?.querySelector(`[id="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (/^(https?:|mailto:)/i.test(href)) openExternal(href);
      return;
    }
    const copy = t.closest("[data-copy]");
    if (copy) {
      e.stopPropagation();
      void navigator.clipboard.writeText(copy.parentElement?.querySelector("code")?.textContent ?? "");
      copy.textContent = "복사됨";
      setTimeout(() => (copy.textContent = "복사"), 1200);
    }
  };
  return <div ref={ref} className={`msg-body md-doc select-text ${className ?? ""}`} onClick={onClick} dangerouslySetInnerHTML={{ __html: rendered.html }} />;
}

/** Highlighting very large files freezes the window; above this the text is shown plain. */
const MAX_HIGHLIGHT_CHARS = 200_000;

/** Large window for a text attachment or snippet: Markdown is rendered (with a source toggle), other text is highlighted. */
export function TextViewer({ post, onClose }: { post: Post; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState(false);
  const name = post.file_props?.name ?? "스니펫.txt";
  const md = isMarkdownName(name);
  const [copied, setCopied] = useState(false);
  const code = useMemo(() => (text === null || md ? "" : text.length > MAX_HIGHLIGHT_CHARS ? escapeHtml(text) : highlight(text, langFromFilename(name))), [text, md, name]);
  const copy = () => void navigator.clipboard.writeText(text ?? "").then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); });

  useEffect(() => {
    let alive = true;
    setText(null); setError(null);
    loadText(post).then((t) => alive && setText(t)).catch((e) => alive && setError(String((e as { message?: string })?.message ?? e)));
    return () => { alive = false; };
  }, [post]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/45 anim-fade" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="my-6 mx-4 flex w-full max-w-[920px] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] shadow-2xl">
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
          <FileText className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold">{name}</div>
            {post.file_props?.size ? <div className="text-[11.5px] text-[var(--fg-muted)]">{formatBytes(post.file_props.size)}</div> : null}
          </div>
          {md && <IconButton size="sm" label={source ? "문서로 보기" : "원문 보기"} active={source} onClick={() => setSource((v) => !v)}><Code2 /></IconButton>}
          <IconButton size="sm" label={copied ? "복사됨" : "전체 복사"} disabled={text === null} onClick={copy}>{copied ? <Check /> : <Copy />}</IconButton>
          <IconButton size="sm" label="다운로드" onClick={() => void downloadPost(post)}><Download /></IconButton>
          <IconButton size="sm" label="닫기 (Esc)" onClick={onClose}><X /></IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-8 py-6 select-text">
          {error ? <p className="text-[13px] text-red-500">불러오지 못했습니다: {error}</p>
            : text === null ? <div className="py-10 text-center text-[13px] text-[var(--fg-muted)] inline-flex w-full items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> 불러오는 중…</div>
            : !md ? <pre className="msg-body font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap break-words"><code dangerouslySetInnerHTML={{ __html: code }} /></pre>
            : source ? <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed">{text}</pre>
            : <MarkdownDoc text={text} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Mounted once per window, like the image viewer. */
export function TextViewerHost() {
  const post = useTextViewer((s) => s.post);
  const close = useTextViewer((s) => s.close);
  if (!post) return null;
  return <TextViewer post={post} onClose={close} />;
}
