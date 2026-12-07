"use client";

interface QuickActionsProps {
  disabled: boolean;
  onAction: (action: "[ACTION:SIMPLER]" | "[ACTION:EXAMPLE]" | "[ACTION:SKIP]") => void;
}

export function QuickActions({ disabled, onAction }: QuickActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 bg-zinc-50/70 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAction("[ACTION:SIMPLER]")}
        className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
      >
        ✨ Explain simpler
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAction("[ACTION:EXAMPLE]")}
        className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-700 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
      >
        💡 Give an example
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onAction("[ACTION:SKIP]")}
        className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-700 transition hover:border-amber-400 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
      >
        ⏭ Skip to next topic
      </button>
    </div>
  );
}
