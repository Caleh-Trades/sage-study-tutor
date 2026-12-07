"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  ACCENT_PALETTES,
  PALETTE_KEY,
  THEME_KEY,
  THEME_MODES,
  VOICE_ENABLED_KEY,
  parseVoiceEnabled,
  VOICE_SPEED_KEY,
  VOICE_SPEEDS,
  clampVoiceSpeed,
  normalizePalette,
  normalizeThemeMode,
  type AccentPalette,
  type ThemeMode,
  type VoiceSpeed,
} from "./theme-script";

export {
  ACCENT_PALETTES,
  THEME_MODES,
  VOICE_SPEEDS,
  clampVoiceSpeed,
  normalizePalette,
  normalizeThemeMode,
  type AccentPalette,
  type ThemeMode,
  type VoiceSpeed,
};

export function applyThemeToDom(mode: ThemeMode, palette: AccentPalette) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "dark" || (mode === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
  root.classList.toggle("theme-warm", mode === "sepia");
  root.dataset.palette = palette;
}

interface ThemeSnapshot {
  themeMode: ThemeMode;
  palette: AccentPalette;
}

interface VoiceSnapshot {
  voiceEnabled: boolean;
  voiceSpeed: VoiceSpeed;
}

const SERVER_THEME: ThemeSnapshot = { themeMode: "system", palette: "indigo" };
const SERVER_VOICE: VoiceSnapshot = { voiceEnabled: true, voiceSpeed: 1 };

let themeSnapshot: ThemeSnapshot | null = null;
let voiceSnapshot: VoiceSnapshot | null = null;
const themeListeners = new Set<() => void>();
const voiceListeners = new Set<() => void>();

function safeReadStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, val: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

function getThemeSnapshot(): ThemeSnapshot {
  if (typeof window === "undefined") return SERVER_THEME;
  if (!themeSnapshot) {
    themeSnapshot = {
      themeMode: normalizeThemeMode(safeReadStorage(THEME_KEY)),
      palette: normalizePalette(safeReadStorage(PALETTE_KEY)),
    };
  }
  return themeSnapshot;
}

function getVoiceSnapshot(): VoiceSnapshot {
  if (typeof window === "undefined") return SERVER_VOICE;
  if (!voiceSnapshot) {
    const rawEnabled = safeReadStorage(VOICE_ENABLED_KEY);
    voiceSnapshot = {
      voiceEnabled: parseVoiceEnabled(rawEnabled),
      voiceSpeed: clampVoiceSpeed(safeReadStorage(VOICE_SPEED_KEY)),
    };
  }
  return voiceSnapshot;
}

function subscribeTheme(cb: () => void): () => void {
  themeListeners.add(cb);
  return () => themeListeners.delete(cb);
}

function subscribeVoice(cb: () => void): () => void {
  voiceListeners.add(cb);
  return () => voiceListeners.delete(cb);
}

export function setThemeModePref(mode: ThemeMode) {
  const nextMode = normalizeThemeMode(mode);
  const current = getThemeSnapshot();
  themeSnapshot = { themeMode: nextMode, palette: current.palette };
  safeWriteStorage(THEME_KEY, nextMode);
  applyThemeToDom(nextMode, current.palette);
  for (const cb of themeListeners) cb();
}

export function setPalettePref(palette: AccentPalette) {
  const nextPalette = normalizePalette(palette);
  const current = getThemeSnapshot();
  themeSnapshot = { themeMode: current.themeMode, palette: nextPalette };
  safeWriteStorage(PALETTE_KEY, nextPalette);
  applyThemeToDom(current.themeMode, nextPalette);
  for (const cb of themeListeners) cb();
}

export function setVoiceEnabledPref(enabled: boolean) {
  const current = getVoiceSnapshot();
  voiceSnapshot = { voiceEnabled: enabled, voiceSpeed: current.voiceSpeed };
  safeWriteStorage(VOICE_ENABLED_KEY, String(enabled));
  for (const cb of voiceListeners) cb();
}

export function setVoiceSpeedPref(speed: VoiceSpeed) {
  const nextSpeed = clampVoiceSpeed(speed);
  const current = getVoiceSnapshot();
  voiceSnapshot = { voiceEnabled: current.voiceEnabled, voiceSpeed: nextSpeed };
  safeWriteStorage(VOICE_SPEED_KEY, String(nextSpeed));
  for (const cb of voiceListeners) cb();
}

export function useThemePreferences() {
  const { themeMode, palette } = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    () => SERVER_THEME,
  );

  useEffect(() => {
    applyThemeToDom(themeMode, palette);
    if (themeMode !== "system" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyThemeToDom("system", palette);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [themeMode, palette]);

  return {
    themeMode,
    palette,
    setThemeMode: setThemeModePref,
    setPalette: setPalettePref,
  };
}

export function useVoicePreferences() {
  const { voiceEnabled, voiceSpeed } = useSyncExternalStore(
    subscribeVoice,
    getVoiceSnapshot,
    () => SERVER_VOICE,
  );

  return {
    voiceEnabled,
    voiceSpeed,
    setVoiceEnabled: setVoiceEnabledPref,
    setVoiceSpeed: setVoiceSpeedPref,
  };
}
