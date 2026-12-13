import type { Metadata } from "next";
import { Suspense } from "react";
import AuthLayout from "@/components/AuthLayout";
import { LoginForm } from "@/components/AuthForms";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <AuthLayout title="Sign in" subtitle="Pick up where you left off.">
      <Suspense><LoginForm /></Suspense>
    </AuthLayout>
  );
}
