import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/lib/types";

type Status = "idle" | "loading" | "authenticated" | "unauthenticated";
interface AuthState { user: User | null; status: Status }
const initialState: AuthState = { user: null, status: "idle" };

export interface SerializedError { status: number; code: string; message: string; details?: unknown; retryAfter?: number }
const ser = (e: unknown): SerializedError => e instanceof ApiError
  ? { status: e.status, code: e.code, message: e.message, details: e.details, retryAfter: e.retryAfter }
  : { status: 0, code: "unknown", message: "Something went wrong." };

export const fetchMe = createAsyncThunk("auth/me", async (_, { rejectWithValue }) => {
  try { return await api.me(); } catch (e) { return rejectWithValue(ser(e)); }
});
export const login = createAsyncThunk("auth/login", async (p: { email: string; password: string }, { rejectWithValue }) => {
  try { return await api.login(p); } catch (e) { return rejectWithValue(ser(e)); }
});
export const signup = createAsyncThunk("auth/signup", async (p: { email: string; password: string; full_name: string }, { rejectWithValue }) => {
  try { return await api.signup(p); } catch (e) { return rejectWithValue(ser(e)); }
});
export const logout = createAsyncThunk("auth/logout", async () => { try { await api.logout(); } catch { /* cookie is cleared server-side regardless */ } });

const slice = createSlice({
  name: "auth", initialState, reducers: {},
  extraReducers: (b) => {
    b.addCase(fetchMe.pending, (s) => { if (s.status === "idle") s.status = "loading"; });
    b.addCase(fetchMe.fulfilled, (s, a) => { s.user = a.payload; s.status = "authenticated"; });
    b.addCase(fetchMe.rejected, (s) => { s.user = null; s.status = "unauthenticated"; });
    for (const t of [login, signup]) b.addCase(t.fulfilled, (s, a) => { s.user = a.payload; s.status = "authenticated"; });
    b.addCase(logout.fulfilled, () => ({ user: null, status: "unauthenticated" as Status }));
  },
});
export default slice.reducer;
