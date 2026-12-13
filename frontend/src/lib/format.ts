export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function percent(score: number): string {
  return `${Math.round(Math.min(1, Math.max(0, score)) * 100)}%`;
}

/** Splits "text [S1] more [S2]" into plain-text and citation parts. */
export function splitCitations(text: string): { type: "text" | "cite"; value: string }[] {
  return text.split(/(\[S\d{1,2}\])/g).filter(Boolean).map((p) =>
    /^\[S\d{1,2}\]$/.test(p) ? { type: "cite" as const, value: p.slice(1, -1) } : { type: "text" as const, value: p });
}
