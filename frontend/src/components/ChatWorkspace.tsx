"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormik } from "formik";
import { Alert, Button, CircularProgress, Drawer, FormControl, IconButton, InputLabel, MenuItem, Select, Skeleton, TextField } from "@mui/material";
import HistoryIcon from "@mui/icons-material/History";
import SendIcon from "@mui/icons-material/Send";
import { questionSchema } from "@/lib/validation";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { ask, clearError, fetchConversations, questionSent } from "@/store/chatSlice";
import { fetchDocuments } from "@/store/documentsSlice";
import ConversationList from "./ConversationList";
import MessageBubble from "./MessageBubble";

const SUGGESTIONS = ["What are the key points of this document?", "Summarise the rules about deadlines or limits.", "Who should I contact, and when?"];

export default function ChatWorkspace() {
  const dispatch = useAppDispatch();
  const params = useSearchParams();
  const { messages, sending, error, activeId, loadingMessages, lastQuestion } = useAppSelector((s) => s.chat);
  const docs = useAppSelector((s) => s.documents);
  const [scope, setScope] = useState<string[]>(() => (params.get("document") ? [params.get("document") as string] : []));
  const [drawer, setDrawer] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { dispatch(fetchConversations()); if (docs.status === "idle") dispatch(fetchDocuments()); }, [dispatch, docs.status]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages.length, sending]);

  const ready = docs.items.filter((d) => d.status === "ready");
  const noDocs = docs.status === "ready" && docs.items.length === 0;

  const send = (question: string, addToThread = true) => {
    if (addToThread) dispatch(questionSent(question));
    dispatch(ask({ question, conversationId: activeId, documentIds: scope }));
  };

  const f = useFormik({
    initialValues: { question: "" },
    validationSchema: questionSchema,
    onSubmit: (v, { resetForm }) => { send(v.question.trim()); resetForm(); },
  });

  const errorText = error && (error.code === "rate_limited"
    ? `You're asking too quickly. Try again in ${error.retryAfter ?? 30} seconds.`
    : error.code === "document_not_found" ? "One of the selected documents no longer exists. Clear the filter and try again." : error.message);

  return (
    <div className="grid lg:grid-cols-[280px_1fr] gap-6">
      <aside className="hidden lg:block"><ConversationList /></aside>
      <Drawer open={drawer} onClose={() => setDrawer(false)}><div className="w-72 p-3"><ConversationList onPick={() => setDrawer(false)} /></div></Drawer>

      <section className="flex flex-col min-h-[calc(100vh-9rem)]" aria-label="Chat">
        <div className="flex items-center gap-2 mb-3">
          <IconButton className="lg:!hidden" aria-label="Show conversation history" onClick={() => setDrawer(true)}><HistoryIcon /></IconButton>
          <h1 className="font-serif text-3xl flex-1">Chat</h1>
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="scope-label">Search in</InputLabel>
            <Select labelId="scope-label" label="Search in" multiple value={scope} onChange={(e) => setScope(typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value)}
              renderValue={(v) => (v.length === 0 ? "All documents" : `${v.length} selected`)} displayEmpty disabled={ready.length === 0}>
              {ready.map((d) => <MenuItem key={d.id} value={d.id}>{d.filename}</MenuItem>)}
            </Select>
          </FormControl>
        </div>

        <div className="flex-1 flex flex-col gap-5 pb-4" aria-live="polite">
          {loadingMessages && <><Skeleton variant="rounded" height={48} /><Skeleton variant="rounded" height={120} /></>}
          {!loadingMessages && messages.length === 0 && (
            <div className="bg-white border border-paper-line rounded-md px-6 py-10 text-center">
              {noDocs ? (
                <>
                  <h2 className="font-serif text-2xl">Upload a document first</h2>
                  <p className="text-ink-soft mt-1 mb-4">Answers come only from your own files.</p>
                  <Button variant="contained" component={Link} href="/dashboard">Go to documents</Button>
                </>
              ) : (
                <>
                  <h2 className="font-serif text-2xl">Ask about your documents</h2>
                  <p className="text-ink-soft mt-1 mb-4">Every answer cites the page it came from. If your files don&apos;t cover it, you&apos;ll be told.</p>
                  <div className="flex flex-wrap gap-2 justify-center">
                    {SUGGESTIONS.map((s) => <Button key={s} size="small" variant="outlined" onClick={() => f.setFieldValue("question", s)}>{s}</Button>)}
                  </div>
                </>
              )}
            </div>
          )}
          {messages.map((m) => <MessageBubble key={m.id} message={m} onRetry={(q) => send(q, false)} />)}
          {sending && <div className="flex items-center gap-2 text-ink-soft" role="status"><CircularProgress size={18} /> Searching your documents…</div>}
          {errorText && (
            <Alert severity="error" role="alert" onClose={() => dispatch(clearError())}
              action={lastQuestion && error?.code !== "document_not_found" ? <Button color="inherit" size="small" onClick={() => { dispatch(clearError()); send(lastQuestion, false); }}>Retry</Button> : undefined}>
              {errorText}
            </Alert>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={f.handleSubmit} noValidate className="sticky bottom-0 bg-paper pt-2 pb-3 flex gap-2 items-start">
          <TextField name="question" label="Ask a question" multiline maxRows={5} fullWidth size="small" disabled={noDocs}
            value={f.values.question} onChange={f.handleChange} onBlur={f.handleBlur}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (!sending) f.handleSubmit(); } }}
            error={f.touched.question && Boolean(f.errors.question)}
            helperText={(f.touched.question && f.errors.question) || "Enter to send, Shift+Enter for a new line"} />
          <Button type="submit" variant="contained" disabled={sending || noDocs || !f.values.question.trim()} endIcon={<SendIcon />} sx={{ height: 40 }}>Ask</Button>
        </form>
      </section>
    </div>
  );
}
