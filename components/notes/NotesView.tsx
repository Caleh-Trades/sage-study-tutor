"use client";

import { useEffect, useRef, useState } from "react";
import { StudyTable } from "@/components/visuals/StudyTable";
import { VisualDiagram } from "@/components/visuals/VisualDiagram";
import type { Concept, Notes } from "@/lib/ai/schemas";
import type { ConceptProgress } from "@/lib/lesson/state-machine";

interface NotesViewProps {
  notes: Notes;
  documentId?: string;
  version?: number;
  editable?: boolean;
  onSaveNotes?: (updated: Notes) => Promise<void>;
  activeConceptId?: string;
  conceptStatus?: Record<string, ConceptProgress>;
  onSelectConcept?: (id: string) => void;
}

const difficultyColors: Record<Concept["difficulty"], string> = {
  intro:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  core: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  advanced:
    "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800",
};

function StatusBadge({ progress }: { progress?: ConceptProgress }) {
  if (!progress || progress.status === "pending") return null;
  if (progress.status === "mastered") {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
        ✓ Mastered
      </span>
    );
  }
  if (progress.status === "struggled") {
    return (
      <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
        ⚠ Needs review
      </span>
    );
  }
  if (progress.status === "skipped") {
    return (
      <span className="inline-flex items-center rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
        ⏭ Skipped
      </span>
    );
  }
  return null;
}

export function NotesView({
  notes,
  documentId,
  version = 1,
  editable = false,
  onSaveNotes,
  activeConceptId,
  conceptStatus,
  onSelectConcept,
}: NotesViewProps) {
  const [viewMode, setViewMode] = useState<"document" | "pdf">("document");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTerm, setDraftTerm] = useState("");
  const [draftDef, setDraftDef] = useState("");
  const [draftPoints, setDraftPoints] = useState("");
  const [draftFormula, setDraftFormula] = useState("");
  const [draftIntuition, setDraftIntuition] = useState("");
  const [draftExample, setDraftExample] = useState("");
  const [draftDifficulty, setDraftDifficulty] =
    useState<Concept["difficulty"]>("core");
  const [saving, setSaving] = useState(false);

  const activeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (viewMode === "document" && activeConceptId && activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [activeConceptId, viewMode]);

  const pdfVersionRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  async function handleOpenPdfView() {
    setViewMode("pdf");
    if (pdfBlobUrl && pdfVersionRef.current === version) return;

    setPdfLoading(true);
    setPdfError(null);
    try {
      const res = await fetch("/api/notes/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes, filename: notes.title }),
      });
      if (!res.ok) throw new Error("Failed to render study notes PDF.");
      const blob = await res.blob();
      const createdUrl = URL.createObjectURL(blob);
      pdfVersionRef.current = version;
      setPdfBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return createdUrl;
      });
    } catch (e) {
      setPdfError(
        e instanceof Error ? e.message : "Could not generate PDF preview.",
      );
    } finally {
      setPdfLoading(false);
    }
  }

  async function handleDownloadPdf() {
    setDownloadingPdf(true);
    try {
      let url = pdfBlobUrl;
      if (!url) {
        const res = await fetch("/api/notes/pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes, filename: notes.title, download: true }),
        });
        if (!res.ok) throw new Error("Failed to download PDF.");
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        setPdfBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      }
      const slug =
        notes.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "study-notes";
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloadingPdf(false);
    }
  }

  function startEdit(concept: Concept) {
    setEditingId(concept.id);
    setDraftTerm(concept.term);
    setDraftDef(concept.definition);
    setDraftPoints(concept.keyPoints.join("\n"));
    setDraftFormula(concept.formula ?? "");
    setDraftIntuition(concept.intuition ?? "");
    setDraftExample(concept.example ?? "");
    setDraftDifficulty(concept.difficulty);
  }

  async function saveEdit(sectionId: string, conceptId: string) {
    if (!onSaveNotes) return;
    const cleanedPoints = draftPoints
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (!draftTerm.trim() || !draftDef.trim() || cleanedPoints.length === 0) {
      return;
    }
    setSaving(true);
    try {
      const updated: Notes = {
        ...notes,
        sections: notes.sections.map((section) =>
          section.id !== sectionId
            ? section
            : {
                ...section,
                concepts: section.concepts.map((c) =>
                  c.id !== conceptId
                    ? c
                    : {
                        ...c,
                        term: draftTerm.trim(),
                        definition: draftDef.trim(),
                        keyPoints: cleanedPoints,
                        formula: draftFormula.trim() || null,
                        intuition: draftIntuition.trim() || null,
                        example: draftExample.trim() || null,
                        difficulty: draftDifficulty,
                      },
                ),
              },
        ),
      };
      await onSaveNotes(updated);
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  }

  const showToolbar = Boolean(documentId) || notes.sections.length > 0;

  return (
    <div className="space-y-4">
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setViewMode("document")}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                viewMode === "document"
                  ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              📄 Visual Guide
            </button>
            <button
              type="button"
              onClick={() => void handleOpenPdfView()}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                viewMode === "pdf"
                  ? "bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              📑 Full PDF View
            </button>
          </div>

          <button
            type="button"
            disabled={downloadingPdf}
            onClick={handleDownloadPdf}
            className="rounded-lg border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
          >
            {downloadingPdf ? "Preparing PDF…" : "Download PDF ↓"}
          </button>
        </div>
      )}

      {viewMode === "pdf" ? (
        pdfLoading ? (
          <div className="flex h-[65vh] items-center justify-center rounded-2xl border border-zinc-200 bg-white text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
            Generating full study guide PDF…
          </div>
        ) : pdfError ? (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            {pdfError}
          </div>
        ) : pdfBlobUrl ? (
          <iframe
            src={pdfBlobUrl}
            title={`${notes.title} — Study Notes PDF`}
            className="h-[75vh] w-full rounded-2xl border border-zinc-200 bg-[#ffffff] shadow-sm dark:border-zinc-800"
          />
        ) : null
      ) : (
        <article className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-950">
          <header className="border-b border-zinc-200 pb-5 dark:border-zinc-800">
            <h2 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              {notes.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {notes.overview}
            </p>
          </header>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {notes.sections.map((section, sIdx) => (
              <section key={section.id} className="py-6 first:pt-5 last:pb-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-bold text-indigo-700 dark:text-indigo-400">
                    {sIdx + 1}. {section.title}
                  </h3>
                  {section.sourcePages.length > 0 && (
                    <span className="text-xs text-zinc-400">
                      p. {section.sourcePages.join(", ")}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  {section.summary}
                </p>

                {section.diagram && <VisualDiagram diagram={section.diagram} />}
                {section.table && <StudyTable table={section.table} />}

                <div className="mt-4 space-y-5">
                  {section.concepts.map((concept, cIdx) => {
                    const isActive = activeConceptId === concept.id;
                    const isEditing = editingId === concept.id;
                    const progress = conceptStatus?.[concept.id];

                    return (
                      <div
                        key={concept.id}
                        ref={isActive ? activeRef : undefined}
                        onClick={
                          onSelectConcept && !isEditing
                            ? () => onSelectConcept(concept.id)
                            : undefined
                        }
                        className={`group transition ${
                          isActive
                            ? "rounded-r-lg border-l-4 border-indigo-600 bg-indigo-50/70 py-2.5 pr-3 pl-4 dark:border-indigo-400 dark:bg-indigo-950/35"
                            : "pl-1"
                        } ${onSelectConcept ? "cursor-pointer" : ""}`}
                      >
                        {isEditing ? (
                          <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                            <div className="grid gap-3 sm:grid-cols-3">
                              <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-zinc-500">
                                  Term
                                </label>
                                <input
                                  value={draftTerm}
                                  onChange={(e) => setDraftTerm(e.target.value)}
                                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-zinc-500">
                                  Difficulty
                                </label>
                                <select
                                  value={draftDifficulty}
                                  onChange={(e) =>
                                    setDraftDifficulty(
                                      e.target.value as Concept["difficulty"],
                                    )
                                  }
                                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                                >
                                  <option value="intro">intro</option>
                                  <option value="core">core</option>
                                  <option value="advanced">advanced</option>
                                </select>
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-zinc-500">
                                Definition
                              </label>
                              <textarea
                                rows={2}
                                value={draftDef}
                                onChange={(e) => setDraftDef(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-zinc-500">
                                Key points (one per line)
                              </label>
                              <textarea
                                rows={3}
                                value={draftPoints}
                                onChange={(e) => setDraftPoints(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                              />
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="block text-xs font-medium text-zinc-500">
                                  Formula (optional)
                                </label>
                                <input
                                  value={draftFormula}
                                  onChange={(e) =>
                                    setDraftFormula(e.target.value)
                                  }
                                  placeholder="e.g. MAP = Pd + 1/3(Ps - Pd)"
                                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-medium text-zinc-500">
                                  Example (optional)
                                </label>
                                <input
                                  value={draftExample}
                                  onChange={(e) =>
                                    setDraftExample(e.target.value)
                                  }
                                  placeholder="Leave blank for none"
                                  className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-zinc-500">
                                Simple intuition / analogy (optional)
                              </label>
                              <input
                                value={draftIntuition}
                                onChange={(e) =>
                                  setDraftIntuition(e.target.value)
                                }
                                placeholder="One-sentence analogy or memory hook"
                                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                              />
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => saveEdit(section.id, concept.id)}
                                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                              >
                                {saving ? "Saving…" : "Save changes"}
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setEditingId(null)}
                                className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                                  {sIdx + 1}.{cIdx + 1} {concept.term}
                                </h4>
                                <span
                                  className={`rounded-full border px-1.5 py-0.2 text-[10px] font-medium ${difficultyColors[concept.difficulty]}`}
                                >
                                  {concept.difficulty}
                                </span>
                                {isActive && (
                                  <span className="inline-flex items-center rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white">
                                    Teaching now
                                  </span>
                                )}
                                <StatusBadge progress={progress} />
                              </div>

                              {editable && (
                                <button
                                  type="button"
                                  onClick={() => startEdit(concept)}
                                  className="rounded px-2 py-0.5 text-xs text-zinc-400 opacity-75 transition hover:bg-zinc-100 hover:text-zinc-900 group-hover:opacity-100 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                                >
                                  Edit
                                </button>
                              )}
                            </div>

                            <p className="mt-1 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                              {concept.definition}
                            </p>

                            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
                              {concept.keyPoints.map((kp, i) => (
                                <li key={i}>{kp}</li>
                              ))}
                            </ul>

                            {concept.formula && (
                              <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 font-mono text-xs text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                                <span className="font-sans font-semibold text-indigo-700 dark:text-indigo-300">
                                  Formula:{" "}
                                </span>
                                {concept.formula}
                              </div>
                            )}

                            {concept.intuition && (
                              <div className="mt-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                                <span className="font-semibold">
                                  💡 Simple Intuition:{" "}
                                </span>
                                {concept.intuition}
                              </div>
                            )}

                            {concept.example && (
                              <p className="mt-1.5 text-xs italic text-zinc-600 dark:text-zinc-400">
                                <span className="font-medium not-italic text-zinc-800 dark:text-zinc-200">
                                  Example:{" "}
                                </span>
                                {concept.example}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </article>
      )}
    </div>
  );
}
