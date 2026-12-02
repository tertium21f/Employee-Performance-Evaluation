'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface BarDatum {
  label: string;
  value: number;
  /** Text shown in the tooltip and the table under the chart. */
  display: string;
}

/**
 * Single-series bar chart (dataviz: one validated hue, no legend — the title names the series,
 * thin bars with 4px rounded data ends, recessive axes, hover tooltip, values repeated as a table).
 */
export function SimpleBarChart({
  data,
  valueName,
  max,
  testId,
}: {
  data: BarDatum[];
  valueName: string;
  max?: number;
  testId?: string;
}) {
  return (
    <div className="grid gap-3" data-testid={testId}>
      <div className="h-56 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              interval={0}
            />
            <YAxis
              domain={[0, max ?? 'auto']}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
              formatter={(_v, _n, item) => [(item.payload as BarDatum).display, valueName]}
              contentStyle={{
                background: 'var(--popover)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                color: 'var(--popover-foreground)',
                fontSize: 12,
              }}
              labelStyle={{ color: 'var(--popover-foreground)' }}
            />
            <Bar dataKey="value" fill="var(--chart-bar)" radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="w-full text-sm">
        <caption className="sr-only">{valueName}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.label} className="border-b last:border-b-0">
              <th scope="row" className="py-1 text-left font-normal text-muted-foreground">
                {d.label}
              </th>
              <td className="py-1 text-right tabular-nums">{d.display}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
