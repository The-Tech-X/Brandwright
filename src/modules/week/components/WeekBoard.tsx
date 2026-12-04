import type { PlanItemView } from "@/core/plans/types";
import { weekDays } from "@/lib/zoned-time";
import { cn } from "@/lib/utils";
import { dayLabel, slotDay } from "../lib/time";
import { SlotCard } from "./SlotCard";
import { SlotRow } from "./SlotRow";

interface BoardProps {
  weekStart: string;
  items: PlanItemView[];
  today: string;
  timezone: string;
  onOpen: (id: string) => void;
}

/** `short` (narrow rest-day columns) shows only the day of the month, e.g. "MON 30". */
function DayHeader({ day, today, short = false }: { day: string; today: string; short?: boolean }) {
  const label = dayLabel(day);
  const isToday = day === today;
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 px-1.5 pt-1">
      <span className={cn("text-[11.5px] font-bold uppercase tracking-[0.08em]", isToday ? "text-ob-brand-ink" : "text-ob-muted")}>{label.weekday}</span>
      <span className={cn("truncate text-[13px] font-bold tabular-nums", isToday ? "text-ob-brand-ink" : "text-ob-ink")}>{isToday ? "Today" : short ? label.date.split(" ")[0] : label.date}</span>
    </div>
  );
}

/**
 * The week. From md up: seven day columns (days with posts get more room than rest days), sized to fit
 * a laptop screen; on narrower screens the board scrolls sideways inside its own box and snaps to days. On phones: a
 * day-by-day list, with rest days folded into one line.
 */
export function WeekBoard({ weekStart, items, today, timezone, onOpen }: BoardProps) {
  const days = weekDays(weekStart).map((day) => ({ day, slots: items.filter((i) => slotDay(i.slot_at, timezone) === day) }));
  const columns = days.map((d) => (d.slots.length ? "minmax(128px,1fr)" : "minmax(72px,0.55fr)")).join(" ");
  const restDays = days.filter((d) => !d.slots.length);

  return (
    <>
      {/* Tablet and up: columns */}
      <div className="-mx-1 -mt-1 hidden snap-x snap-mandatory overflow-x-auto scroll-px-1 px-1 pb-2 pt-1 md:block">
        <div className="grid gap-2" style={{ gridTemplateColumns: columns }}>
          {days.map(({ day, slots }) => (
            <div
              key={day}
              className={cn(
                "flex min-w-0 snap-start flex-col gap-2.5 rounded-ob-lg p-1.5",
                day === today ? "bg-ob-brand-soft/60 ring-1 ring-ob-brand/30" : "bg-ob-sunken",
                day < today && "opacity-75"
              )}
            >
              <DayHeader day={day} today={today} short={!slots.length} />
              {slots.length ? (
                slots.map((item) => <SlotCard key={item.id} item={item} timezone={timezone} onOpen={() => onOpen(item.id)} />)
              ) : (
                <div className="grid min-h-28 place-items-center rounded-ob-md border border-dashed border-ob-line-strong/60 px-2 text-center text-[12px] text-ob-faint">Rest day</div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Phones: one list, day by day */}
      <div className="flex flex-col gap-4 md:hidden">
        {days
          .filter((d) => d.slots.length)
          .map(({ day, slots }) => (
            <section key={day} className={cn("flex flex-col gap-2", day < today && "opacity-75")}>
              <DayHeader day={day} today={today} />
              {slots.map((item) => (
                <SlotRow key={item.id} item={item} timezone={timezone} onOpen={() => onOpen(item.id)} />
              ))}
            </section>
          ))}
        {restDays.length > 0 && (
          <p className="m-0 rounded-ob-md border border-dashed border-ob-line-strong/60 px-3 py-2.5 text-center text-[12.5px] text-ob-faint">
            Rest days: {restDays.map((d) => dayLabel(d.day).weekday).join(", ")}
          </p>
        )}
      </div>
    </>
  );
}
