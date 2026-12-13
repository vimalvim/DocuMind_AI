import fs from "fs";
import path from "path";

const SCREENSHOT_CHECKLIST = [
  {
    name: "01_landing_page.png",
    path: "/",
    description: "Public landing page with 3-zone header and hero split",
  },
  {
    name: "02_signup_and_auth.png",
    path: "/",
    description: "Formik + Yup validated Sign Up / Sign In views",
  },
  {
    name: "03_document_library.png",
    path: "/",
    description:
      "Document ingestion dropzone, configurable chunking, and table",
  },
  {
    name: "04_grounded_chat_citations.png",
    path: "/",
    description: "RAG chat answer with clickable citations and tool trace",
  },
  {
    name: "05_insufficient_evidence.png",
    path: "/",
    description: "Unrelated query triggering insufficient-evidence refusal",
  },
  {
    name: "06_profile_rbac_openapi.png",
    path: "/",
    description:
      "Analyst profile, RBAC 403 check, and OpenAPI endpoint catalog",
  },
];

async function main() {
  const outDir = path.resolve(process.cwd(), "screenshots");
  fs.mkdirSync(outDir, { recursive: true });

  let playwright;
  try {
    playwright = await import("playwright");
  } catch {
    console.log("Playwright is not installed. Manual screenshot checklist:");
    for (const item of SCREENSHOT_CHECKLIST) {
      console.log(`- ${item.name}: ${item.description}`);
    }
    return;
  }

  const baseUrl = process.env.APP_URL || "http://localhost:3000";
  const browser = await playwright.chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.screenshot({
    path: path.join(outDir, "01_landing_page.png"),
    fullPage: true,
  });

  const demoBtn = page.getByRole("button", { name: /Try Demo Sandbox/i });
  if (await demoBtn.isVisible()) {
    await demoBtn.click();
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: path.join(outDir, "03_document_library.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: /Ask Documents/i }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /What authentication/i }).click();
    await page.waitForTimeout(1200);
    await page.screenshot({
      path: path.join(outDir, "04_grounded_chat_citations.png"),
      fullPage: true,
    });
  }

  await browser.close();
  console.log(`Screenshots saved to ${outDir}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
