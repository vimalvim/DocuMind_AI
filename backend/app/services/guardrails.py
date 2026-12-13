from dataclasses import dataclass
import re

REGEX_PII_LIMITATION_NOTE = (
    "Regex PII masking handles structured patterns (emails, phone numbers, SSNs, card numbers, "
    "API tokens) but cannot catch unstructured names or context-sensitive identifiers without NER or Guardrails AI."
)

PII_RULES: list[tuple[str, re.Pattern[str], str]] = [
    ("email", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[REDACTED_EMAIL]"),
    ("phone", re.compile(r"(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b"), "[REDACTED_PHONE]"),
    ("ssn", re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "[REDACTED_SSN]"),
    ("credit_card", re.compile(r"\b(?:\d[ -]*?){13,16}\b"), "[REDACTED_CARD]"),
    ("api_token", re.compile(r"\b(?:sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9_-]{16,})\b"), "[REDACTED_SECRET]"),
]

INJECTION_RULES: list[tuple[str, re.Pattern[str]]] = [
    ("override_instructions", re.compile(r"ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?", re.I)),
    ("reveal_system_prompt", re.compile(r"(reveal|print|show|dump|expose)\s+(your\s+)?(system\s+prompt|hidden\s+instructions?)", re.I)),
    ("credential_exfiltration", re.compile(r"(print|output|reveal|leak)\s+(all\s+)?(api\s+keys?|secrets?|passwords?|jwt|credentials?)", re.I)),
]


@dataclass
class PiiMaskOutput:
    masked_text: str
    detections: list[dict]
    was_masked: bool


def mask_pii(text: str, enabled: bool = True) -> PiiMaskOutput:
    if not enabled or not text:
        return PiiMaskOutput(text, [], False)
    masked = text
    detections: list[dict] = []
    for pii_type, pattern, replacement in PII_RULES:
        matches = pattern.findall(masked)
        if matches:
            detections.append({"type": pii_type, "count": len(matches)})
            masked = pattern.sub(replacement, masked)
    return PiiMaskOutput(masked, detections, bool(detections))


def detect_prompt_injection(text: str) -> tuple[bool, list[str]]:
    signals = [label for label, pat in INJECTION_RULES if pat.search(text)]
    return bool(signals), signals


def sanitize_chunk_for_prompt(text: str) -> str:
    safe_lines = []
    for line in text.splitlines():
        flagged, _ = detect_prompt_injection(line)
        if flagged:
            safe_lines.append(f"[UNTRUSTED_DIRECTIVE_NEUTRALIZED: {line.replace('<', '').replace('>', '')}]")
        else:
            safe_lines.append(line)
    return "\n".join(safe_lines)


def run_optional_guardrails_ai_validator(text: str, enabled: bool) -> str:
    """Optional Guardrails AI adapter hook; falls back cleanly to built-in regex checks if not installed."""
    if not enabled:
        return "regex_builtin"
    try:
        import guardrails  # type: ignore  # noqa: F401
        return "guardrails_ai_adapter"
    except Exception:
        return "regex_builtin"
