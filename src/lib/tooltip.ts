/**
 * Instant tooltips. The browser's own `title` tooltip waits about a second before it shows (and macOS WebKit is slower
 * still), so this takes over: while the pointer is on an element with a `title`, the attribute is emptied (so the
 * native tooltip cannot appear), the text shows at once in our own bubble, and the text is put back on leave.
 * A label that changes while hovered (알림 끄기 → 알림 켜기) is caught too, so the native tooltip never gets a turn.
 * Nothing in the components has to change — every existing `title="…"` (IconButton labels included) works as before.
 */
let tip: HTMLDivElement | null = null;
let cur: HTMLElement | null = null;
let saved = "";

function bubble(): HTMLDivElement {
  if (!tip) {
    tip = document.createElement("div");
    tip.className = "tooltip";
    tip.setAttribute("role", "tooltip");
    document.body.appendChild(tip);
  }
  return tip;
}

// Watches the hovered element: the app may rewrite or drop its `title` while the bubble is up.
const watcher = new MutationObserver(() => {
  if (!cur) return;
  const next = cur.getAttribute("title");
  if (next === "") return; // our own emptying
  if (next === null || !next.trim()) { saved = ""; hide(); return; }
  show(cur, next.trim());
});

function hide() {
  watcher.disconnect();
  if (cur) { if (saved && cur.getAttribute("title") === "") cur.setAttribute("title", saved); cur = null; saved = ""; }
  if (tip) tip.style.display = "none";
}

function show(el: HTMLElement, text: string) {
  cur = el;
  saved = text;
  el.setAttribute("title", "");
  watcher.observe(el, { attributes: true, attributeFilter: ["title"] });
  const t = bubble();
  t.textContent = text;
  t.style.display = "block";
  const r = el.getBoundingClientRect();
  const w = t.offsetWidth, h = t.offsetHeight;
  const left = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2));
  const below = r.bottom + 8;
  const top = below + h > window.innerHeight - 6 ? Math.max(6, r.top - h - 8) : below;
  t.style.left = `${Math.round(left)}px`;
  t.style.top = `${Math.round(top)}px`;
}

export function installTooltips() {
  document.addEventListener("mouseover", (e) => {
    const target = e.target as Element | null;
    const el = target?.closest?.<HTMLElement>("[title]") ?? null;
    if (el === cur) return;
    if (cur && !el && cur.contains(target)) return; // moved between children of the element already showing
    hide();
    const text = el?.getAttribute("title")?.trim();
    if (el && text) show(el, text);
  });
  document.addEventListener("mouseout", (e) => {
    if (cur && !cur.contains(e.relatedTarget as Node | null)) hide();
  });
  document.addEventListener("mousemove", () => { if (cur && !cur.isConnected) hide(); }, { passive: true });
  for (const type of ["pointerdown", "keydown", "wheel", "scroll"]) document.addEventListener(type, hide, { capture: true, passive: true });
  window.addEventListener("blur", hide);
}
