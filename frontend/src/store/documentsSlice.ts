import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { api, ApiError, uploadDocument } from "@/lib/api";
import type { DocumentItem } from "@/lib/types";
import { logout, type SerializedError } from "./authSlice";

export interface UploadState { id: string; name: string; progress: number; error?: string }
interface DocsState {
  items: DocumentItem[]; total: number; status: "idle" | "loading" | "ready" | "error"; error: string | null;
  uploads: UploadState[];
}
const initialState: DocsState = { items: [], total: 0, status: "idle", error: null, uploads: [] };
const ser = (e: unknown): SerializedError => e instanceof ApiError
  ? { status: e.status, code: e.code, message: e.message } : { status: 0, code: "unknown", message: "Something went wrong." };

export const fetchDocuments = createAsyncThunk("documents/fetch", async (_opts: { silent?: boolean } | undefined, { rejectWithValue }) => {
  try { return await api.listDocuments(); } catch (e) { return rejectWithValue(ser(e)); }
});

let uploadSeq = 0;
export const upload = createAsyncThunk("documents/upload", async (file: File, { dispatch, rejectWithValue }) => {
  const id = `u${++uploadSeq}`;
  dispatch(slice.actions.uploadStarted({ id, name: file.name, progress: 0 }));
  try {
    const doc = await uploadDocument(file, (pct) => dispatch(slice.actions.uploadProgress({ id, progress: pct })));
    dispatch(slice.actions.uploadFinished(id));
    return doc;
  } catch (e) {
    const err = ser(e);
    dispatch(slice.actions.uploadFailed({ id, error: err.message }));
    return rejectWithValue(err);
  }
});

export const removeDocument = createAsyncThunk("documents/delete", async (id: string, { rejectWithValue }) => {
  try { await api.deleteDocument(id); return id; } catch (e) { return rejectWithValue(ser(e)); }
});
export const retryDocument = createAsyncThunk("documents/retry", async (id: string, { dispatch, rejectWithValue }) => {
  try { await api.retryDocument(id); await dispatch(fetchDocuments({ silent: true })); return id; } catch (e) { return rejectWithValue(ser(e)); }
});

const slice = createSlice({
  name: "documents", initialState,
  reducers: {
    uploadStarted: (s, a: PayloadAction<UploadState>) => { s.uploads.push(a.payload); },
    uploadProgress: (s, a: PayloadAction<{ id: string; progress: number }>) => {
      const u = s.uploads.find((x) => x.id === a.payload.id); if (u) u.progress = a.payload.progress;
    },
    uploadFinished: (s, a: PayloadAction<string>) => { s.uploads = s.uploads.filter((x) => x.id !== a.payload); },
    uploadFailed: (s, a: PayloadAction<{ id: string; error: string }>) => {
      const u = s.uploads.find((x) => x.id === a.payload.id); if (u) u.error = a.payload.error;
    },
    dismissUpload: (s, a: PayloadAction<string>) => { s.uploads = s.uploads.filter((x) => x.id !== a.payload); },
  },
  extraReducers: (b) => {
    b.addCase(fetchDocuments.pending, (s, a) => { if (!a.meta.arg?.silent) s.status = "loading"; });
    b.addCase(fetchDocuments.fulfilled, (s, a) => { s.items = a.payload.items; s.total = a.payload.total; s.status = "ready"; s.error = null; });
    b.addCase(fetchDocuments.rejected, (s, a) => {
      if (a.meta.arg?.silent && s.status === "ready") return; // keep showing the list if a background poll fails
      s.status = "error"; s.error = (a.payload as SerializedError | undefined)?.message ?? "Couldn't load your documents.";
    });
    b.addCase(upload.fulfilled, (s, a) => { s.items = [a.payload, ...s.items.filter((d) => d.id !== a.payload.id)]; s.total += 1; s.status = "ready"; });
    b.addCase(removeDocument.fulfilled, (s, a) => { s.items = s.items.filter((d) => d.id !== a.payload); s.total = Math.max(0, s.total - 1); });
    b.addCase(logout.fulfilled, () => initialState);
  },
});
export const { dismissUpload } = slice.actions;
export default slice.reducer;
