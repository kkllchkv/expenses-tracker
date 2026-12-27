import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { CURRENCY_CODES, type Currency } from "../../core/src/index.ts";
import { api, type Report } from "./api.ts";
import { formatAmount, periodRange, sumByDay, type Expense, type Rate } from "./logic.ts";
import { today } from "./today.ts";

const COLORS = ["#2fbf71", "#4c8dff", "#f5a524", "#e879f9", "#f87171", "#22d3ee", "#a3e635", "#a78bfa"];
const PERIODS = [["day", "Today"], ["week", "This week"], ["month", "This month"]] as const;

export function Home() {
  const [currency, setCurrency] = useState<Currency | "">("");
  const target = currency || undefined;
  const now = today();
  const range = periodRange("month", now);

  const useReport = (period: "day" | "week" | "month") =>
    useQuery({ queryKey: ["report", period, target, now], queryFn: () => api.report(period, target) });
  const reports = { day: useReport("day"), week: useReport("week"), month: useReport("month") };
  const records = useQuery({ queryKey: ["expenses", range], queryFn: () => api.list({ ...range, limit: 500 }) });

  const error = reports.day.error ?? reports.week.error ?? reports.month.error ?? records.error;
  const month = reports.month.data;

  return (
    <>
      <div className="mb-4 flex justify-end">
        <label>
          <span className="sr-only">Currency</span>
          <select className="pill select" value={currency} onChange={(e) => setCurrency(e.target.value as Currency | "")}>
            <option value="">Original</option>
            {CURRENCY_CODES.map((code) => <option key={code}>{code}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="error mb-4" role="alert">{error.message}</p>}

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {PERIODS.map(([period, title]) => (
          <Total key={period} id={period} title={title} report={reports[period].data} fallback={target ?? "VND"} />
        ))}
      </div>

      {month && records.data && (
        <>
          {month.groups.length === 0 && <p className="py-12 text-center font-bold">No expenses this month</p>}
          {month.groups.map((group) => (
            <Charts
              key={group.currency}
              group={group}
              records={records.data.items}
              rates={month.rates}
              converted={Boolean(month.currency)}
              month={now.slice(0, 7)}
            />
          ))}
          {month.rates.length > 0 && (
            <p className="text-sm text-muted" data-testid="rates">
              Today's rates:{" "}
              {month.rates.map((r) => `1 ${r.from} = ${Number(r.rate.toPrecision(4))} ${r.to}`).join(", ")}
            </p>
          )}
        </>
      )}
    </>
  );
}

function Total({ id, title, report, fallback }: { id: string; title: string; report?: Report; fallback: Currency }) {
  const groups = report?.groups.length ? report.groups : null;
  return (
    <section className="card" data-testid={`total-${id}`}>
      <h2 className="text-sm text-muted">{title}</h2>
      {!report && <p className="text-3xl font-bold">…</p>}
      {report && !groups && <p className="text-3xl font-bold">{formatAmount(0, fallback)}</p>}
      {groups?.map((group) => (
        <div key={group.currency} className="mb-1">
          <p className="text-3xl font-bold">{formatAmount(group.total, group.currency)}</p>
          {group.averagePerDay !== null && (
            <p className="text-sm text-muted">{formatAmount(group.averagePerDay, group.currency)} per day</p>
          )}
        </div>
      ))}
    </section>
  );
}

function Charts(props: {
  group: Report["groups"][number];
  records: Expense[];
  rates: Rate[];
  converted: boolean;
  month: string;
}) {
  const { group, month, rates } = props;
  const own = props.converted ? props.records : props.records.filter((r) => r.currency === group.currency);
  const days = sumByDay(own, month, group.currency, rates);
  const money = (value: unknown) => formatAmount(Number(value), group.currency);

  return (
    <div className="mb-4 grid gap-4 lg:grid-cols-2">
      <section className="card" data-testid={`chart-days-${group.currency}`}>
        <h2 className="mb-4 font-bold">By day, {group.currency}</h2>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days}>
            <XAxis dataKey="day" tickFormatter={(day) => String(Number(String(day).slice(8)))} stroke="#8b8f97" />
            <Tooltip formatter={money} cursor={{ fill: "#ffffff10" }} contentStyle={{ background: "#232529", border: 0 }} />
            <Bar dataKey="total" name="Spent" fill="#2fbf71" radius={4} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </section>
      <section className="card" data-testid={`chart-categories-${group.currency}`}>
        <h2 className="mb-4 font-bold">By category, {group.currency}</h2>
        <ResponsiveContainer width="100%" height={180}>
          <PieChart>
            <Pie data={group.categories} dataKey="total" nameKey="category" innerRadius={55} outerRadius={85} stroke="none" isAnimationActive={false}>
              {group.categories.map((item, i) => <Cell key={item.category} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip formatter={money} contentStyle={{ background: "#232529", border: 0 }} />
          </PieChart>
        </ResponsiveContainer>
        <ul className="mt-3 space-y-1">
          {group.categories.map((item, i) => (
            <li key={item.category} className="flex items-center gap-2" data-testid="category-row">
              <span className="size-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
              <span className="flex-1 truncate capitalize">{item.category}</span>
              <span className="text-muted">{item.share}%</span>
              <span className="font-semibold">{money(item.total)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
