import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type ComponentProps, type RefObject } from "react";
import { Bar, BarChart, getRelativeCoordinate, Rectangle, ResponsiveContainer, Tooltip, useActiveTooltipLabel, usePlotArea, XAxis } from "recharts";
import { CURRENCY_CODES, type Currency } from "../../core/src/index.ts";
import { api, type Report } from "./api.ts";
import { BudgetNotice } from "./Budgets.tsx";
import { axisDay, chartRange, dayAt, dayDetails, formatAmount, monthName, monthTicks, readAll, sumByDay, weekday, type Expense, type Rate, type ReportPeriod } from "./logic.ts";
import { ScheduleNotice } from "./Schedules.tsx";
import { today } from "./today.ts";
import { useCategories } from "./useCategories.ts";

const PERIODS: [ReportPeriod, string][] = [["day", "Today"], ["week", "Week"], ["month", "Month"]];
const CAPTIONS = { day: "Spent today", week: "Spent this week", month: "Spent this month" };
const VISIBLE = 6;

type Group = Report["groups"][number];

export function Home() {
  const [period, setPeriod] = useState<ReportPeriod>("day");
  const [currency, setCurrency] = useState<Currency | "">("");
  const target = currency || undefined;
  const now = today();
  const range = chartRange(period, now);

  const report = useQuery({ queryKey: ["report", period, target, now], queryFn: () => api.report(period, target) });
  const records = useQuery({ queryKey: ["expenses", "all", range], queryFn: () => readAll((page) => api.list({ ...range, limit: 500, page })) });

  const error = report.error ?? records.error;
  const data = report.data;
  // An empty period still shows a zero total and the chart of the days around it.
  const groups: Group[] = data?.groups.length
    ? data.groups
    : [{ currency: target ?? "VND", total: 0, averagePerDay: null, categories: [] }];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="segmented" role="group" aria-label="Period">
          {PERIODS.map(([value, label]) => (
            <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{label}</button>
          ))}
        </div>
        <label>
          <span className="sr-only">Currency</span>
          <select className="pill select" value={currency} onChange={(e) => setCurrency(e.target.value as Currency | "")}>
            <option value="">Original</option>
            {CURRENCY_CODES.map((code) => <option key={code}>{code}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="error mb-4" role="alert">{error.message}</p>}

      <ScheduleNotice />
      <BudgetNotice />
      {data && groups.map((group) => (
        <Summary key={`${period}-${group.currency}`} period={period} group={group} />
      ))}
      {data && records.data && groups.map((group) => (
        <Days
          key={`${period}-${group.currency}`}
          group={group}
          records={data.currency ? records.data : records.data.filter((r) => r.currency === group.currency)}
          rates={data.rates}
          range={range}
          monthly={period === "month"}
        />
      ))}
      {data && data.rates.length > 0 && (
        <p className="text-sm text-muted" data-testid="rates">
          Today's rates: {data.rates.map((r) => `1 ${r.from} = ${Number(r.rate.toPrecision(4))} ${r.to}`).join(", ")}
        </p>
      )}
    </>
  );
}

function Summary({ period, group }: { period: ReportPeriod; group: Group }) {
  const { nameOf, colorOf } = useCategories();
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const money = (value: number) => formatAmount(value, group.currency);
  const { categories } = group;
  const dim = (id: string) => (active && active !== id ? "opacity-30" : "");
  const hover = (id: string) => ({ onMouseEnter: () => setActive(id), onMouseLeave: () => setActive(null) });

  return (
    <section className="card summary mb-4" data-testid={`summary-${group.currency}`}>
      <h2 className="text-sm text-muted">{CAPTIONS[period]}</h2>
      <p className="text-4xl font-bold" data-testid="total">{money(group.total)}</p>
      {group.averagePerDay !== null && <p className="text-sm text-muted">{money(group.averagePerDay)} per day</p>}
      {!categories.length && <p className="text-sm text-muted">No expenses</p>}

      {categories.length > 0 && (
        <>
          <div className="my-4 flex h-4 gap-0.5 overflow-hidden rounded-full" data-testid="category-strip" aria-hidden="true">
            {categories.map((item) => (
              <span
                key={item.category}
                className={`min-w-1 basis-0 transition-opacity ${dim(item.category)}`}
                style={{ flexGrow: item.total, background: colorOf(item.category) }}
                title={`${nameOf(item.category)}: ${money(item.total)}`}
                {...hover(item.category)}
              />
            ))}
          </div>
          <ul className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
            {(expanded ? categories : categories.slice(0, VISIBLE)).map((item) => (
              <li
                key={item.category}
                className={`flex items-center gap-2 py-1 transition-opacity ${dim(item.category)}`}
                data-testid="category-row"
                {...hover(item.category)}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(item.category) }} />
                <span className="min-w-0 flex-1 truncate">{nameOf(item.category)}</span>
                <span className="font-semibold">{money(item.total)}</span>
                <span className="w-10 text-right text-sm text-muted">{item.share}%</span>
              </li>
            ))}
          </ul>
          {categories.length > VISIBLE && (
            <button className="mt-2 cursor-pointer text-sm font-semibold" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show less" : `${categories.length - VISIBLE} more`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function Days(props: { group: Group; records: Expense[]; rates: Rate[]; range: { from: string; to: string }; monthly: boolean }) {
  const pixels = useId();
  const { group, range, monthly } = props;
  const days = sumByDay(props.records, range.from, range.to, group.currency, props.rates);
  const money = (value: unknown) => formatAmount(Number(value), group.currency);
  const [chosen, setChosen] = useState<string | null>(null);
  const probe = useRef<Probe>({ pointed: null, area: null });
  const open = days.find(({ day }) => day === chosen);
  const toggle = (day: string | null) => {
    if (day) setChosen(day === chosen ? null : day);
  };
  // Not state.activeLabel: it follows the pointer a frame later, so a tap would open the day tapped before.
  const click: ComponentProps<typeof BarChart>["onClick"] = (_, event) => {
    const { area } = probe.current;
    if (area) toggle(dayAt(getRelativeCoordinate(event).relativeX, area, days.map(({ day }) => day)));
  };

  return (
    <section className="card display mb-4" data-testid={`chart-days-${group.currency}`}>
      <h2 className="mb-4 font-bold">{monthly ? monthName(range.from) : "By day"}, {group.currency}</h2>
      {/* The chart itself moves between the days with the arrow keys. */}
      <div onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        toggle(probe.current.pointed);
      }}>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={days} className="cursor-pointer" onClick={click}>
            <ChartProbe target={probe} />
            <defs>
              <pattern id={pixels} width="4" height="4" patternUnits="userSpaceOnUse">
                <rect width="4" height="4" fill="#215266" />
                <rect width="3" height="3" rx=".45" fill="currentColor" />
              </pattern>
            </defs>
            <XAxis dataKey="day" tickFormatter={(day) => (monthly ? String(Number(day.slice(8))) : axisDay(day))}
              {...(monthly && { ticks: monthTicks(range.from, range.to), interval: 0 })}
              tickLine={false} axisLine={{ stroke: "#2a454f" }} tickMargin={9} height={32}
              tick={{ fill: "#9ab9c5", fontSize: 12, fontFamily: "ui-monospace, monospace" }} />
            <Tooltip formatter={money} labelFormatter={(day) => weekday(String(day)) + (monthly ? `, ${axisDay(String(day))}` : "")} cursor={{ fill: "#75e7ff0b" }}
              itemStyle={{ color: "#9fedff" }}
              contentStyle={{ background: "#0d1821", border: "1px solid #354a56", borderRadius: 6 }} />
            <Bar dataKey="total" name="Spent" fill={`url(#${pixels})`} maxBarSize={48} isAnimationActive={false}
              shape={(bar) => <Rectangle {...bar} opacity={open && open.day !== bar.payload.day ? 0.35 : 1} />} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {open && (
        <DayDetails
          day={open.day}
          total={money(open.total)}
          items={dayDetails(props.records, open.day, group.currency, props.rates)}
          group={group}
          onClose={() => setChosen(null)}
        />
      )}
    </section>
  );
}

interface Probe {
  pointed: string | null;
  area: { x: number; width: number } | null;
}

// Tells the component around the chart which day is pointed at (for the Enter key) and where the bars are (for a click).
function ChartProbe({ target }: { target: RefObject<Probe> }) {
  const label = useActiveTooltipLabel();
  const area = usePlotArea();
  useEffect(() => {
    target.current = { pointed: label === undefined ? null : String(label), area: area ?? null };
  }, [label, area, target]);
  return null;
}

function DayDetails(props: { day: string; total: string; items: ReturnType<typeof dayDetails>; group: Group; onClose: () => void }) {
  const { nameOf, colorOf } = useCategories();
  const { day, items, group } = props;
  const title = `${weekday(day)}, ${axisDay(day)}`;
  return (
    <section className="mt-4 border-t border-line pt-4 text-white" aria-label={`Expenses, ${title}`} data-testid={`day-details-${group.currency}`}>
      <div className="flex items-center gap-3">
        <h3 className="flex-1 font-semibold">{title}</h3>
        <span className="font-semibold" data-testid="day-details-total">{props.total}</span>
        <button className="pill" aria-label="Close the day" onClick={props.onClose}>✕</button>
      </div>
      {!items.length && <p className="mt-2 text-sm text-muted">No expenses</p>}
      <ul className="mt-2 divide-y divide-line">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-2.5" data-testid="day-details-row">
            <span className="size-2 shrink-0 rounded-xs" style={{ background: colorOf(item.category) }} />
            <div className="min-w-0 flex-1">
              <p className="truncate">{nameOf(item.category)}</p>
              {item.note && <p className="text-sm break-words text-muted">{item.note}</p>}
            </div>
            <div className="text-right">
              <p className="font-semibold">{formatAmount(item.shown, group.currency)}</p>
              {item.currency !== group.currency && <p className="text-sm text-muted">{formatAmount(item.amount, item.currency)}</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
