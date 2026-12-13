"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Button, Skeleton } from "@mui/material";
import toast from "react-hot-toast";
import { formatBytes, formatDate } from "@/lib/format";
import type { DocumentItem } from "@/lib/types";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchDocuments, removeDocument, retryDocument } from "@/store/documentsSlice";
import ConfirmDialog from "./ConfirmDialog";
import StatusChip from "./StatusChip";

const POLL_MS = 2000;

export default function DocumentList() {
  const dispatch = useAppDispatch();
  const { items, status, error } = useAppSelector((s) => s.documents);
  const [toDelete, setToDelete] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { dispatch(fetchDocuments()); }, [dispatch]);

  // Poll while anything is still being indexed
  const anyProcessing = items.some((d) => d.status === "processing");
  useEffect(() => {
    if (!anyProcessing) return;
    const t = setInterval(() => dispatch(fetchDocuments({ silent: true })), POLL_MS);
    return () => clearInterval(t);
  }, [anyProcessing, dispatch]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    const res = await dispatch(removeDocument(toDelete.id));
    setDeleting(false);
    if (removeDocument.fulfilled.match(res)) toast.success(`${toDelete.filename} deleted`);
    else toast.error("Couldn't delete the document. Try again.");
    setToDelete(null);
  };

  const retry = async (d: DocumentItem) => {
    const res = await dispatch(retryDocument(d.id));
    if (retryDocument.rejected.match(res)) toast.error("Couldn't restart indexing. Try again.");
    else toast.success("Indexing restarted");
  };

  if (status === "loading" || status === "idle") {
    return <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading documents">{[0, 1, 2].map((i) => <Skeleton key={i} variant="rounded" height={64} />)}</div>;
  }
  if (status === "error") {
    return <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => dispatch(fetchDocuments())}>Retry</Button>}>{error}</Alert>;
  }
  if (items.length === 0) {
    return (
      <div className="bg-white border border-paper-line rounded-md px-6 py-10 text-center">
        <h3 className="font-serif text-2xl">No documents yet</h3>
        <p className="text-ink-soft mt-1">Upload a PDF or TXT file above, then ask questions about it in Chat.</p>
      </div>
    );
  }

  return (
    <>
      <ul className="flex flex-col divide-y divide-paper-line bg-white border border-paper-line rounded-md" aria-label="Your documents">
        {items.map((d) => (
          <li key={d.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium truncate" title={d.filename}>{d.filename}</p>
              <p className="text-sm text-ink-faint">
                {formatBytes(d.size_bytes)} · {d.page_count} {d.page_count === 1 ? "page" : "pages"}
                {d.status === "ready" && ` · ${d.chunk_count} passages`} · added {formatDate(d.created_at)}
              </p>
              {d.status_detail && <p className={`text-sm ${d.status === "failed" ? "text-signal" : "text-ink-faint"}`}>{d.status_detail}</p>}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <StatusChip status={d.status} />
              {d.status === "ready" && <Button size="small" component={Link} href={`/dashboard/chat?document=${d.id}`}>Ask about this</Button>}
              {d.status === "failed" && <Button size="small" onClick={() => retry(d)}>Retry</Button>}
              <Button size="small" color="error" onClick={() => setToDelete(d)} aria-label={`Delete ${d.filename}`}>Delete</Button>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog open={Boolean(toDelete)} busy={deleting} title="Delete this document?"
        body={`“${toDelete?.filename ?? ""}” and its indexed passages will be removed permanently. Past chat answers that cited it will remain.`}
        confirmLabel="Delete" onConfirm={confirmDelete} onClose={() => setToDelete(null)} />
    </>
  );
}
