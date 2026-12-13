export type UserRole = 'user' | 'admin';

export interface UserRecord {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  password_hash: string;
  created_at: string;
  is_demo?: boolean;
}

export interface UserDto {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  created_at: string;
  is_demo?: boolean;
}

export type DocumentStatus = 'processing' | 'indexed' | 'failed';

export interface DocumentRecord {
  id: string;
  user_id: string;
  filename: string;
  mime_type: string;
  extension: string;
  size_bytes: number;
  checksum_sha256: string;
  storage_key: string;
  page_count: number;
  chunk_count: number;
  chunk_size: number;
  chunk_overlap: number;
  status: DocumentStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentChunkRecord {
  id: string;
  document_id: string;
  user_id: string;
  filename: string;
  page_number: number;
  chunk_index: number;
  content: string;
  token_estimate: number;
  created_at: string;
}

export interface CitationItem {
  document_id: string;
  filename: string;
  page_number: number;
  chunk_index: number;
  chunk_id: string;
  relevance_score: number;
  excerpt: string;
}

export interface ToolCallTrace {
  tool_name: string;
  arguments: Record<string, unknown>;
  result_count: number;
  scoped_user_id: string;
}

export interface GuardrailReport {
  pii_masked: boolean;
  pii_detections: Array<{ type: string; count: number }>;
  prompt_injection_flagged: boolean;
  injection_signals: string[];
  output_grounded: boolean;
  insufficient_evidence: boolean;
  guardrails_adapter: 'regex_builtin' | 'guardrails_ai_adapter';
  regex_pii_limitation_note: string;
}

export interface ChatMessageRecord {
  id: string;
  conversation_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: CitationItem[];
  tool_calls: ToolCallTrace[];
  guardrail_report?: GuardrailReport;
  retrieval_mode?: string;
  orchestrator?: string;
  llm_provider?: string;
  created_at: string;
}

export interface ConversationRecord {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ApiMeta {
  request_id: string;
  timestamp: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: ApiMeta;
}
