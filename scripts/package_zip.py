from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent.parent
OUTPUT_ZIP = ROOT / "documind-ai-project.zip"

INCLUDE_FILES = [
    "README.md",
    "ARCHITECTURE.md",
    "SETUP.md",
    ".env.example",
    ".gitignore",
    "docker-compose.yml",
    "package.json",
    "tsconfig.json",
    "vite.config.ts",
    "vitest.config.ts",
    "index.html",
    "metadata.json",
    "server.ts",
]

INCLUDE_DIRS = [
    "server",
    "src",
    "tests",
    "scripts",
    "backend",
    "frontend",
]

SKIP_PARTS = {
    "node_modules",
    "dist",
    ".next",
    ".git",
    "__pycache__",
    ".pytest_cache",
    ".venv",
    "venv",
}

SKIP_FILES = {
    ".env",
    "documind-ai-project.zip",
    "test_documind.db",
}


def should_skip(path: Path) -> bool:
    if path.name in SKIP_FILES or path.suffix in {".pyc", ".pyo", ".db", ".zip"}:
        return True
    return any(part in SKIP_PARTS for part in path.parts)


def build_zip() -> int:
    count = 0
    with zipfile.ZipFile(OUTPUT_ZIP, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in INCLUDE_FILES:
            fp = ROOT / rel
            if fp.is_file() and not should_skip(fp):
                zf.write(fp, arcname=f"documind-ai/{rel}")
                count += 1

        for dir_name in INCLUDE_DIRS:
            base = ROOT / dir_name
            if not base.is_dir():
                continue
            for item in sorted(base.rglob("*")):
                if item.is_file() and not should_skip(item):
                    rel_path = item.relative_to(ROOT)
                    zf.write(item, arcname=f"documind-ai/{rel_path.as_posix()}")
                    count += 1
    return count


if __name__ == "__main__":
    total = build_zip()
    print(f"Packaged {total} files into {OUTPUT_ZIP.name} ({OUTPUT_ZIP.stat().st_size} bytes)")
