"use client";
import { Alert, Button } from "@mui/material";
import { splitCitations } from "@/lib/format";
import type { AnswerStatus, Message } from "@/lib/types";
import SourceCard from "./SourceCard";

const NOTICE: Partial<Record<AnswerStatus, { severity: "info" | "warning"; title: string; body: string }>> = {
  insufficient_evidence: { severity: "info", title: "Not enough evidence", body: "Nothing in your documents answers this. Try rephrasing, or upload a document that covers it." },
  evidence_only: { severity: "info", title: "Showing passages only", body: "No language model is configured, so these are the most relevant passages instead of a written answer." },
  unverified: { severity: "warning", title: "Answer couldn't be verified", body: "A draft answer didn't match the evidence closely enough, so it was withheld. Review the passages below." },
  llm_error: { severity: "warning", title: "Language model unavailable", body: "These are the passages that matched your question." },
};

export default function MessageBubble({ message, onRetry }: { message: Message; onRetry?: (q: string) => void }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] bg-ink text-white rounded-md px-4 py-2 whitespace-pre-wrap break-words">{message.content}</p>
      </div>
    );
  }
  const status = (message.meta?.answer_status ?? "answered") as AnswerStatus;
  const notice = NOTICE[status];
  const showText = status === "answered" || status === "evidence_only";
  const sources = message.sources ?? [];

  return (
    <article className="max-w-[95%] flex flex-col gap-3" aria-label="Answer">
      {notice && (
        <Alert severity={notice.severity} action={status === "llm_error" && onRetry && message.question
          ? <Button color="inherit" size="small" onClick={() => onRetry(message.question!)}>Try again</Button> : undefined}>
          <strong>{notice.title}.</strong> {notice.body}
        </Alert>
      )}
      {status === "answered" && (
        <p className="text-[17px] leading-relaxed whitespace-pre-wrap">
          {splitCitations(message.content).map((p, i) => p.type === "text" ? <span key={i}>{p.value}</span> : (
            <a key={i} href={`#src-${message.id}-${p.value}`} className="align-super text-[11px] font-semibold bg-mark px-1 rounded-sm no-underline mx-0.5" aria-label={`Source ${p.value.slice(1)}`}>{p.value}</a>
          ))}
        </p>
      )}
      {showText && status === "evidence_only" && <p className="text-ink-soft">Most relevant passages:</p>}
      {sources.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-ink-soft mb-2">{status === "answered" ? "Sources" : "Passages"}</h3>
          <ul className="flex flex-col gap-2">
            {sources.map((s) => <SourceCard key={s.source_id} id={`src-${message.id}-${s.source_id}`} source={s} mode={message.retrievalMode} />)}
          </ul>
        </div>
      )}
      {message.retrievalMode && (
        <p className="text-xs text-ink-faint">{message.retrievalMode === "vector" ? "Semantic search" : "Keyword search"}{message.llmProvider && message.llmProvider !== "none" ? ` · ${message.llmProvider}` : ""}</p>
      )}
    </article>
  );
}
