export type Role = "user" | "admin";
export interface User { id: string; email: string; full_name: string; role: Role; created_at: string }

export type DocStatus = "processing" | "ready" | "failed";
export interface DocumentItem {
  id: string; filename: string; content_type: string; size_bytes: number; checksum: string;
  status: DocStatus; status_detail: string | null; page_count: number; chunk_count: number;
  vector_indexed: boolean; created_at: string; updated_at: string;
}

export type AnswerStatus = "answered" | "insufficient_evidence" | "evidence_only" | "unverified" | "llm_error";
export interface Source {
  source_id: string; document_id: string; filename: string; page_number: number;
  chunk_index: number; score: number; snippet: string;
}
export interface ChatMeta { [key: string]: unknown; answer_status?: AnswerStatus; total_ms?: number }
export interface Message {
  id: string; role: "user" | "assistant"; content: string; sources: Source[] | null;
  meta: ChatMeta | null; created_at: string;
  // present only on assistant messages created in this session
  retrievalMode?: string; llmProvider?: string; question?: string;
}
export interface ChatResult {
  conversation_id: string; message_id: string; answer: string; answer_status: AnswerStatus;
  sources: Source[]; retrieval_mode: string; llm_provider: string; orchestrator: string; meta: ChatMeta;
}
export interface ConversationItem {
  id: string; title: string; created_at: string; updated_at: string; last_message_preview: string | null;
}
export interface ConversationDetail { id: string; title: string; messages: Message[] }
export interface Page<T> { items: T[]; page: number; pageSize: number; total: number }
