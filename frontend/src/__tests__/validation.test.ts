import { loginSchema, questionSchema, signupSchema, validateFile } from "@/lib/validation";
import { formatBytes, percent, splitCitations } from "@/lib/format";

describe("auth validation", () => {
  it("requires a valid email and a password to sign in", async () => {
    await expect(loginSchema.validate({ email: "nope", password: "x" })).rejects.toThrow("valid email");
    await expect(loginSchema.validate({ email: "a@b.co", password: "" })).rejects.toThrow("password");
    await expect(loginSchema.isValid({ email: "a@b.co", password: "x" })).resolves.toBe(true);
  });

  it("enforces the same password rules as the API", async () => {
    const base = { full_name: "Ada", email: "ada@x.io", confirm: "" };
    await expect(signupSchema.validate({ ...base, password: "short1", confirm: "short1" })).rejects.toThrow("at least 8");
    await expect(signupSchema.validate({ ...base, password: "onlyletters", confirm: "onlyletters" })).rejects.toThrow("number");
    await expect(signupSchema.validate({ ...base, password: "12345678", confirm: "12345678" })).rejects.toThrow("letter");
    await expect(signupSchema.validate({ ...base, password: "Passw0rd1", confirm: "different1" })).rejects.toThrow("do not match");
    await expect(signupSchema.isValid({ ...base, password: "Passw0rd1", confirm: "Passw0rd1" })).resolves.toBe(true);
  });

  it("limits question length", async () => {
    await expect(questionSchema.validate({ question: "   " })).rejects.toThrow();
    await expect(questionSchema.validate({ question: "x".repeat(2001) })).rejects.toThrow("2,000");
    await expect(questionSchema.isValid({ question: "What is the policy?" })).resolves.toBe(true);
  });
});

describe("validateFile", () => {
  it("accepts pdf and txt within the size limit", () => {
    expect(validateFile({ name: "a.pdf", size: 1000 })).toBeNull();
    expect(validateFile({ name: "NOTES.TXT", size: 1000 })).toBeNull();
  });
  it("rejects other types, empty files and oversize files", () => {
    expect(validateFile({ name: "a.exe", size: 10 })).toMatch(/only PDF and TXT/);
    expect(validateFile({ name: "noext", size: 10 })).toMatch(/only PDF and TXT/);
    expect(validateFile({ name: "a.txt", size: 0 })).toMatch(/empty/);
    expect(validateFile({ name: "a.pdf", size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
  });
});

describe("format helpers", () => {
  it("splits citations from text", () => {
    expect(splitCitations("Up to three days [S1] and more [S2].")).toEqual([
      { type: "text", value: "Up to three days " }, { type: "cite", value: "S1" },
      { type: "text", value: " and more " }, { type: "cite", value: "S2" }, { type: "text", value: "." }]);
  });
  it("formats sizes and scores", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(percent(0.497)).toBe("50%");
    expect(percent(5)).toBe("100%");
  });
});
