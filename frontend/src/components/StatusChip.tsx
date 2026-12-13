import { Chip, CircularProgress } from "@mui/material";
import type { DocStatus } from "@/lib/types";

const MAP: Record<DocStatus, { label: string; color: "default" | "success" | "error" | "warning" }> = {
  processing: { label: "Indexing", color: "warning" },
  ready: { label: "Ready", color: "success" },
  failed: { label: "Failed", color: "error" },
};

export default function StatusChip({ status }: { status: DocStatus }) {
  const m = MAP[status];
  return (
    <Chip size="small" variant="outlined" color={m.color} label={m.label}
      icon={status === "processing" ? <CircularProgress size={12} color="inherit" aria-hidden /> : undefined} />
  );
}
