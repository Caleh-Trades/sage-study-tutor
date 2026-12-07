"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TutorVisualCard } from "@/components/visuals/TutorVisualCard";
import { TutorVisualSchema } from "@/lib/ai/schemas";
import {
  getSharedAudio,
  installAudioUnlockListeners,
  onAudioUnlocked,
  pickNewAssistantMessages,
  unlockAudio,
} from "@/lib/audio-player";
import { loadCachedSession } from "@/lib/client-cache";
import type { LessonMessageRecord, LessonPhase } from "@/lib/lesson/state-machine";
import {
  VOICE_SPEEDS,
  type VoiceSpeed,
  useVoicePreferences,
} from "@/lib/preferences";
import { useLessonStore } from "@/store/lessonStore";
import { QuickActions } from "./QuickActions";

interface TutorChatProps {
  documentId: string;
  sessionId: string;
  initialMessages: LessonMessageRecord[];
  phase: LessonPhase;
}

const ACTION_LABELS: Record<string, string> = {
  "[ACTION:START]": "👋 Started lesson",
  "[ACTION:SIMPLER]": "✨ Explain simpler",
  "[ACTION:EXAMPLE]": "💡 Give an example",
  "[ACTION:SKIP]": "⏭ Skipped to next concept",
};

function BoldInline({ text }: { text: string }) {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <span className="whitespace-pre-wrap">
      {segments.map((seg, idx) =>
        seg.startsWith("**") && seg.endsWith("**") && seg.length > 4 ? (
          <strong key={idx} className="font-semibold">
            {seg.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={idx}>{seg}</Fragment>
        ),
      )}
    </span>
  );
}

/** Render explanation text and pull any trailing Quick check question into a callout. */
function FormattedTutorText({ text }: { text: string }) {
  const match = /(?:^|\n)Quick check:\s*([\s\S]+)$/i.exec(text);
  if (!match || match.index === undefined) {
    return <BoldInline text={text.trim()} />;
  }

  const body = text.slice(0, match.index).trim();
  const question = match[1].trim();

  return (
    <div className="space-y-2.5">
      {body && (
        <div className="leading-relaxed">
          <BoldInline text={body} />
        </div>
      )}
      {question && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/75 px-3 py-2 text-indigo-950 dark:border-indigo-800/70 dark:bg-indigo-950/45 dark:text-indigo-100">
          <span className="mr-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
            Quick check:
          </span>
          <BoldInline text={question} />
        </div>
      )}
    </div>
  );
}

interface VisualToolPart {
  type: "tool-show_visual";
  state?: string;
  input?: unknown;
}

type VisiblePart =
  | { kind: "text"; text: string }
  | { kind: "visual"; part: VisualToolPart };

function isShowVisualPart(p: unknown): p is VisualToolPart {
  return (
    typeof p === "object" &&
    p !== null &&
    (p as { type?: string }).type === "tool-show_visual"
  );
}

function extractVisibleParts(
  parts: LessonMessageRecord["parts"],
  isAssistant: boolean,
  isBusy: boolean,
): VisiblePart[] {
  const toVisible = (subset: LessonMessageRecord["parts"]): VisiblePart[] => {
    const out: VisiblePart[] = [];
    for (const p of subset) {
      if (p.type === "text" && p.text.trim()) {
        out.push({ kind: "text", text: p.text });
      } else if (isShowVisualPart(p)) {
        out.push({ kind: "visual", part: p });
      }
    }
    return out;
  };

  if (!isAssistant) return toVisible(parts);

  let lastStateToolIdx = -1;
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i].type;
    if (t === "tool-record_answer" || t === "tool-advance_concept") {
      lastStateToolIdx = i;
    }
  }

  if (lastStateToolIdx >= 0) {
    const after = toVisible(parts.slice(lastStateToolIdx + 1));
    if (after.length > 0 || isBusy) {
      return after;
    }
  }

  return toVisible(parts);
}

function formatErrorMessage(err: Error | undefined): string {
  if (!err?.message) return "Something went wrong. Please try sending again.";
  const raw = err.message.trim();
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      // fall back to raw message
    }
  }
  return raw;
}

export function TutorChat({
  documentId,
  sessionId,
  initialMessages,
  phase,
}: TutorChatProps) {
  const updateLessonState = useLessonStore((s) => s.updateLessonState);
  const [input, setInput] = useState("");
  const { voiceEnabled, voiceSpeed, setVoiceEnabled, setVoiceSpeed } =
    useVoicePreferences();
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null,
  );
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);

  const [needsTapForVoice, setNeedsTapForVoice] = useState(false);

  const startedRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  // Messages that already existed when the page loaded are never auto-spoken.
  const autoSpokenIdsRef = useRef<Set<string>>(
    new Set(initialMessages.map((m) => m.id)),
  );
  const pendingAutoplayRef = useRef<{ id: string; text: string } | null>(null);
  const playTokenRef = useRef(0);
  const speakAbortRef = useRef<AbortController | null>(null);
  const voiceEnabledRef = useRef(voiceEnabled);
  const voiceSpeedRef = useRef<VoiceSpeed>(voiceSpeed);

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  useEffect(() => {
    voiceSpeedRef.current = voiceSpeed;
    if (audioRef.current) {
      audioRef.current.defaultPlaybackRate = voiceSpeed;
      audioRef.current.playbackRate = voiceSpeed;
    }
  }, [voiceSpeed]);

  const stopSpeaking = useCallback(() => {
    playTokenRef.current += 1;
    speakAbortRef.current?.abort();
    speakAbortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      try {
        audioRef.current.currentTime = 0;
      } catch {
        // some browsers throw if no media is loaded
      }
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
    setLoadingAudioId(null);
  }, []);

  const handleSpeedChange = useCallback(
    (nextSpeed: VoiceSpeed) => {
      voiceSpeedRef.current = nextSpeed;
      setVoiceSpeed(nextSpeed);
      if (audioRef.current) {
        audioRef.current.defaultPlaybackRate = nextSpeed;
        audioRef.current.playbackRate = nextSpeed;
      }
    },
    [setVoiceSpeed],
  );

  const speakMessage = useCallback(
    async (messageId: string, rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      stopSpeaking();
      setLoadingAudioId(messageId);

      const fallbackBrowserSpeech = () => {
        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          setLoadingAudioId(null);
          setSpeakingMessageId(null);
          return;
        }
        try {
          const clean = text.replace(/\*\*/g, "").replace(/_{3,}/g, "blank");
          const utter = new SpeechSynthesisUtterance(clean);
          utter.rate = voiceSpeedRef.current;
          utter.onstart = () => {
            setLoadingAudioId(null);
            setSpeakingMessageId(messageId);
          };
          utter.onend = () => setSpeakingMessageId(null);
          utter.onerror = () => {
            setLoadingAudioId(null);
            setSpeakingMessageId(null);
          };
          window.speechSynthesis.speak(utter);
        } catch {
          setLoadingAudioId(null);
          setSpeakingMessageId(null);
        }
      };

      const token = playTokenRef.current;
      try {
        let blobUrl = audioCacheRef.current.get(messageId);
        if (!blobUrl) {
          const ctrl = new AbortController();
          speakAbortRef.current = ctrl;
          const res = await fetch("/api/tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, voice: "nova" }),
            signal: ctrl.signal,
          });
          if (!res.ok) throw new Error("TTS failed");
          const blob = await res.blob();
          blobUrl = URL.createObjectURL(blob);
          audioCacheRef.current.set(messageId, blobUrl);
        }
        if (token !== playTokenRef.current) return; // stopped / superseded

        // Reuse the single, gesture-unlocked element so autoplay is allowed.
        const audio = getSharedAudio() ?? new Audio();
        audio.pause();
        audio.onplay = () => {
          audio.playbackRate = voiceSpeedRef.current;
        };
        audio.onended = () => {
          if (token !== playTokenRef.current) return;
          setSpeakingMessageId(null);
          if (audioRef.current === audio) audioRef.current = null;
        };
        audio.onerror = () => {
          if (token !== playTokenRef.current) return;
          setSpeakingMessageId(null);
          if (audioRef.current === audio) audioRef.current = null;
        };
        audio.src = blobUrl;
        audio.preservesPitch = true;
        audio.defaultPlaybackRate = voiceSpeedRef.current;
        audio.playbackRate = voiceSpeedRef.current;
        audioRef.current = audio;

        setLoadingAudioId(null);
        setSpeakingMessageId(messageId);
        await audio.play();
        if (token === playTokenRef.current) {
          pendingAutoplayRef.current = null;
          setNeedsTapForVoice(false);
        }
      } catch (e) {
        if (token !== playTokenRef.current) return;
        if ((e as { name?: string })?.name === "AbortError") {
          setLoadingAudioId(null);
          return;
        }
        if ((e as { name?: string })?.name === "NotAllowedError") {
          // Browser hasn't seen a tap yet in this tab: queue it and play on
          // the student's very first tap / key press.
          audioRef.current = null;
          pendingAutoplayRef.current = { id: messageId, text };
          setLoadingAudioId(null);
          setSpeakingMessageId(null);
          setNeedsTapForVoice(true);
          return;
        }
        fallbackBrowserSpeech();
      }
    },
    [stopSpeaking],
  );

  // As soon as audio gets unlocked by a tap, play any queued reply.
  useEffect(() => {
    installAudioUnlockListeners();
    return onAudioUnlocked(() => {
      const pending = pendingAutoplayRef.current;
      if (pending && voiceEnabledRef.current) {
        pendingAutoplayRef.current = null;
        void speakMessage(pending.id, pending.text);
      }
    });
  }, [speakMessage]);

  const playPendingNow = useCallback(() => {
    unlockAudio();
    const pending = pendingAutoplayRef.current;
    setNeedsTapForVoice(false);
    if (pending) {
      pendingAutoplayRef.current = null;
      void speakMessage(pending.id, pending.text);
    }
  }, [speakMessage]);

  /** Speak a freshly generated Sage reply exactly once (voice-over default). */
  const autoSpeak = useCallback(
    (message: LessonMessageRecord) => {
      if (message.role !== "assistant") return;
      if (autoSpokenIdsRef.current.has(message.id)) return;
      const textOnly = extractVisibleParts(message.parts, true, false)
        .filter((p): p is { kind: "text"; text: string } => p.kind === "text")
        .map((p) => p.text)
        .join("\n\n")
        .trim();
      if (!textOnly) return;
      autoSpokenIdsRef.current.add(message.id);
      if (!voiceEnabledRef.current) return;
      void speakMessage(message.id, textOnly);
    },
    [speakMessage],
  );

  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      stopSpeaking();
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, [stopSpeaking]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/lesson/chat",
        prepareSendMessagesRequest({ messages: outgoing }) {
          const store = useLessonStore.getState();
          const cached = loadCachedSession(sessionId, documentId);
          const sessionBackup =
            store.sessionId === sessionId && store.notes
              ? {
                  id: sessionId,
                  documentId,
                  notes: store.notes,
                  cursor: store.cursor,
                  phase: store.phase,
                  conceptStatus: store.conceptStatus,
                }
              : cached
                ? {
                    id: sessionId,
                    documentId,
                    notes: cached.notesSnapshot,
                    cursor: cached.cursor,
                    phase: cached.phase,
                    conceptStatus: cached.conceptStatus,
                  }
                : undefined;

          return {
            body: {
              sessionId,
              messages: outgoing,
              sessionBackup,
            },
          };
        },
      }),
    [sessionId, documentId],
  );

  const { messages, sendMessage, status, error, clearError } =
    useChat<LessonMessageRecord>({
      id: sessionId,
      messages: initialMessages,
      transport,
      onFinish: ({ message, isAbort, isDisconnect, isError }) => {
        fetch(`/api/lesson/session?sessionId=${encodeURIComponent(sessionId)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.session) {
              updateLessonState({
                cursor: data.session.cursor,
                phase: data.session.phase,
                conceptStatus: data.session.conceptStatus,
              });
            }
          })
          .catch(() => {});

        if (!isAbort && !isDisconnect && !isError) {
          autoSpeak(message);
        }
      },
    });

  // Safety net: if onFinish was skipped, speak the newest reply once the
  // stream settles.
  useEffect(() => {
    if (status !== "ready") return;
    const last = messages[messages.length - 1];
    if (!last) return;
    const fresh = pickNewAssistantMessages([last], autoSpokenIdsRef.current);
    if (fresh.length === 0) return;
    queueMicrotask(() => autoSpeak(fresh[0]));
  }, [status, messages, autoSpeak]);

  // Auto-start the lesson once when opening a fresh session.
  useEffect(() => {
    if (initialMessages.length === 0 && !startedRef.current) {
      startedRef.current = true;
      void sendMessage({ text: "[ACTION:START]" });
    }
  }, [initialMessages.length, sendMessage]);

  // Keep Zustand store synchronized with metadata attached by the server.
  useEffect(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const state = messages[i]?.metadata?.lessonState;
      if (state) {
        updateLessonState(state);
        break;
      }
    }
  }, [messages, updateLessonState]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  const isBusy = status === "submitted" || status === "streaming";

  function handleSendText(text: string) {
    if (!text.trim() || isBusy) return;
    if (error) clearError();
    stopSpeaking();
    unlockAudio();
    void sendMessage({ text: text.trim() });
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-sm font-semibold text-white">
            S
          </div>
          <div>
            <p className="text-sm font-semibold">Sage</p>
            <p className="text-xs text-zinc-500">
              {isBusy
                ? "Thinking…"
                : phase === "complete"
                  ? "Session complete"
                  : "1-on-1 AI Tutor"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {speakingMessageId && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              ⏹ Stop
            </button>
          )}
          <div
            role="group"
            aria-label="Voice-over speed"
            className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-100/90 p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
          >
            {VOICE_SPEEDS.map((speed) => {
              const active = voiceSpeed === speed;
              return (
                <button
                  key={speed}
                  type="button"
                  onClick={() => handleSpeedChange(speed)}
                  aria-pressed={active}
                  title={`Playback speed ${speed}×`}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? "bg-white text-indigo-700 shadow-xs dark:bg-zinc-800 dark:text-indigo-300"
                      : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {speed}×
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !voiceEnabled;
              voiceEnabledRef.current = next;
              if (next) unlockAudio();
              if (!next) {
                stopSpeaking();
                pendingAutoplayRef.current = null;
                setNeedsTapForVoice(false);
              }
              setVoiceEnabled(next);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              voiceEnabled
                ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
            }`}
          >
            {voiceEnabled ? "🔊 Voice-over: On" : "🔇 Voice-over: Off"}
          </button>
        </div>
      </div>

      {needsTapForVoice && voiceEnabled && (
        <button
          type="button"
          onClick={playPendingNow}
          className="mx-4 mt-3 flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
        >
          🔊 Tap here (or anywhere) to hear Sage — voice-over will play automatically after this
        </button>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.map((m, idx) => {
          const isLastStreaming = isBusy && idx === messages.length - 1;
          const visibleParts = extractVisibleParts(
            m.parts,
            m.role === "assistant",
            isLastStreaming,
          );
          const plainText = visibleParts
            .filter((p): p is { kind: "text"; text: string } => p.kind === "text")
            .map((p) => p.text)
            .join("\n\n")
            .trim();

          if (m.role === "user") {
            const actionLabel = ACTION_LABELS[plainText];
            if (actionLabel) {
              return (
                <div key={m.id} className="flex justify-end">
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {actionLabel}
                  </span>
                </div>
              );
            }
            return (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2.5 text-sm leading-relaxed text-white">
                  <BoldInline text={plainText} />
                </div>
              </div>
            );
          }

          if (visibleParts.length === 0 && isLastStreaming) {
            return (
              <div key={m.id} className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm bg-zinc-100 px-4 py-2.5 text-sm text-zinc-500 dark:bg-zinc-900">
                  Sage is preparing your next step…
                </div>
              </div>
            );
          }

          if (visibleParts.length === 0) return null;

          const isSpeakingThis = speakingMessageId === m.id;
          const isLoadingThis = loadingAudioId === m.id;

          return (
            <div key={m.id} className="flex flex-col items-start gap-1">
              <div className="w-full max-w-[92%] space-y-2 rounded-2xl rounded-bl-sm bg-zinc-100 px-4 py-3 text-sm text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">
                {visibleParts.map((vp, pIdx) => {
                  if (vp.kind === "text") {
                    return <FormattedTutorText key={pIdx} text={vp.text} />;
                  }
                  const toolState = vp.part.state;
                  if (toolState === "input-streaming") {
                    return (
                      <div
                        key={pIdx}
                        className="rounded-xl border border-indigo-200 bg-white/80 px-3 py-2 text-xs text-indigo-700 dark:border-indigo-900 dark:bg-zinc-950/60 dark:text-indigo-300"
                      >
                        ✏️ Sage is drawing a visual…
                      </div>
                    );
                  }
                  const parsed = TutorVisualSchema.safeParse(vp.part.input);
                  if (!parsed.success) return null;
                  return <TutorVisualCard key={pIdx} visual={parsed.data} />;
                })}

                {!isLastStreaming && plainText && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        isSpeakingThis
                          ? stopSpeaking()
                          : void speakMessage(m.id, plainText)
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-zinc-600 transition hover:border-indigo-300 hover:text-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      {isLoadingThis
                        ? "⏳ Loading audio…"
                        : isSpeakingThis
                          ? "⏹ Stop"
                          : "🔊 Listen"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {status === "submitted" && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-sm bg-zinc-100 px-4 py-2.5 text-sm text-zinc-500 dark:bg-zinc-900">
              Sage is typing…
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300"
          >
            {formatErrorMessage(error)}
          </div>
        )}

        {phase === "complete" && !isBusy && (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
            <p className="font-semibold text-indigo-950 dark:text-indigo-100">
              All concepts covered!
            </p>
            <p className="mt-1 text-sm text-indigo-800 dark:text-indigo-300">
              Your personalized homework will reinforce the topics from today&apos;s
              lesson—with extra practice where you struggled.
            </p>
            <Link
              href={`/documents/${documentId}/homework?sessionId=${sessionId}`}
              className="mt-3 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Start Personalized Homework →
            </Link>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <QuickActions
        disabled={isBusy || phase === "complete"}
        onAction={(action) => handleSendText(action)}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim() || isBusy) return;
          const text = input;
          setInput("");
          handleSendText(text);
        }}
        className="flex items-center gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isBusy}
          placeholder={
            phase === "complete"
              ? "Lesson complete — ask a wrap-up question or start homework"
              : "Answer Sage's question or ask for clarification…"
          }
          className="flex-1 rounded-xl border border-zinc-300 bg-transparent px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-zinc-700"
        />
        <button
          type="submit"
          disabled={isBusy || !input.trim()}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
