import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { api, ApiError } from "@/lib/api";
import type { ConversationItem, Message } from "@/lib/types";
import { logout, type SerializedError } from "./authSlice";

interface ChatState {
  conversations: ConversationItem[]; conversationsStatus: "idle" | "loading" | "ready" | "error";
  activeId: string | null; messages: Message[]; loadingMessages: boolean; sending: boolean;
  error: SerializedError | null; lastQuestion: string | null;
}
const initialState: ChatState = { conversations: [], conversationsStatus: "idle", activeId: null, messages: [],
  loadingMessages: false, sending: false, error: null, lastQuestion: null };
const ser = (e: unknown): SerializedError => e instanceof ApiError
  ? { status: e.status, code: e.code, message: e.message, retryAfter: e.retryAfter } : { status: 0, code: "unknown", message: "Something went wrong." };

export const fetchConversations = createAsyncThunk("chat/conversations", async (_, { rejectWithValue }) => {
  try { return await api.listConversations(); } catch (e) { return rejectWithValue(ser(e)); }
});
export const openConversation = createAsyncThunk("chat/open", async (id: string, { rejectWithValue }) => {
  try { return await api.getConversation(id); } catch (e) { return rejectWithValue(ser(e)); }
});
export const removeConversation = createAsyncThunk("chat/remove", async (id: string, { rejectWithValue }) => {
  try { await api.deleteConversation(id); return id; } catch (e) { return rejectWithValue(ser(e)); }
});
export const ask = createAsyncThunk("chat/ask",
  async (p: { question: string; conversationId: string | null; documentIds: string[] }, { dispatch, rejectWithValue }) => {
    try {
      const res = await api.chat({ question: p.question, conversation_id: p.conversationId ?? undefined,
        document_ids: p.documentIds.length ? p.documentIds : undefined });
      dispatch(fetchConversations());
      return { res, question: p.question };
    } catch (e) { return rejectWithValue(ser(e)); }
  });

const slice = createSlice({
  name: "chat", initialState,
  reducers: {
    newConversation: (s) => { s.activeId = null; s.messages = []; s.error = null; },
    clearError: (s) => { s.error = null; },
    questionSent: (s, a: PayloadAction<string>) => {
      s.messages.push({ id: `local-${Date.now()}`, role: "user", content: a.payload, sources: null, meta: null, created_at: new Date().toISOString() });
    },
  },
  extraReducers: (b) => {
    b.addCase(fetchConversations.pending, (s) => { if (s.conversationsStatus === "idle") s.conversationsStatus = "loading"; });
    b.addCase(fetchConversations.fulfilled, (s, a) => { s.conversations = a.payload; s.conversationsStatus = "ready"; });
    b.addCase(fetchConversations.rejected, (s) => { s.conversationsStatus = "error"; });
    b.addCase(openConversation.pending, (s, a) => { s.loadingMessages = true; s.activeId = a.meta.arg; s.error = null; });
    b.addCase(openConversation.fulfilled, (s, a) => { s.messages = a.payload.messages; s.loadingMessages = false; });
    b.addCase(openConversation.rejected, (s, a) => { s.loadingMessages = false; s.activeId = null; s.messages = []; s.error = a.payload as SerializedError; });
    b.addCase(ask.pending, (s, a) => { s.sending = true; s.error = null; s.lastQuestion = a.meta.arg.question; });
    b.addCase(ask.fulfilled, (s, a) => {
      const { res, question } = a.payload;
      s.sending = false; s.activeId = res.conversation_id;
      s.messages.push({ id: res.message_id, role: "assistant", content: res.answer, sources: res.sources, meta: res.meta,
        created_at: new Date().toISOString(), retrievalMode: res.retrieval_mode, llmProvider: res.llm_provider, question });
    });
    b.addCase(ask.rejected, (s, a) => { s.sending = false; s.error = (a.payload as SerializedError) ?? { status: 0, code: "unknown", message: "Something went wrong." }; });
    b.addCase(removeConversation.fulfilled, (s, a) => {
      s.conversations = s.conversations.filter((c) => c.id !== a.payload);
      if (s.activeId === a.payload) { s.activeId = null; s.messages = []; }
    });
    b.addCase(logout.fulfilled, () => initialState);
  },
});
export const { newConversation, clearError, questionSent } = slice.actions;
export default slice.reducer;
