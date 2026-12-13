"use client";
import { useState } from "react";
import { Alert, Button, IconButton, Skeleton } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import toast from "react-hot-toast";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchConversations, newConversation, openConversation, removeConversation } from "@/store/chatSlice";
import ConfirmDialog from "./ConfirmDialog";

export default function ConversationList({ onPick }: { onPick?: () => void }) {
  const dispatch = useAppDispatch();
  const { conversations, conversationsStatus, activeId } = useAppSelector((s) => s.chat);
  const [toDelete, setToDelete] = useState<string | null>(null);

  const confirm = async () => {
    if (!toDelete) return;
    const res = await dispatch(removeConversation(toDelete));
    if (removeConversation.fulfilled.match(res)) toast.success("Conversation deleted"); else toast.error("Couldn't delete the conversation.");
    setToDelete(null);
  };

  return (
    <nav aria-label="Conversations" className="flex flex-col gap-2">
      <Button variant="outlined" onClick={() => { dispatch(newConversation()); onPick?.(); }}>New conversation</Button>
      {conversationsStatus === "loading" && [0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={52} />)}
      {conversationsStatus === "error" && (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => dispatch(fetchConversations())}>Retry</Button>}>Couldn&apos;t load history.</Alert>
      )}
      {conversationsStatus === "ready" && conversations.length === 0 && <p className="text-sm text-ink-faint px-1">Your past conversations will appear here.</p>}
      <ul className="flex flex-col gap-1">
        {conversations.map((c) => (
          <li key={c.id} className={`group flex items-start rounded ${c.id === activeId ? "bg-teal-tint" : "hover:bg-white"}`}>
            <button type="button" className="flex-1 min-w-0 text-left px-3 py-2 bg-transparent border-0 cursor-pointer font-[inherit]"
              aria-current={c.id === activeId ? "true" : undefined}
              onClick={() => { dispatch(openConversation(c.id)); onPick?.(); }}>
              <span className="block text-sm font-medium truncate">{c.title}</span>
              {c.last_message_preview && <span className="block text-xs text-ink-faint truncate">{c.last_message_preview}</span>}
            </button>
            <IconButton size="small" aria-label={`Delete conversation ${c.title}`} onClick={() => setToDelete(c.id)}><DeleteOutlineIcon fontSize="small" /></IconButton>
          </li>
        ))}
      </ul>
      <ConfirmDialog open={Boolean(toDelete)} title="Delete this conversation?" body="The questions and answers in it will be removed permanently."
        confirmLabel="Delete" onConfirm={confirm} onClose={() => setToDelete(null)} />
    </nav>
  );
}
