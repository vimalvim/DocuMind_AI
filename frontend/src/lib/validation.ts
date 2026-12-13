import * as Yup from "yup";

export const MAX_UPLOAD_MB = 10;
export const ALLOWED_EXTENSIONS = [".pdf", ".txt"];

export const loginSchema = Yup.object({
  email: Yup.string().trim().email("Enter a valid email address").required("Enter your email address"),
  password: Yup.string().required("Enter your password"),
});

export const signupSchema = Yup.object({
  full_name: Yup.string().trim().min(1).max(120, "Use 120 characters or fewer").required("Enter your name"),
  email: Yup.string().trim().email("Enter a valid email address").required("Enter your email address"),
  password: Yup.string()
    .min(8, "Use at least 8 characters")
    .max(128, "Use 128 characters or fewer")
    .matches(/[A-Za-z]/, "Include at least one letter")
    .matches(/\d/, "Include at least one number")
    .required("Create a password"),
  confirm: Yup.string().oneOf([Yup.ref("password")], "Passwords do not match").required("Repeat your password"),
});

export const questionSchema = Yup.object({
  question: Yup.string().trim().min(1, "Type a question").max(2000, "Keep questions under 2,000 characters").required("Type a question"),
});

/** Returns an error message, or null when the file is acceptable. The server re-validates everything. */
export function validateFile(file: Pick<File, "name" | "size">): string | null {
  const ext = file.name.includes(".") ? "." + file.name.split(".").pop()!.toLowerCase() : "";
  if (!ALLOWED_EXTENSIONS.includes(ext)) return `${file.name}: only PDF and TXT files are supported.`;
  if (file.size === 0) return `${file.name}: the file is empty.`;
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `${file.name}: files must be ${MAX_UPLOAD_MB} MB or smaller.`;
  return null;
}
