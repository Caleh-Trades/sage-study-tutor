/**
 * Shared, persistent voice-over audio player.
 *
 * Mobile Safari (iPadOS / iOS) and most desktop browsers only allow
 * `audio.play()` when it happens inside a user gesture. Sage's replies arrive
 * seconds after the tap that triggered them, so a brand-new `new Audio()`
 * element would be blocked. Instead we keep ONE audio element for the whole
 * tab, "unlock" it the first time the student taps / types anywhere, and then
 * reuse it for every reply by swapping its `src`. Once unlocked, the browser
 * lets that element play asynchronously for the rest of the session.
 */

/** Tiny valid silent WAV used to prime / unlock the shared element. */
export const SILENT_WAV =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAAAA";

let sharedAudio: HTMLAudioElement | null = null;
let unlocked = false;
let unlocking = false;
let listenersInstalled = false;
const unlockSubscribers = new Set<() => void>();

export function isAudioUnlocked(): boolean {
  return unlocked;
}

export function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudio) {
    const audio = new Audio();
    audio.preload = "auto";
    audio.setAttribute("playsinline", "");
    audio.setAttribute("webkit-playsinline", "");
    audio.preservesPitch = true;
    sharedAudio = audio;
  }
  return sharedAudio;
}

function markUnlocked() {
  if (unlocked) return;
  unlocked = true;
  for (const fn of Array.from(unlockSubscribers)) {
    try {
      fn();
    } catch {
      // ignore subscriber failures
    }
  }
}

/**
 * Must be called synchronously inside a user-gesture handler. Safe to call
 * repeatedly; it is a no-op once the element is unlocked or currently busy.
 */
export function unlockAudio(): void {
  const audio = getSharedAudio();
  if (!audio || unlocked || unlocking) return;
  // Do not interrupt real playback that is already happening.
  if (!audio.paused && audio.src && audio.src !== SILENT_WAV) {
    markUnlocked();
    return;
  }
  unlocking = true;
  try {
    audio.muted = false;
    audio.src = SILENT_WAV;
    const p = audio.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        if (audio.src === SILENT_WAV) {
          audio.pause();
          audio.currentTime = 0;
        }
        unlocking = false;
        markUnlocked();
      }).catch(() => {
        unlocking = false;
      });
    } else {
      unlocking = false;
      markUnlocked();
    }
  } catch {
    unlocking = false;
  }

  // Also warm up speechSynthesis (used as a fallback) inside the gesture.
  try {
    if ("speechSynthesis" in window && !window.speechSynthesis.speaking) {
      const u = new SpeechSynthesisUtterance("");
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
  } catch {
    // ignore
  }
}

/** Run `fn` the next time (or right now if already) audio becomes unlocked. */
export function onAudioUnlocked(fn: () => void): () => void {
  unlockSubscribers.add(fn);
  return () => {
    unlockSubscribers.delete(fn);
  };
}

/**
 * Installs capture-phase listeners on the document so that ANY tap, click or
 * key press in the app unlocks the shared voice-over element.
 */
export function installAudioUnlockListeners(): void {
  if (typeof document === "undefined" || listenersInstalled) return;
  listenersInstalled = true;
  const handler = () => unlockAudio();
  const opts: AddEventListenerOptions = { capture: true, passive: true };
  for (const evt of ["pointerdown", "touchend", "click", "keydown"] as const) {
    document.addEventListener(evt, handler, opts);
  }
}

/** Returns IDs of assistant messages that should be auto-spoken. */
export function pickNewAssistantMessages<
  T extends { id: string; role: string },
>(messages: readonly T[], alreadyHandled: ReadonlySet<string>): T[] {
  return messages.filter(
    (m) => m.role === "assistant" && !alreadyHandled.has(m.id),
  );
}
