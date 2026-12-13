import type { ChatResult, ConversationDetail, ConversationItem, DocumentItem, User } from "./types";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string,
              public details?: unknown, public retryAfter?: number, public requestId?: string) {
    super(message);
  }
}

interface Meta { request_id?: string; page?: number; page_size?: number; total?: number }

async function request<T>(path: string, init: RequestInit = {}): Promise<{ data: T; meta: Meta }> {
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      credentials: "same-origin",
      headers: { Accept: "application/json", ...(init.body && !isForm ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
  } catch {
    throw new ApiError(0, "network_error", "Can't reach the server. Check your connection and try again.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const retry = Number(res.headers.get("retry-after")) || undefined;
    throw new ApiError(res.status, body?.error?.code ?? "error", body?.error?.message ?? "Something went wrong.",
      body?.error?.details, retry, body?.request_id);
  }
  return { data: body.data as T, meta: body.meta ?? {} };
}

const json = (method: string, payload?: unknown): RequestInit => ({ method, body: payload === undefined ? undefined : JSON.stringify(payload) });

export const api = {
  signup: (p: { email: string; password: string; full_name: string }) =>
    request<{ user: User }>("/auth/signup", json("POST", p)).then((r) => r.data.user),
  login: (p: { email: string; password: string }) =>
    request<{ user: User }>("/auth/login", json("POST", p)).then((r) => r.data.user),
  me: () => request<User>("/auth/me").then((r) => r.data),
  logout: () => request<{ logged_out: boolean }>("/auth/logout", json("POST")).then((r) => r.data),

  listDocuments: async (page = 1, pageSize = 50) => {
    const r = await request<DocumentItem[]>(`/documents?page=${page}&page_size=${pageSize}`);
    return { items: r.data, page: r.meta.page ?? page, pageSize: r.meta.page_size ?? pageSize, total: r.meta.total ?? r.data.length };
  },
  deleteDocument: (id: string) => request<{ id: string }>(`/documents/${id}`, json("DELETE")).then((r) => r.data),
  retryDocument: (id: string) => request<{ id: string }>(`/documents/${id}/retry`, json("POST")).then((r) => r.data),

  chat: (p: { question: string; conversation_id?: string; document_ids?: string[] }) =>
    request<ChatResult>("/chat", json("POST", p)).then((r) => r.data),
  listConversations: () => request<ConversationItem[]>("/conversations?page_size=50").then((r) => r.data),
  getConversation: (id: string) => request<ConversationDetail>(`/conversations/${id}`).then((r) => r.data),
  deleteConversation: (id: string) => request<{ id: string }>(`/conversations/${id}`, json("DELETE")).then((r) => r.data),
};

/** fetch() cannot report upload progress, so uploads use XMLHttpRequest (same-origin BFF, cookie auth). */
export function uploadDocument(file: File, onProgress: (pct: number) => void): Promise<DocumentItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(new ApiError(0, "network_error", "Upload failed. Check your connection and try again."));
    xhr.onload = () => {
      const body = xhr.response;
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body.data as DocumentItem);
      reject(new ApiError(xhr.status, body?.error?.code ?? "error", body?.error?.message ?? "Upload failed.", body?.error?.details));
    };
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
