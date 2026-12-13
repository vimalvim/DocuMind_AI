"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useFormik } from "formik";
import { Alert, Button, TextField } from "@mui/material";
import toast from "react-hot-toast";
import { loginSchema, signupSchema } from "@/lib/validation";
import { useAppDispatch } from "@/store/hooks";
import { login, signup, type SerializedError } from "@/store/authSlice";

function describe(err: SerializedError): string {
  if (err.code === "rate_limited") return `Too many attempts. Try again in ${err.retryAfter ?? 60} seconds.`;
  if (err.code === "invalid_credentials") return "Incorrect email or password.";
  return err.message;
}

function safeNext(next: string | null): string {
  return next && next.startsWith("/dashboard") ? next : "/dashboard"; // never redirect off-site
}

export function LoginForm() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [formError, setFormError] = useState<string | null>(null);

  const f = useFormik({
    initialValues: { email: "", password: "" },
    validationSchema: loginSchema,
    onSubmit: async (values) => {
      setFormError(null);
      const res = await dispatch(login({ email: values.email.trim(), password: values.password }));
      if (login.fulfilled.match(res)) {
        toast.success("Signed in");
        router.replace(next);
      } else {
        setFormError(describe(res.payload as SerializedError));
      }
    },
  });

  return (
    <form onSubmit={f.handleSubmit} noValidate className="flex flex-col gap-4" aria-describedby={formError ? "form-error" : undefined}>
      {formError && <Alert id="form-error" severity="error" role="alert">{formError}</Alert>}
      <TextField label="Email address" name="email" type="email" autoComplete="email" autoFocus fullWidth
        value={f.values.email} onChange={f.handleChange} onBlur={f.handleBlur}
        error={f.touched.email && Boolean(f.errors.email)} helperText={f.touched.email && f.errors.email} />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" fullWidth
        value={f.values.password} onChange={f.handleChange} onBlur={f.handleBlur}
        error={f.touched.password && Boolean(f.errors.password)} helperText={f.touched.password && f.errors.password} />
      <Button type="submit" variant="contained" size="large" disabled={f.isSubmitting}>{f.isSubmitting ? "Signing in…" : "Sign in"}</Button>
      <p className="text-sm text-ink-soft">New here? <Link href="/signup" className="text-teal font-semibold underline">Create an account</Link></p>
    </form>
  );
}

export function SignupForm() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const f = useFormik({
    initialValues: { full_name: "", email: "", password: "", confirm: "" },
    validationSchema: signupSchema,
    onSubmit: async (values, helpers) => {
      setFormError(null);
      const res = await dispatch(signup({ full_name: values.full_name.trim(), email: values.email.trim(), password: values.password }));
      if (signup.fulfilled.match(res)) {
        toast.success("Account created");
        router.replace("/dashboard");
        return;
      }
      const err = res.payload as SerializedError;
      if (err.code === "email_taken") helpers.setFieldError("email", "An account with this email already exists. Sign in instead.");
      else if (err.code === "validation_error" && Array.isArray(err.details)) {
        for (const d of err.details as { field: string; message: string }[]) helpers.setFieldError(d.field, d.message);
      } else setFormError(describe(err));
    },
  });
  const field = (name: "full_name" | "email" | "password" | "confirm") => ({
    name, value: f.values[name], onChange: f.handleChange, onBlur: f.handleBlur,
    error: f.touched[name] && Boolean(f.errors[name]), helperText: f.touched[name] && f.errors[name], fullWidth: true,
  });

  return (
    <form onSubmit={f.handleSubmit} noValidate className="flex flex-col gap-4">
      {formError && <Alert severity="error" role="alert">{formError}</Alert>}
      <TextField label="Full name" autoComplete="name" autoFocus {...field("full_name")} />
      <TextField label="Email address" type="email" autoComplete="email" {...field("email")} />
      <TextField label="Password" type="password" autoComplete="new-password" {...field("password")}
        helperText={(f.touched.password && f.errors.password) || "At least 8 characters, with a letter and a number"} />
      <TextField label="Repeat password" type="password" autoComplete="new-password" {...field("confirm")} />
      <Button type="submit" variant="contained" size="large" disabled={f.isSubmitting}>{f.isSubmitting ? "Creating account…" : "Create account"}</Button>
      <p className="text-sm text-ink-soft">Already registered? <Link href="/login" className="text-teal font-semibold underline">Sign in</Link></p>
    </form>
  );
}
