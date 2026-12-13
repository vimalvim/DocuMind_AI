"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar, Button, CircularProgress, IconButton, Menu, MenuItem } from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import toast from "react-hot-toast";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchMe, logout } from "@/store/authSlice";

const NAV = [
  { href: "/dashboard", label: "Documents" },
  { href: "/dashboard/chat", label: "Chat" },
  { href: "/dashboard/profile", label: "Profile" },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const pathname = usePathname();
  const { user, status } = useAppSelector((s) => s.auth);
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);

  useEffect(() => { if (status === "idle") dispatch(fetchMe()); }, [status, dispatch]);
  useEffect(() => { if (status === "unauthenticated") router.replace(`/login?next=${encodeURIComponent(pathname)}`); }, [status, router, pathname]);

  if (status === "idle" || status === "loading" || !user) {
    return <div className="min-h-screen grid place-items-center" role="status" aria-label="Loading your workspace"><CircularProgress /></div>;
  }

  const signOut = async () => { await dispatch(logout()); toast.success("Signed out"); router.replace("/login"); };
  const isActive = (href: string) => (href === "/dashboard" ? pathname === href : pathname.startsWith(href));

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main" className="skip-link">Skip to content</a>
      <header className="bg-white border-b border-paper-line">
        <div className="mx-auto max-w-6xl px-4 h-14 flex items-center gap-6">
          <Link href="/dashboard" className="font-serif text-xl no-underline">DocuMind</Link>
          <nav aria-label="Main" className="hidden sm:flex gap-1 flex-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={isActive(n.href) ? "page" : undefined}
                className={`px-3 py-1.5 rounded no-underline text-sm font-medium ${isActive(n.href) ? "bg-teal-tint text-teal-dark" : "text-ink-soft hover:bg-paper"}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex-1 sm:hidden" />
          <span className="hidden md:inline text-sm text-ink-soft">{user.full_name}</span>
          <Avatar sx={{ width: 30, height: 30, bgcolor: "primary.main", fontSize: 14 }} aria-hidden>{user.full_name.charAt(0).toUpperCase()}</Avatar>
          <Button size="small" onClick={signOut} className="!hidden sm:!inline-flex">Sign out</Button>
          <IconButton className="sm:!hidden" aria-label="Open navigation menu" onClick={(e) => setAnchor(e.currentTarget)}><MenuIcon /></IconButton>
          <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
            {NAV.map((n) => <MenuItem key={n.href} component={Link} href={n.href} onClick={() => setAnchor(null)} selected={isActive(n.href)}>{n.label}</MenuItem>)}
            <MenuItem onClick={signOut}>Sign out</MenuItem>
          </Menu>
        </div>
      </header>
      <main id="main" className="flex-1 mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
