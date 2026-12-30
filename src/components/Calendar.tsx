import { useState } from "react";
import clsx from "clsx";
import dayjs from "dayjs";
import { ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const FMT = "YYYY-MM-DD";

interface Props {
  /** Selected day, YYYY-MM-DD. */
  value?: string;
  /** Called with YYYY-MM-DD. */
  onPick: (day: string) => void;
  /** Days outside min..max (YYYY-MM-DD) cannot be picked. */
  min?: string;
  max?: string;
}

/** Month grid in the app's own look (the native date input renders as a different OS widget on every platform). */
export function Calendar({ value, onPick, min, max }: Props) {
  const today = dayjs().format(FMT);
  const [month, setMonth] = useState(() => dayjs(value || today).startOf("month"));
  const lead = month.day(); // blanks before the 1st (Sunday first)
  const days = month.daysInMonth();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => month.date(i + 1).format(FMT))];
  const disabled = (d: string) => (!!min && d < min) || (!!max && d > max);
  const canPrev = !min || month.startOf("month").isAfter(dayjs(min), "day");
  const canNext = !max || month.endOf("month").isBefore(dayjs(max), "day");
  const nav = "flex h-7 w-7 items-center justify-center rounded-md text-[var(--fg-muted)] hover:bg-[var(--hover)] hover:text-[var(--fg)] disabled:opacity-30 disabled:pointer-events-none";

  return (
    <div className="w-[252px] select-none p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className={nav} aria-label="이전 달" disabled={!canPrev} onClick={() => setMonth((m) => m.subtract(1, "month"))}><ChevronLeft className="h-4 w-4" /></button>
        <span className="text-[13px] font-semibold tabular-nums">{month.format("YYYY년 M월")}</span>
        <button type="button" className={nav} aria-label="다음 달" disabled={!canNext} onClick={() => setMonth((m) => m.add(1, "month"))}><ChevronRight className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={clsx("pb-1 text-[11px]", i === 0 ? "text-red-500/80" : "text-[var(--fg-muted)]")}>{w}</span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`b${i}`} />;
          const selected = d === value;
          const isToday = d === today;
          return (
            <button
              key={d}
              type="button"
              disabled={disabled(d)}
              onClick={() => onPick(d)}
              className={clsx(
                "mx-auto flex h-8 w-8 items-center justify-center rounded-full text-[12.5px] tabular-nums transition-colors",
                selected ? "bg-[var(--accent)] font-semibold text-[var(--accent-fg)]" : "hover:bg-[var(--hover)]",
                !selected && isToday && "ring-1 ring-inset ring-[var(--accent)] text-[var(--accent)] font-semibold",
                !selected && !isToday && i % 7 === 0 && "text-red-500/80",
                disabled(d) && "opacity-30 pointer-events-none",
              )}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-[var(--border)] pt-2">
        <span className="text-[11px] text-[var(--fg-muted)]">{value ? dayjs(value).format("M월 D일 dddd") : "날짜를 고르세요"}</span>
        <button type="button" disabled={disabled(today)} className="rounded-md px-2 py-1 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--hover)] disabled:opacity-30 disabled:pointer-events-none" onClick={() => { setMonth(dayjs(today).startOf("month")); onPick(today); }}>오늘</button>
      </div>
    </div>
  );
}
