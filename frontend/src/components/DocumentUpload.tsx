"use client";
import { useRef, useState } from "react";
import { Alert, Button, IconButton, LinearProgress } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import toast from "react-hot-toast";
import { MAX_UPLOAD_MB, validateFile } from "@/lib/validation";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { dismissUpload, upload } from "@/store/documentsSlice";

export default function DocumentUpload() {
  const dispatch = useAppDispatch();
  const uploads = useAppSelector((s) => s.documents.uploads);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      const problem = validateFile(file);
      if (problem) { toast.error(problem); continue; }
      dispatch(upload(file)).unwrap()
        .then(() => toast.success(`${file.name} uploaded. Indexing has started.`))
        .catch((e: { message: string }) => toast.error(`${file.name}: ${e.message}`));
    }
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <section aria-labelledby="upload-heading">
      <h2 id="upload-heading" className="sr-only">Upload documents</h2>
      <div
        role="button" tabIndex={0}
        aria-label={`Upload PDF or TXT files, up to ${MAX_UPLOAD_MB} MB each. Press Enter to browse.`}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
        className={`cursor-pointer border-2 border-dashed rounded-md px-6 py-8 text-center transition-colors ${dragging ? "border-teal bg-teal-tint" : "border-paper-line bg-white hover:border-teal"}`}
      >
        <UploadFileIcon className="text-teal" fontSize="large" aria-hidden />
        <p className="mt-2 font-medium">Drop PDF or TXT files here, or <span className="text-teal underline">browse</span></p>
        <p className="text-sm text-ink-faint">Up to {MAX_UPLOAD_MB} MB per file. Scanned PDFs without selectable text can&apos;t be read.</p>
        <input ref={inputRef} type="file" accept=".pdf,.txt,application/pdf,text/plain" multiple hidden
          onChange={(e) => e.target.files && handleFiles(e.target.files)} data-testid="file-input" />
      </div>

      <ul className="mt-3 flex flex-col gap-2" aria-live="polite">
        {uploads.map((u) => (
          <li key={u.id} className="bg-white border border-paper-line rounded-md px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium truncate">{u.name}</span>
              {u.error
                ? <IconButton size="small" aria-label={`Dismiss ${u.name}`} onClick={() => dispatch(dismissUpload(u.id))}><CloseIcon fontSize="small" /></IconButton>
                : <span className="text-xs text-ink-faint">{u.progress}%</span>}
            </div>
            {u.error
              ? <Alert severity="error" className="!mt-2">{u.error}</Alert>
              : <LinearProgress variant="determinate" value={u.progress} className="!mt-2" aria-label={`Uploading ${u.name}`} />}
          </li>
        ))}
      </ul>
      {uploads.some((u) => u.error) && <Button size="small" onClick={() => inputRef.current?.click()} className="!mt-2">Choose another file</Button>}
    </section>
  );
}
