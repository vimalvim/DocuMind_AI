import Link from "next/link";

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen grid lg:grid-cols-[1fr_minmax(420px,520px)]">
      <section className="hidden lg:flex flex-col justify-between bg-ink text-white p-12" aria-hidden>
        <Link href="/" className="font-serif text-2xl no-underline">DocuMind</Link>
        <blockquote className="max-w-md">
          <p className="font-serif text-3xl leading-snug">
            “Employees may work remotely <span className="bg-mark text-ink px-1">up to three days per week</span> after probation.”
          </p>
          <footer className="mt-4 text-sm text-white/70">remote_work_policy.pdf, page 1</footer>
        </blockquote>
        <p className="text-sm text-white/60">Every answer points back to the page it came from.</p>
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Link href="/" className="lg:hidden font-serif text-2xl no-underline block mb-8">DocuMind</Link>
          <h1 className="font-serif text-4xl mb-2">{title}</h1>
          <p className="text-ink-soft mb-8">{subtitle}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
