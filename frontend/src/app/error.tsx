"use client";
import { Button } from "@mui/material";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center" role="alert">
      <h1 className="font-serif text-4xl">Something went wrong</h1>
      <p className="text-ink-soft max-w-md">The page hit an unexpected error. Your documents are safe. Try again.</p>
      <Button variant="contained" onClick={reset}>Try again</Button>
    </main>
  );
}
