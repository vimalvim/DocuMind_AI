import type { Metadata } from "next";
import { Suspense } from "react";
import ChatWorkspace from "@/components/ChatWorkspace";

export const metadata: Metadata = { title: "Chat" };

export default function ChatPage() {
  return <Suspense><ChatWorkspace /></Suspense>;
}
