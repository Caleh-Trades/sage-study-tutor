"use client";

import type { StudyTable as StudyTableType } from "@/lib/ai/schemas";

export function StudyTable({ table }: { table: StudyTableType }) {
  return (
    <div className="my-3 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50/80 px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900">
        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
          Table
        </span>
        <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
          {table.title}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-200 bg-indigo-50/70 dark:border-zinc-800 dark:bg-indigo-950/40">
              {table.columns.map((col, idx) => (
                <th
                  key={idx}
                  className="px-3.5 py-2 font-semibold text-indigo-950 dark:text-indigo-200"
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {table.rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className="even:bg-zinc-50/70 dark:even:bg-zinc-900/35"
              >
                {table.columns.map((_, cIdx) => (
                  <td
                    key={cIdx}
                    className={`px-3.5 py-2 align-top text-zinc-700 dark:text-zinc-300 ${
                      cIdx === 0 ? "font-medium text-zinc-900 dark:text-zinc-100" : ""
                    }`}
                  >
                    {row[cIdx] ?? "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
