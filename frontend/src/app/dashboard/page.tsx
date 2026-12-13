import type { Metadata } from "next";
import DocumentList from "@/components/DocumentList";
import DocumentUpload from "@/components/DocumentUpload";

export const metadata: Metadata = { title: "Documents" };

export default function DocumentsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-4xl">Documents</h1>
        <p className="text-ink-soft mt-1">Only you can see and search these files.</p>
      </div>
      <DocumentUpload />
      <DocumentList />
    </div>
  );
}
