import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AgentVisual } from "@domain/agent";
import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { Markdown } from "../messages/Markdown";
import { VisualFrame } from "@view/components/VisualFrame";
import { Artifact } from "./Artifact";
import { DataView } from "./DataViews";
import type { Panel } from "./openui";

type Visual = Exclude<Panel, { kind: "Actions" }> | ({ kind: "Visual" } & AgentVisual);
export function RichPanel({ panel, send }: { panel: Visual; send?: (answer: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  const [full, expand] = useState(false);
  const [error, failed] = useState(false);
  useEffect(() => {
    const element = ref.current!;
    const update = () => expand(document.fullscreenElement === element);
    element.addEventListener("fullscreenchange", update);
    return () => element.removeEventListener("fullscreenchange", update);
  }, []);
  return (
    <section
      ref={ref}
      aria-label={panel.title}
      className="mt-2 flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card [overflow-wrap:anywhere] [&:fullscreen]:overflow-auto [&:fullscreen]:rounded-none [&:fullscreen]:p-4"
    >
      <header className="flex items-center justify-between gap-2 p-3">
        <h3 className="font-semibold">{panel.title}</h3>
        {(panel.kind === "Slides" || panel.kind === "Artifact" || panel.kind === "Visual") && (
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={full ? "Exit full screen" : "Full screen"}
            onClick={async () => {
              try {
                if (full) await document.exitFullscreen();
                else await ref.current!.requestFullscreen();
              } catch {
                failed(true);
              }
            }}
          >
            {full ? <Minimize2 /> : <Maximize2 />}
          </Button>
        )}
      </header>
      {error && (
        <p role="alert" className="px-3 pb-2 text-xs">
          Full screen is unavailable. Expand the chat for more room.
        </p>
      )}
      <PanelContent panel={panel} full={full} send={send} />
    </section>
  );
}

function PanelContent({
  panel,
  full,
  send,
}: {
  panel: Visual;
  full: boolean;
  send?: (answer: string) => void;
}) {
  switch (panel.kind) {
    case "Artifact":
      return <Artifact html={panel.html} />;
    case "Visual":
      return (
        <VisualFrame
          html={panel.html}
          title={panel.title}
          height={full ? undefined : panel.height}
        />
      );
    case "Table":
    case "Chart":
      return <DataView data={panel} />;
    case "Slides":
      return <Slides slides={panel.slides} full={full} />;
    case "Form":
      return <AnswerForm fields={panel.fields} send={send} />;
    case "Timeline":
      return (
        <ol className="mx-5 mb-4 border-l">
          {panel.events.map(([when, description], i) => (
            // oxlint-disable-next-line react/no-array-index-key -- Events are fixed and dates can repeat.
            <li key={i} className="relative pb-4 pl-4 last:pb-0">
              <span className="absolute -left-1 top-1.5 size-2 rounded-full bg-workspace-focus ring-4 ring-card" />
              <p className="text-xs font-semibold tabular-nums text-workspace-focus">{when}</p>
              <p>{description}</p>
            </li>
          ))}
        </ol>
      );
    case "Diagram":
      return (
        <div className="flex items-start gap-3 overflow-x-auto px-3 pb-3">
          {panel.paths.map((path, i) => (
            // oxlint-disable-next-line react/no-array-index-key -- Paths never reorder.
            <ol key={i} className="flex min-w-28 flex-1 flex-col gap-1 text-center text-xs">
              {path.map((node, j) => (
                // oxlint-disable-next-line react/no-array-index-key -- A path can revisit a node.
                <li key={j}>
                  {j > 0 && <ArrowDown className="mx-auto mb-1 size-4 text-muted-foreground" />}
                  <span className="block rounded-md border bg-muted px-2 py-2 font-medium">
                    {node}
                  </span>
                </li>
              ))}
            </ol>
          ))}
        </div>
      );
  }
}

function Slides({ slides, full }: { slides: [string, string][]; full: boolean }) {
  const [page, show] = useState(0);
  const [heading, body] = slides[page]!;
  return (
    <div
      className="flex min-h-0 flex-auto flex-col focus-visible:outline-workspace-focus"
      tabIndex={0}
      role="group"
      aria-label="Slides"
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          event.stopPropagation();
          show(
            Math.max(0, Math.min(slides.length - 1, page + (event.key === "ArrowRight" ? 1 : -1))),
          );
        }
      }}
    >
      <div
        className={
          full
            ? "flex-1 overflow-auto px-[10vw] py-[8vh] [&_.markdown]:text-2xl"
            : "min-h-48 bg-muted/60 p-4"
        }
      >
        <div aria-live="polite">
          <h4 className={full ? "mb-8 text-5xl font-semibold" : "mb-3 text-lg font-semibold"}>
            {heading}
          </h4>
          <Markdown text={body} />
        </div>
      </div>
      <div className="h-0.5 bg-muted">
        <div
          className="h-full bg-workspace-focus"
          style={{ width: ((page + 1) * 100) / slides.length + "%" }}
        />
      </div>
      <div className="flex items-center justify-center gap-3 p-1">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Previous slide"
          disabled={!page}
          onClick={() => show(page - 1)}
        >
          <ChevronLeft />
        </Button>
        <span className="text-xs tabular-nums">
          {page + 1} / {slides.length}
        </span>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Next slide"
          disabled={page === slides.length - 1}
          onClick={() => show(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

function AnswerForm({
  fields,
  send,
}: {
  fields: Extract<Panel, { kind: "Form" }>["fields"];
  send?: (answer: string) => void;
}) {
  return (
    <form
      className="space-y-3 px-3 pb-3"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        send?.(
          fields
            .map(([label, type], index) => {
              const value = values.get(String(index));
              return (
                label + ": " + (type === "check" ? (value ? "Yes" : "No") : String(value).trim())
              );
            })
            .join("\n"),
        );
      }}
    >
      {fields.map(([label, type], index) => (
        // oxlint-disable-next-line react/no-array-index-key -- Positions identify fields in this immutable form.
        <label key={index} className="flex flex-wrap items-center gap-1.5 text-sm">
          {type === "check" && (
            <input type="checkbox" className="accent-workspace-focus" name={String(index)} />
          )}
          {label}
          {type === "text" && <Input required pattern=".*\S.*" name={String(index)} />}
          {Array.isArray(type) && (
            <select
              required
              defaultValue=""
              name={String(index)}
              className="h-9 w-full rounded-md border bg-card px-2"
            >
              <option disabled value="">
                Choose…
              </option>
              {type.map((choice) => (
                <option key={choice}>{choice}</option>
              ))}
            </select>
          )}
        </label>
      ))}
      <Button type="submit" size="sm" disabled={!send}>
        Send to agent
        <ArrowUp />
      </Button>
    </form>
  );
}
