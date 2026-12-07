"use client";

import {
  ACCENT_PALETTES,
  THEME_MODES,
  useThemePreferences,
} from "@/lib/preferences";

export function ThemeControls({ compact = false }: { compact?: boolean }) {
  const { themeMode, palette, setThemeMode, setPalette } =
    useThemePreferences();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Color theme"
        className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100/90 p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {THEME_MODES.map((m) => {
          const active = themeMode === m.value;
          return (
            <button
              key={m.value}
              type="button"
              onClick={() => setThemeMode(m.value)}
              aria-pressed={active}
              title={`${m.label} mode`}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition ${
                active
                  ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              <span aria-hidden>{m.icon}</span>
              <span className={compact ? "hidden sm:inline" : ""}>{m.label}</span>
            </button>
          );
        })}
      </div>

      <div
        role="group"
        aria-label="Accent color palette"
        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white/90 px-2 py-1 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {ACCENT_PALETTES.map((p) => {
          const active = palette === p.value;
          return (
            <button
              key={p.value}
              type="button"
              onClick={() => setPalette(p.value)}
              aria-label={`${p.label} palette`}
              aria-pressed={active}
              title={`${p.label} accent`}
              className={`h-4 w-4 rounded-full transition-transform ${
                active
                  ? "scale-110 ring-2 ring-zinc-900 ring-offset-1 dark:ring-white dark:ring-offset-zinc-900"
                  : "opacity-80 hover:scale-105 hover:opacity-100"
              }`}
              style={{ backgroundColor: p.swatch }}
            />
          );
        })}
      </div>
    </div>
  );
}
