import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import dayjs from "dayjs";
import { CalendarDays, X } from "lucide-react";
import { Calendar } from "./Calendar";
import { Popover } from "./Popover";
import { fieldClass } from "./Dialog";

interface DateFieldProps {
  /** YYYY-MM-DD, or "" for none. */
  value: string;
  onChange: (day: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  title?: string;
  /** Show a clear button when a date is set. */
  clearable?: boolean;
  /** Extra classes for the trigger (e.g. compact sizing). */
  className?: string;
}

/** A button that shows the chosen date and opens the app's calendar below it. */
export function DateField({ value, onChange, min, max, placeholder = "날짜 선택", title, clearable, className }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", onKey, true); };
  }, [open]);
  return (
    <>
      <span className="relative inline-flex items-center">
        <button
          ref={btn}
          type="button"
          title={title}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setOpen((v) => !v)}
          className={clsx(fieldClass, "!w-auto inline-flex items-center gap-1.5 text-left", clearable && value && "pr-7", open && "!border-[var(--accent)]", !value && "text-[var(--fg-muted)]", className)}
        >
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]" />
          <span className="tabular-nums whitespace-nowrap">{value ? dayjs(value).format("YYYY년 M월 D일 (dd)") : placeholder}</span>
        </button>
        {clearable && value && (
          <button type="button" aria-label="날짜 지우기" className="absolute right-1.5 flex h-4 w-4 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--hover)] hover:text-[var(--fg)]" onClick={() => onChange("")}><X className="h-3 w-3" /></button>
        )}
      </span>
      {open && (
        <Popover anchor={btn.current} align="left">
          <div className="popover" onMouseDown={(e) => e.stopPropagation()}>
            <Calendar value={value} min={min} max={max} onPick={(d) => { onChange(d); setOpen(false); }} />
          </div>
        </Popover>
      )}
    </>
  );
}

interface DateTimeFieldProps {
  /** YYYY-MM-DDTHH:mm (the format of datetime-local), or "". */
  value: string;
  onChange: (v: string) => void;
  min?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Date (calendar) plus hour and minute selects, replacing the native datetime-local input. */
export function DateTimeField({ value, onChange, min }: DateTimeFieldProps) {
  const base = value ? dayjs(value) : dayjs().add(1, "hour").startOf("hour");
  const day = value ? value.slice(0, 10) : "";
  const set = (d: string, h: number, m: number) => onChange(`${d}T${pad(h)}:${pad(m)}`);
  const sel = clsx(fieldClass, "!w-auto tabular-nums");
  return (
    <div className="flex items-center gap-2">
      <DateField value={day} min={min?.slice(0, 10)} onChange={(d) => set(d || base.format("YYYY-MM-DD"), base.hour(), base.minute())} />
      <select className={sel} aria-label="시" value={base.hour()} onChange={(e) => set(day || base.format("YYYY-MM-DD"), Number(e.target.value), base.minute())}>
        {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{pad(h)}시</option>)}
      </select>
      <select className={sel} aria-label="분" value={base.minute()} onChange={(e) => set(day || base.format("YYYY-MM-DD"), base.hour(), Number(e.target.value))}>
        {Array.from({ length: 60 }, (_, m) => <option key={m} value={m}>{pad(m)}분</option>)}
      </select>
    </div>
  );
}
