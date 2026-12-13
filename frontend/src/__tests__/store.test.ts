import { makeStore } from "@/store";
import { ask, newConversation, questionSent } from "@/store/chatSlice";
import { logout } from "@/store/authSlice";
import type { ChatResult } from "@/lib/types";

const result: ChatResult = { conversation_id: "c1", message_id: "m1", answer: "Yes [S1]", answer_status: "answered", sources: [], retrieval_mode: "lexical",
  llm_provider: "groq", orchestrator: "local", meta: { answer_status: "answered" } };

describe("chat slice", () => {
  it("appends the assistant answer and tracks the conversation id", () => {
    const store = makeStore();
    store.dispatch(questionSent("Q?"));
    store.dispatch({ type: ask.pending.type, meta: { arg: { question: "Q?", conversationId: null, documentIds: [] } } });
    expect(store.getState().chat.sending).toBe(true);
    store.dispatch({ type: ask.fulfilled.type, payload: { res: result, question: "Q?" } });
    const s = store.getState().chat;
    expect(s.sending).toBe(false);
    expect(s.activeId).toBe("c1");
    expect(s.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("stores a rate-limit error with retryAfter", () => {
    const store = makeStore();
    store.dispatch({ type: ask.rejected.type, payload: { status: 429, code: "rate_limited", message: "slow", retryAfter: 9 }, meta: { arg: {} } });
    expect(store.getState().chat.error?.retryAfter).toBe(9);
  });

  it("clears everything on logout so the next user sees nothing", () => {
    const store = makeStore();
    store.dispatch(questionSent("secret question"));
    store.dispatch({ type: logout.fulfilled.type });
    expect(store.getState().chat.messages).toEqual([]);
    expect(store.getState().documents.items).toEqual([]);
    store.dispatch(newConversation());
  });
});
