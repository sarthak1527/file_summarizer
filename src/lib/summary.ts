import { z } from "zod";

export const MAX_FILES = 5;
export const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_COMBINED_TEXT_CHARS = 60_000;

export const TEXT_EXTENSIONS = [
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".json",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".py",
  ".c",
  ".cpp",
  ".h",
  ".java",
  ".html",
  ".css",
  ".sql",
  ".log",
  ".yaml",
  ".yml",
] as const;

export const BINARY_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const BINARY_EXTENSION_TO_MIME: Record<string, (typeof BINARY_MIME_TYPES)[number]> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export const ACCEPTED_FILE_INPUT = [
  ...TEXT_EXTENSIONS,
  "text/*",
  ...BINARY_MIME_TYPES,
].join(",");

export const SUMMARY_STYLES = [
  "executive",
  "bullet_notes",
  "study_guide",
] as const;

export const SummaryStyleSchema = z.enum(SUMMARY_STYLES);
export type SummaryStyle = z.infer<typeof SummaryStyleSchema>;

export const SUMMARY_STYLE_OPTIONS: ReadonlyArray<{
  value: SummaryStyle;
  label: string;
  description: string;
}> = [
  {
    value: "executive",
    label: "Executive",
    description: "High-level outcomes, decisions, risks, and strategic takeaways",
  },
  {
    value: "bullet_notes",
    label: "Bullet Notes",
    description: "Concise, structured notes capturing key facts and specifics",
  },
  {
    value: "study_guide",
    label: "Study Guide",
    description: "Core concepts, definitions, relationships, and review checks",
  },
];

const NonEmptyStringListSchema = z
  .array(z.string())
  .transform((items) => items.map((item) => item.trim()).filter(Boolean));

export const FileBreakdownSchema = z.object({
  fileName: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  highlights: NonEmptyStringListSchema,
});

export const SummaryResponseSchema = z.object({
  title: z.string().trim().min(1),
  tldr: z.string().trim().min(1),
  keyPoints: NonEmptyStringListSchema,
  actionItems: NonEmptyStringListSchema,
  fileBreakdowns: z.array(FileBreakdownSchema),
});

export type FileBreakdown = z.infer<typeof FileBreakdownSchema>;
export type SummaryResult = z.infer<typeof SummaryResponseSchema>;

export type ClassifiedFile =
  | { kind: "binary"; mimeType: (typeof BINARY_MIME_TYPES)[number] }
  | { kind: "text"; mimeType: string };

export function getFileExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === fileName.length - 1) {
    return "";
  }
  return fileName.slice(dotIndex).toLowerCase();
}

export function classifyFile(file: {
  name: string;
  type: string;
}): ClassifiedFile | null {
  const normalizedMime = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const extension = getFileExtension(file.name);

  if (
    (BINARY_MIME_TYPES as readonly string[]).includes(normalizedMime)
  ) {
    return {
      kind: "binary",
      mimeType: normalizedMime as (typeof BINARY_MIME_TYPES)[number],
    };
  }

  if (normalizedMime === "" && extension in BINARY_EXTENSION_TO_MIME) {
    return {
      kind: "binary",
      mimeType: BINARY_EXTENSION_TO_MIME[extension],
    };
  }

  if (
    (TEXT_EXTENSIONS as readonly string[]).includes(extension) ||
    normalizedMime.startsWith("text/")
  ) {
    return {
      kind: "text",
      mimeType: normalizedMime || "text/plain",
    };
  }

  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatSummaryAsMarkdown(
  summary: SummaryResult,
  style: SummaryStyle
): string {
  const styleLabel =
    SUMMARY_STYLE_OPTIONS.find((option) => option.value === style)?.label ??
    style;

  const lines: string[] = [
    `# ${summary.title}`,
    "",
    `_Style: ${styleLabel}_`,
    "",
    "## TL;DR",
    summary.tldr,
    "",
    "## Key Points",
    ...(summary.keyPoints.length > 0
      ? summary.keyPoints.map((point) => `- ${point}`)
      : ["- None noted."]),
    "",
    "## Action Items",
    ...(summary.actionItems.length > 0
      ? summary.actionItems.map((item) => `- [ ] ${item}`)
      : ["- None identified in the provided files."]),
    "",
    "## File Breakdowns",
  ];

  for (const breakdown of summary.fileBreakdowns) {
    lines.push("", `### ${breakdown.fileName}`, breakdown.summary);
    if (breakdown.highlights.length > 0) {
      lines.push("", ...breakdown.highlights.map((highlight) => `- ${highlight}`));
    }
  }

  return lines.join("\n");
}
