"use client";

import { useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckSquare,
  Copy,
  FileCode2,
  FileImage,
  FileText,
  Files,
  Loader2,
  Sparkles,
  Square,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  ACCEPTED_FILE_INPUT,
  classifyFile,
  formatBytes,
  formatSummaryAsMarkdown,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES,
  SUMMARY_STYLE_OPTIONS,
  SummaryResponseSchema,
  type SummaryResult,
  type SummaryStyle,
} from "@/lib/summary";

interface QueuedFile {
  id: string;
  file: File;
  kind: "text" | "binary";
  mimeType: string;
}

function getFileKey(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function FileKindIcon({
  kind,
  mimeType,
}: {
  kind: "text" | "binary";
  mimeType: string;
}) {
  if (kind === "binary" && mimeType.startsWith("image/")) {
    return <FileImage className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />;
  }
  if (kind === "binary") {
    return <FileText className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />;
  }
  return <FileCode2 className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />;
}

export default function Home() {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [style, setStyle] = useState<SummaryStyle>("executive");
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SummaryResult | null>(null);
  const [resultStyle, setResultStyle] = useState<SummaryStyle>("executive");
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});
  const [copied, setCopied] = useState(false);

  const activeStyleMeta =
    SUMMARY_STYLE_OPTIONS.find((option) => option.value === style) ??
    SUMMARY_STYLE_OPTIONS[0];

  function addFiles(incoming: FileList | File[]) {
    const incomingArray = Array.from(incoming);
    if (incomingArray.length === 0) return;

    const existingIds = new Set(queuedFiles.map((item) => item.id));
    const additions: QueuedFile[] = [];
    const problems: string[] = [];

    for (const file of incomingArray) {
      const id = getFileKey(file);
      if (existingIds.has(id)) {
        continue;
      }

      if (queuedFiles.length + additions.length >= MAX_FILES) {
        problems.push(`Maximum of ${MAX_FILES} files allowed per summary.`);
        break;
      }

      if (file.size === 0) {
        problems.push(`"${file.name}" is empty and was skipped.`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        problems.push(`"${file.name}" exceeds the 8 MB per-file limit.`);
        continue;
      }

      const classified = classifyFile({ name: file.name, type: file.type });
      if (!classified) {
        problems.push(`"${file.name}" is an unsupported file type.`);
        continue;
      }

      existingIds.add(id);
      additions.push({
        id,
        file,
        kind: classified.kind,
        mimeType: classified.mimeType,
      });
    }

    if (additions.length > 0) {
      setQueuedFiles((prev) => [...prev, ...additions]);
    }

    setError(problems.length > 0 ? problems.join(" ") : null);
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) {
      addFiles(event.target.files);
    }
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files) {
      addFiles(event.dataTransfer.files);
    }
  }

  function removeFile(id: string) {
    setQueuedFiles((prev) => prev.filter((item) => item.id !== id));
    setError(null);
  }

  function clearAllFiles() {
    setQueuedFiles([]);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function toggleActionItem(index: number) {
    setCheckedItems((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  }

  async function handleSummarize() {
    if (queuedFiles.length === 0 || isLoading) return;

    setIsLoading(true);
    setError(null);
    setCopied(false);

    try {
      const formData = new FormData();
      formData.append("style", style);
      for (const item of queuedFiles) {
        formData.append("files", item.file);
      }

      const response = await fetch("/api/summarize", {
        method: "POST",
        body: formData,
      });

      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : `Request failed with status ${response.status}.`;
        setError(message);
        return;
      }

      const parsed = SummaryResponseSchema.safeParse(payload);
      if (!parsed.success) {
        setError("Received an unexpected summary payload from the server.");
        return;
      }

      setResult(parsed.data);
      setResultStyle(style);
      setCheckedItems({});
    } catch {
      setError("Network error while contacting the summarization service.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCopySummary() {
    if (!result) return;
    try {
      const markdown = formatSummaryAsMarkdown(result, resultStyle);
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Unable to copy summary to clipboard.");
    }
  }

  const totalSelectedBytes = queuedFiles.reduce(
    (sum, item) => sum + item.file.size,
    0
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-4 py-6 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="mb-6 flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
                FileSnap Summarizer
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Upload up to {MAX_FILES} files for grounded, structured AI summaries.
              </p>
            </div>
          </div>

          {/* Summary Style Switcher */}
          <div className="flex flex-col items-start gap-1.5 md:items-end">
            <div
              role="group"
              aria-label="Summary style"
              className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              {SUMMARY_STYLE_OPTIONS.map((option) => {
                const isActive = style === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setStyle(option.value)}
                    disabled={isLoading}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                      isActive
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeStyleMeta.description}
            </p>
          </div>
        </header>

        {/* Error Alert Banner */}
        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="rounded-md p-1 text-rose-600 transition-colors hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Main Single-Screen Workspace */}
        <main className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Panel: File Picker & Queue */}
          <section className="flex flex-col gap-4 lg:col-span-5">
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-200">
                  Source Files
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {queuedFiles.length}/{MAX_FILES} selected
                </span>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors ${
                  isDragging
                    ? "border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/30"
                    : "border-slate-300 bg-slate-50/60 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-indigo-500"
                }`}
              >
                <UploadCloud className="mb-2.5 h-8 w-8 text-indigo-600 dark:text-indigo-400" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                  Drag &amp; drop files here, or{" "}
                  <label
                    htmlFor={fileInputId}
                    className="cursor-pointer font-semibold text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
                  >
                    browse
                  </label>
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Text, code, data, PDF, PNG, JPEG, or WebP &middot; max 8 MB each
                </p>
                <input
                  id={fileInputId}
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_FILE_INPUT}
                  onChange={handleFileInputChange}
                  className="sr-only"
                />
              </div>

              {/* Selected Files List */}
              {queuedFiles.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Total size: {formatBytes(totalSelectedBytes)}</span>
                    <button
                      type="button"
                      onClick={clearAllFiles}
                      disabled={isLoading}
                      className="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-rose-600 disabled:opacity-50 dark:text-slate-300 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear all
                    </button>
                  </div>

                  <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
                    {queuedFiles.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileKindIcon kind={item.kind} mimeType={item.mimeType} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                              {item.file.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {formatBytes(item.file.size)} &middot;{" "}
                              {item.kind === "binary" ? item.mimeType : "Text / Code"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFile(item.id)}
                          disabled={isLoading}
                          aria-label={`Remove ${item.file.name}`}
                          className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-xs text-slate-500 dark:border-slate-800/80 dark:bg-slate-950/40 dark:text-slate-400">
                  No files selected yet. Add up to {MAX_FILES} files (60,000 combined
                  characters for text/code files).
                </div>
              )}

              {/* Summarize Button */}
              <button
                type="button"
                onClick={handleSummarize}
                disabled={queuedFiles.length === 0 || isLoading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Summarizing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Summarize
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Right Panel: Summary Results */}
          <section className="flex flex-col lg:col-span-7">
            <div className="flex flex-1 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
              {isLoading ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-indigo-600 dark:text-indigo-400" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Analyzing your files...
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Generating a grounded {activeStyleMeta.label.toLowerCase()} summary
                      with Gemini.
                    </p>
                  </div>
                </div>
              ) : result ? (
                <div className="flex flex-col gap-6">
                  {/* Result Header & Copy Button */}
                  <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                        {SUMMARY_STYLE_OPTIONS.find(
                          (option) => option.value === resultStyle
                        )?.label ?? resultStyle}
                      </span>
                      <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {result.title}
                      </h2>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Summary
                        </>
                      )}
                    </button>
                  </div>

                  {/* TL;DR Callout */}
                  <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/70 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/35">
                    <p className="mb-1 text-xs font-semibold tracking-wider text-indigo-700 uppercase dark:text-indigo-300">
                      TL;DR
                    </p>
                    <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                      {result.tldr}
                    </p>
                  </div>

                  {/* Key Points */}
                  <div>
                    <h3 className="mb-2.5 text-sm font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-200">
                      Key Points
                    </h3>
                    {result.keyPoints.length > 0 ? (
                      <ul className="space-y-2">
                        {result.keyPoints.map((point, index) => (
                          <li
                            key={`${index}-${point.slice(0, 24)}`}
                            className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300"
                          >
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        No key points extracted.
                      </p>
                    )}
                  </div>

                  {/* Action Items Checklist */}
                  <div>
                    <h3 className="mb-2.5 text-sm font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-200">
                      Action Items
                    </h3>
                    {result.actionItems.length > 0 ? (
                      <ul className="space-y-2">
                        {result.actionItems.map((item, index) => {
                          const isChecked = Boolean(checkedItems[index]);
                          return (
                            <li key={`${index}-${item.slice(0, 24)}`}>
                              <button
                                type="button"
                                onClick={() => toggleActionItem(index)}
                                aria-pressed={isChecked}
                                className="flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                              >
                                {isChecked ? (
                                  <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                                )}
                                <span
                                  className={
                                    isChecked
                                      ? "text-slate-400 line-through dark:text-slate-500"
                                      : "text-slate-700 dark:text-slate-300"
                                  }
                                >
                                  {item}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        No explicit action items found in the uploaded files.
                      </p>
                    )}
                  </div>

                  {/* File Breakdowns */}
                  <div>
                    <h3 className="mb-3 text-sm font-semibold tracking-wide text-slate-700 uppercase dark:text-slate-200">
                      File Breakdowns
                    </h3>
                    <div className="grid grid-cols-1 gap-3">
                      {result.fileBreakdowns.map((breakdown, index) => (
                        <article
                          key={`${index}-${breakdown.fileName}`}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                        >
                          <div className="mb-1.5 flex items-center gap-2">
                            <Files className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                            <h4 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {breakdown.fileName}
                            </h4>
                          </div>
                          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                            {breakdown.summary}
                          </p>
                          {breakdown.highlights.length > 0 && (
                            <ul className="mt-2.5 space-y-1 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                              {breakdown.highlights.map((highlight, hIndex) => (
                                <li
                                  key={`${hIndex}-${highlight.slice(0, 20)}`}
                                  className="flex items-start gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400"
                                >
                                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400 dark:bg-slate-500" />
                                  <span>{highlight}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <Files className="h-6 w-6" />
                  </div>
                  <div className="max-w-sm">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Ready to summarize
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Select one or more documents, source files, PDFs, or images on
                      the left, choose your summary style, and click{" "}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Summarize
                      </span>
                      .
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
