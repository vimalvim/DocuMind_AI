import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="font-serif text-4xl">We can&apos;t find that page</h1>
      <p className="text-ink-soft max-w-md">The link may be out of date. Head back to your documents or the home page.</p>
      <Link href="/dashboard" className="text-teal font-semibold underline">Go to your documents</Link>
    </main>
  );
}
