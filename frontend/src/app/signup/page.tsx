import type { Metadata } from "next";
import AuthLayout from "@/components/AuthLayout";
import { SignupForm } from "@/components/AuthForms";

export const metadata: Metadata = { title: "Create your account" };

export default function SignupPage() {
  return (
    <AuthLayout title="Create your account" subtitle="Upload a document and ask your first question in a minute.">
      <SignupForm />
    </AuthLayout>
  );
}
