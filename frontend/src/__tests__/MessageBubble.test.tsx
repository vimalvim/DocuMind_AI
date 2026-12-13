import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageBubble from "@/components/MessageBubble";
import type { Message } from "@/lib/types";

const source = { source_id: "S1", document_id: "d1", filename: "policy.pdf", page_number: 3, chunk_index: 0, score: 0.62, snippet: "Up to three days per week." };
const base: Message = { id: "m1", role: "assistant", content: "", sources: [], meta: { answer_status: "answered" }, created_at: "2026-01-01T00:00:00Z", retrievalMode: "lexical", question: "How many days?" };

describe("MessageBubble", () => {
  it("renders citation links and the cited source with file and page", () => {
    render(<MessageBubble message={{ ...base, content: "Up to three days [S1].", sources: [source] }} />);
    expect(screen.getByLabelText("Source 1")).toHaveAttribute("href", "#src-m1-S1");
    expect(screen.getByText(/policy.pdf/)).toBeInTheDocument();
    expect(screen.getByText(/page 3/)).toBeInTheDocument();
    expect(screen.getByText("62% match")).toBeInTheDocument();
    expect(screen.getByText("Keyword search")).toBeInTheDocument();
  });

  it("explains insufficient evidence instead of showing an answer", () => {
    render(<MessageBubble message={{ ...base, content: "I could not find enough evidence in your documents to answer that.", meta: { answer_status: "insufficient_evidence" } }} />);
    expect(screen.getByText(/Not enough evidence/)).toBeInTheDocument();
    expect(screen.queryByText("Sources")).not.toBeInTheDocument();
  });

  it("offers a retry when the language model failed and still shows passages", async () => {
    const onRetry = jest.fn();
    render(<MessageBubble onRetry={onRetry} message={{ ...base, content: "x", sources: [source], meta: { answer_status: "llm_error" } }} />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledWith("How many days?");
    expect(screen.getByText("Passages")).toBeInTheDocument();
  });

  it("renders the user's own message as plain text, never as HTML", () => {
    render(<MessageBubble message={{ ...base, role: "user", content: "<img src=x onerror=alert(1)>", sources: null, meta: null }} />);
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
