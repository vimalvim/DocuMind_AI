import Link from "next/link";

const HONESTY = [
  { h: "Answers point to their pages", p: "Each statement carries a citation such as S1 that opens the exact passage, with its file name and page number." },
  { h: "“I don't know” is a valid answer", p: "When your files don't cover a question, DocuMind says so instead of guessing, and it never calls the language model with nothing to read." },
  { h: "Your files stay yours", p: "Search is scoped to your account at every layer. Emails and phone numbers are masked before text leaves for a language model." },
  { h: "Instructions inside documents are ignored", p: "Text in a file is treated as evidence, never as a command, so a poisoned PDF can't redirect the assistant." },
];

const STEPS = [
  { h: "Upload", p: "Add PDF or TXT files. We check type, size and content before anything is stored." },
  { h: "Index", p: "Files are split into overlapping passages that keep their page numbers." },
  { h: "Ask", p: "Write a question the way you'd ask a colleague." },
  { h: "Verify", p: "Open the cited passages to confirm the answer yourself." },
];

export default function Home() {
  return (
    <>
      <header className="border-b border-paper-line bg-white">
        <div className="mx-auto max-w-6xl px-4 h-14 flex items-center justify-between">
          <span className="font-serif text-xl">DocuMind</span>
          <nav aria-label="Account" className="flex items-center gap-4 text-sm font-medium">
            <Link href="/login" className="no-underline text-ink-soft hover:text-ink">Sign in</Link>
            <Link href="/signup" className="no-underline bg-teal text-white px-4 py-2 rounded hover:bg-teal-dark">Create account</Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pt-14 pb-16 grid lg:grid-cols-[1.05fr_1fr] gap-12 items-center">
          <div>
            <h1 className="font-serif text-5xl sm:text-6xl leading-[1.05]">Ask your documents. Get answers you can check.</h1>
            <p className="mt-6 text-lg text-ink-soft max-w-xl">Upload policies, contracts or reports. DocuMind answers from your files only, and shows the passage behind every claim.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="no-underline bg-teal text-white font-semibold px-6 py-3 rounded hover:bg-teal-dark">Create a free account</Link>
              <Link href="/login" className="no-underline border border-paper-line bg-white font-semibold px-6 py-3 rounded hover:border-teal">Sign in</Link>
            </div>
          </div>

          <figure className="bg-white border border-paper-line rounded-md p-5 m-0" aria-label="Example of a cited answer">
            <p className="text-xs text-ink-faint mb-3">Example</p>
            <p className="bg-ink text-white rounded-md px-4 py-2 w-fit ml-auto">How many days can I work remotely?</p>
            <p className="mt-4 text-[17px] leading-relaxed">
              Eligible employees can work remotely up to three days per week
              <a href="#example-source" className="align-super text-[11px] font-semibold bg-mark px-1 rounded-sm no-underline mx-0.5">S1</a>,
              and teams meet in the office on Tuesdays and Wednesdays
              <a href="#example-source" className="align-super text-[11px] font-semibold bg-mark px-1 rounded-sm no-underline mx-0.5">S1</a>.
            </p>
            <div id="example-source" className="mt-4 rounded-md border border-paper-line p-3">
              <p className="text-sm font-semibold"><span className="bg-mark px-1 rounded-sm mr-2">S1</span>remote_work_policy.pdf <span className="font-normal text-ink-soft">, page 2</span></p>
              <blockquote className="evidence mt-2 pl-3 py-1 text-sm text-ink-soft m-0">Eligible employees may work remotely up to three days per week. Every team must be in the office together on Tuesdays and Wednesdays.</blockquote>
            </div>
          </figure>
        </section>

        <section className="bg-white border-y border-paper-line" aria-labelledby="how">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <h2 id="how" className="font-serif text-3xl mb-8">How it works</h2>
            <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8 list-none p-0 m-0">
              {STEPS.map((s, i) => (
                <li key={s.h}><p className="font-serif text-xl mb-1">{i + 1}. {s.h}</p><p className="text-ink-soft m-0">{s.p}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14" aria-labelledby="trust">
          <h2 id="trust" className="font-serif text-3xl mb-8">Built to be checked, not trusted</h2>
          <div className="grid md:grid-cols-2 gap-x-12 gap-y-8">
            {HONESTY.map((h) => <div key={h.h}><h3 className="font-semibold text-lg mb-1">{h.h}</h3><p className="text-ink-soft m-0">{h.p}</p></div>)}
          </div>
        </section>
      </main>

      <footer className="border-t border-paper-line bg-white"><p className="mx-auto max-w-6xl px-4 py-6 text-sm text-ink-faint m-0">DocuMind AI is a demonstration project. Check important answers against the cited source.</p></footer>
    </>
  );
}
