import { ArrowDown, ArrowUp, ChartColumn, ChartLine, ListFilter } from "lucide-react";
import { useState } from "react";
import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import type { Panel } from "./openui";

type Data = Extract<Panel, { kind: "Table" | "Chart" }>;

export function DataView({ data }: { data: Data }) {
  const [query, filter] = useState("");
  const [style, setStyle] = useState(data.kind === "Chart" ? data.style : "bar");
  const matches = (value: string | number) =>
    String(value).toLowerCase().includes(query.trim().toLowerCase());
  const points =
    data.kind === "Chart"
      ? data.points
          .map(([label, value], id) => ({ label, value, id }))
          .filter((point) => matches(point.label))
      : [];
  return (
    <>
      <div className="flex items-center gap-1 px-3 pb-2">
        <label className="relative mr-auto min-w-0">
          <ListFilter className="absolute left-2 top-2 size-3.5 text-muted-foreground" />
          <Input
            type="search"
            className="h-7 pl-7 text-xs md:text-xs"
            aria-label="Filter data"
            placeholder="Filter…"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        {data.kind === "Chart" && (
          <>
            <Button
              variant="workspace"
              size="icon-sm"
              aria-label="Bar chart"
              aria-pressed={style === "bar"}
              onClick={() => setStyle("bar")}
            >
              <ChartColumn />
            </Button>
            <Button
              variant="workspace"
              size="icon-sm"
              aria-label="Line chart"
              aria-pressed={style === "line"}
              onClick={() => setStyle("line")}
            >
              <ChartLine />
            </Button>
          </>
        )}
      </div>
      {data.kind === "Table" ? (
        <SortableTable
          columns={data.columns}
          rows={data.rows.map((row, id) => ({ row, id })).filter(({ row }) => row.some(matches))}
        />
      ) : points.length ? (
        <Plot points={points} style={style} />
      ) : (
        <p className="p-3 text-muted-foreground">No matches</p>
      )}
    </>
  );
}

const format = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 8 });
function Plot({
  points,
  style,
}: {
  points: { label: string; value: number; id: number }[];
  style: "bar" | "line";
}) {
  const values = points.map(({ value }) => value);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const y = (value: number) => ((high - value) / (high - low || 1)) * 100;
  const zero = y(0);
  const x = (i: number) => ((i + 0.5) * 100) / points.length;
  return (
    <div className="overflow-x-auto px-3 pb-3">
      <div className="relative flex h-52 pt-7" style={{ minWidth: points.length * 48 }}>
        <div className="pointer-events-none absolute inset-x-0 top-7 bottom-10 border-y border-dashed bg-muted/30">
          <div
            className="absolute w-full border-t border-foreground/35"
            style={{ top: zero + "%" }}
          />
          {style === "line" && (
            <svg
              aria-hidden="true"
              className="size-full text-workspace-focus"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                points={points.map(({ value }, i) => x(i) + "," + y(value)).join(" ")}
              />
            </svg>
          )}
        </div>
        {points.map(({ label, value, id }, index) => {
          const top = y(value);
          return (
            <button
              type="button"
              key={id}
              aria-label={label + ": " + value}
              className="group/point relative min-w-0 flex-1 rounded-sm hover:bg-workspace-focus/5 focus-visible:outline-workspace-focus"
            >
              <span className="absolute inset-x-0 top-0 bottom-10">
                {style === "line" ? (
                  <span
                    className="absolute left-1/2 size-2 -translate-1/2 rounded-full bg-workspace-focus ring-2 ring-card"
                    style={{ top: top + "%" }}
                  />
                ) : (
                  <span
                    className="absolute inset-x-[18%] mx-auto max-w-16 rounded-xs bg-workspace-focus/80 group-hover/point:bg-workspace-focus"
                    style={{ top: Math.min(zero, top) + "%", height: Math.abs(zero - top) + "%" }}
                  />
                )}
                <span
                  className="absolute inset-x-0 truncate text-xs font-medium tabular-nums"
                  style={{
                    top: top + "%",
                    transform: value < 0 ? "translateY(3px)" : "translateY(calc(-100% - 3px))",
                  }}
                >
                  {format.format(value)}
                </span>
              </span>
              <span className="absolute inset-x-1 bottom-0 truncate text-xs text-muted-foreground">
                {label}
              </span>
              <span
                className="absolute top-0 z-10 hidden w-max max-w-44 rounded-md bg-foreground px-2 py-1 text-xs text-background [overflow-wrap:anywhere] group-hover/point:block group-focus/point:block"
                style={index < points.length / 2 ? { left: 0 } : { right: 0 }}
              >
                {label} · {value}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
function SortableTable({
  columns,
  rows,
}: {
  columns: string[];
  rows: { id: number; row: (string | number)[] }[];
}) {
  const [sort, order] = useState<{ index: number; ascending: boolean }>();
  const sorted = !sort
    ? rows
    : rows.toSorted((a, b) => {
        const left = a.row[sort.index]!,
          right = b.row[sort.index]!;
        const diff =
          typeof left === "number" && typeof right === "number"
            ? left - right
            : collator.compare(String(left), String(right));
        return sort.ascending ? diff : -diff;
      });
  return (
    <div className="max-h-80 overflow-auto">
      <table className="w-full text-left text-xs tabular-nums">
        <thead className="sticky top-0 bg-muted">
          <tr>
            {columns.map((name, index) => {
              const direction =
                sort?.index === index ? (sort.ascending ? "ascending" : "descending") : "none";
              return (
                <th key={name} aria-sort={direction}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-1 px-3 py-2 hover:underline"
                    onClick={() => order({ index, ascending: direction !== "ascending" })}
                  >
                    {name}
                    {direction === "ascending" ? (
                      <ArrowUp className="size-3" />
                    ) : direction === "descending" ? (
                      <ArrowDown className="size-3" />
                    ) : null}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y">
          {sorted.map(({ row, id }) => (
            <tr key={id} className="hover:bg-muted/50">
              {row.map((cell, j) => (
                <td key={columns[j]} className="max-w-80 px-3 py-2 [overflow-wrap:anywhere]">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!sorted.length && <p className="p-3 text-muted-foreground">No matches</p>}
    </div>
  );
}
