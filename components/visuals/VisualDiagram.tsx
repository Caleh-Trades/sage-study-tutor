"use client";

import type { VisualDiagram as VisualDiagramType } from "@/lib/ai/schemas";

const CYCLE_STEP_STYLES = [
  {
    card: "border-indigo-200 bg-indigo-50/60 dark:border-indigo-800/70 dark:bg-indigo-950/30",
    badge: "bg-indigo-600 text-white",
  },
  {
    card: "border-sky-200 bg-sky-50/60 dark:border-sky-800/70 dark:bg-sky-950/30",
    badge: "bg-sky-600 text-white",
  },
  {
    card: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/70 dark:bg-emerald-950/30",
    badge: "bg-emerald-600 text-white",
  },
  {
    card: "border-amber-200 bg-amber-50/60 dark:border-amber-800/70 dark:bg-amber-950/30",
    badge: "bg-amber-600 text-white",
  },
];

function CycleDiagram({ diagram }: { diagram: VisualDiagramType }) {
  const nodes = diagram.nodes;
  const edgeBetween = (fromId: string, toId: string, idx: number) =>
    diagram.edges.find((e) => e.from === fromId && e.to === toId)?.label ??
    diagram.edges[idx]?.label ??
    null;

  const lastNode = nodes[nodes.length - 1];
  const firstNode = nodes[0];
  const closingLabel =
    lastNode && firstNode
      ? diagram.edges.find(
          (e) => e.from === lastNode.id && e.to === firstNode.id,
        )?.label ?? null
      : null;

  return (
    <div className="flex flex-col items-stretch gap-1.5">
      <div className="mb-1 flex justify-center">
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
          ↻ Continuous Feedback Loop
        </span>
      </div>

      {nodes.map((node, i) => {
        const nextNode = nodes[i + 1];
        const edgeLabel = nextNode
          ? edgeBetween(node.id, nextNode.id, i)
          : null;
        const style = CYCLE_STEP_STYLES[i % CYCLE_STEP_STYLES.length];

        return (
          <div key={node.id} className="flex flex-col items-center">
            <div
              className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 ${style.card}`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${style.badge}`}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {node.label}
                </p>
                {node.detail && (
                  <p className="mt-0.5 break-words text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                    {node.detail}
                  </p>
                )}
              </div>
            </div>

            {nextNode && (
              <div className="my-1 flex flex-wrap items-center justify-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                <svg
                  width="14"
                  height="18"
                  viewBox="0 0 14 18"
                  aria-hidden
                  className="shrink-0"
                >
                  <path
                    d="M7 1 V14 M3 11 L7 16 L11 11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {edgeLabel && (
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                    {edgeLabel}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}

      {nodes.length >= 2 && (
        <div className="mt-1 flex justify-center">
          <span className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-dashed border-indigo-300 bg-indigo-50/70 px-3 py-1 text-[11px] font-medium text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
            <span>↩ Loops back to Step 1</span>
            {closingLabel && (
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-200">
                {closingLabel}
              </span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

function HierarchyDiagram({ diagram }: { diagram: VisualDiagramType }) {
  const incoming = new Set(diagram.edges.map((e) => e.to));
  const root =
    diagram.nodes.find((n) => !incoming.has(n.id)) ?? diagram.nodes[0];
  const children = diagram.nodes.filter((n) => n.id !== root.id);
  const edgeToChild = new Map(
    diagram.edges
      .filter((e) => e.from === root.id)
      .map((e) => [e.to, e.label]),
  );

  return (
    <div className="flex flex-col items-center gap-3 py-1">
      <div className="w-full max-w-xs rounded-xl border-2 border-indigo-500 bg-indigo-50 px-4 py-2.5 text-center dark:border-indigo-400 dark:bg-indigo-950/60">
        <p className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
          {root.label}
        </p>
        {root.detail && (
          <p className="mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-300">
            {root.detail}
          </p>
        )}
      </div>

      {children.length > 0 && (
        <>
          <div className="flex h-5 w-full max-w-md items-center justify-center">
            <div className="h-full w-0.5 bg-indigo-300 dark:bg-indigo-700" />
          </div>

          <div
            className={`grid w-full gap-2.5 ${
              children.length === 1
                ? "max-w-xs grid-cols-1"
                : children.length === 2
                  ? "grid-cols-1 sm:grid-cols-2"
                  : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3"
            }`}
          >
            {children.map((child, idx) => {
              const branchLabel = edgeToChild.get(child.id);
              const accent =
                idx % 3 === 0
                  ? "border-sky-300 bg-sky-50/70 dark:border-sky-800 dark:bg-sky-950/40"
                  : idx % 3 === 1
                    ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/40"
                    : "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/40";
              return (
                <div key={child.id} className="flex flex-col items-center">
                  {branchLabel && (
                    <span className="mb-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      ↓ {branchLabel}
                    </span>
                  )}
                  <div
                    className={`w-full flex-1 rounded-xl border px-3 py-2.5 text-center ${accent}`}
                  >
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {child.label}
                    </p>
                    {child.detail && (
                      <p className="mt-0.5 text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                        {child.detail}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function FlowDiagram({ diagram }: { diagram: VisualDiagramType }) {
  const nodes = diagram.nodes;
  const edgeBetween = (fromId: string, toId: string, idx: number) =>
    diagram.edges.find((e) => e.from === fromId && e.to === toId)?.label ??
    diagram.edges[idx]?.label ??
    null;

  return (
    <div className="flex flex-col items-stretch gap-1.5">
      {nodes.map((node, i) => {
        const nextNode = nodes[i + 1];
        const edgeLabel = nextNode
          ? edgeBetween(node.id, nextNode.id, i)
          : null;

        return (
          <div key={node.id} className="flex flex-col items-center">
            <div className="flex w-full items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3.5 py-2.5 dark:border-zinc-700 dark:bg-zinc-900/70">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {node.label}
                </p>
                {node.detail && (
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-600 dark:text-zinc-400">
                    {node.detail}
                  </p>
                )}
              </div>
            </div>

            {nextNode && (
              <div className="my-1 flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                <svg
                  width="14"
                  height="18"
                  viewBox="0 0 14 18"
                  aria-hidden
                  className="shrink-0"
                >
                  <path
                    d="M7 1 V14 M3 11 L7 16 L11 11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {edgeLabel && (
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                    {edgeLabel}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function VisualDiagram({ diagram }: { diagram: VisualDiagramType }) {
  const kindLabel =
    diagram.kind === "cycle"
      ? "Cycle Diagram"
      : diagram.kind === "hierarchy"
        ? "Concept Map"
        : "Process Flow";

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-indigo-200/80 bg-white shadow-xs dark:border-indigo-900/70 dark:bg-zinc-900/40">
      <div className="flex items-center gap-2 border-b border-indigo-100 bg-indigo-50/70 px-3.5 py-2 dark:border-indigo-900/60 dark:bg-indigo-950/40">
        <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
          {kindLabel}
        </span>
        <span className="text-xs font-semibold text-indigo-950 dark:text-indigo-100">
          {diagram.title}
        </span>
      </div>

      <div className="p-3.5">
        {diagram.kind === "cycle" ? (
          <CycleDiagram diagram={diagram} />
        ) : diagram.kind === "hierarchy" ? (
          <HierarchyDiagram diagram={diagram} />
        ) : (
          <FlowDiagram diagram={diagram} />
        )}
      </div>
    </div>
  );
}
