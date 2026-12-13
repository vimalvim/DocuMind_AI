"use client";
import { useRef } from "react";
import { Provider } from "react-redux";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { Toaster } from "react-hot-toast";
import { makeStore, type AppStore } from "@/store";
import theme from "@/lib/theme";

export default function Providers({ children }: { children: React.ReactNode }) {
  const ref = useRef<AppStore | null>(null);
  if (!ref.current) ref.current = makeStore();
  return (
    <Provider store={ref.current}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
        <Toaster position="top-right" toastOptions={{ duration: 4000, style: { fontFamily: "IBM Plex Sans, sans-serif" } }} />
      </ThemeProvider>
    </Provider>
  );
}
