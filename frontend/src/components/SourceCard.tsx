import type { Source } from "@/lib/types";
import { percent } from "@/lib/format";

interface Props { source: Source; id: string; mode?: string }

export default function SourceCard({ source, id, mode }: Props) {
  return (
    <li id={id} className="scroll-mt-24 rounded-md border border-paper-line bg-white p-3 target:ring-2 target:ring-teal">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold">
          <span className="bg-mark px-1 rounded-sm mr-2">{source.source_id}</span>
          {source.filename} <span className="font-normal text-ink-soft">, page {source.page_number}</span>
        </p>
        <p className="text-xs text-ink-faint" title={mode === "vector" ? "Semantic similarity" : "Share of your question's key terms found in this passage"}>
          {percent(source.score)} match
        </p>
      </div>
      <blockquote className="evidence mt-2 pl-3 pr-2 py-1 text-sm text-ink-soft whitespace-pre-line">{source.snippet}</blockquote>
    </li>
  );
}
