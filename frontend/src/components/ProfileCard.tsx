"use client";
import { useRouter } from "next/navigation";
import { Button, Chip } from "@mui/material";
import toast from "react-hot-toast";
import { formatDate } from "@/lib/format";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { logout } from "@/store/authSlice";

export default function ProfileCard() {
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const router = useRouter();
  if (!user) return null;
  const rows: [string, React.ReactNode][] = [
    ["Name", user.full_name], ["Email", user.email],
    ["Role", <Chip key="r" size="small" label={user.role === "admin" ? "Administrator" : "Member"} color={user.role === "admin" ? "primary" : "default"} variant="outlined" />],
    ["Member since", formatDate(user.created_at)],
  ];
  return (
    <div className="bg-white border border-paper-line rounded-md max-w-xl">
      <dl className="divide-y divide-paper-line">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[130px_1fr] gap-3 px-5 py-3 items-center"><dt className="text-sm text-ink-faint">{k}</dt><dd className="m-0 break-all">{v}</dd></div>
        ))}
      </dl>
      <div className="px-5 py-4 border-t border-paper-line flex items-center justify-between gap-4">
        <p className="text-sm text-ink-faint">Signing out ends this session on the server.</p>
        <Button variant="outlined" color="error" onClick={async () => { await dispatch(logout()); toast.success("Signed out"); router.replace("/login"); }}>Sign out</Button>
      </div>
    </div>
  );
}
