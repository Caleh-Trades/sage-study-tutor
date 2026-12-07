export type ThemeMode = "light" | "sepia" | "dark" | "system";
export type AccentPalette = "indigo" | "ocean" | "emerald" | "rose";

export const THEME_MODES: { value: ThemeMode; label: string; icon: string }[] = [
  { value: "light", label: "Light", icon: "☀️" },
  { value: "sepia", label: "Warm", icon: "📜" },
  { value: "dark", label: "Dark", icon: "🌙" },
  { value: "system", label: "Auto", icon: "💻" },
];

export const ACCENT_PALETTES: {
  value: AccentPalette;
  label: string;
  swatch: string;
}[] = [
  { value: "indigo", label: "Indigo", swatch: "#4f46e5" },
  { value: "ocean", label: "Ocean", swatch: "#0284c7" },
  { value: "emerald", label: "Emerald", swatch: "#059669" },
  { value: "rose", label: "Rose", swatch: "#e11d48" },
];

export const VOICE_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
export type VoiceSpeed = (typeof VOICE_SPEEDS)[number];

export const THEME_KEY = "sage:theme-mode";
export const PALETTE_KEY = "sage:palette";
export const VOICE_ENABLED_KEY = "sage:voice-enabled";

/** Voice-over is ON by default; only an explicit "false" turns it off. */
export function parseVoiceEnabled(raw: string | null | undefined): boolean {
  return raw !== "false";
}
export const VOICE_SPEED_KEY = "sage:voice-speed";

export function normalizeThemeMode(value: unknown): ThemeMode {
  if (
    value === "light" ||
    value === "sepia" ||
    value === "dark" ||
    value === "system"
  ) {
    return value;
  }
  return "system";
}

export function normalizePalette(value: unknown): AccentPalette {
  if (
    value === "indigo" ||
    value === "ocean" ||
    value === "emerald" ||
    value === "rose"
  ) {
    return value;
  }
  return "indigo";
}

export function clampVoiceSpeed(value: unknown): VoiceSpeed {
  if (value === null || value === undefined || value === "") return 1;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 1;
  let nearest: VoiceSpeed = VOICE_SPEEDS[1];
  let bestDist = Infinity;
  for (const speed of VOICE_SPEEDS) {
    const dist = Math.abs(num - speed);
    if (dist < bestDist) {
      bestDist = dist;
      nearest = speed;
    }
  }
  return nearest;
}

/**
 * Synchronous head script applied before hydration to eliminate any dark/light
 * or accent palette flash on initial page load.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=document.documentElement;var m=localStorage.getItem(${JSON.stringify(THEME_KEY)})||"system";var p=localStorage.getItem(${JSON.stringify(PALETTE_KEY)})||"indigo";var dark=m==="dark"||(m!=="light"&&m!=="sepia"&&window.matchMedia("(prefers-color-scheme: dark)").matches);d.classList.toggle("dark",dark);d.classList.toggle("theme-warm",m==="sepia");d.dataset.palette=p==="ocean"||p==="emerald"||p==="rose"?p:"indigo";}catch(e){}})();`;
