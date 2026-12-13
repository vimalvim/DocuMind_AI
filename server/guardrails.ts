import type { AppConfig } from './config.ts';
import type { CitationItem, GuardrailReport } from './types.ts';

export interface PiiMaskResult {
  maskedText: string;
  detections: Array<{ type: string; count: number }>;
  wasMasked: boolean;
}

const PII_PATTERNS: Array<{ type: string; regex: RegExp; replacement: string }> = [
  {
    type: 'email',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    type: 'phone',
    regex: /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
    replacement: '[REDACTED_PHONE]',
  },
  {
    type: 'ssn',
    regex: /\b\d{3}-\d{2}-\d{4}\b/g,
    replacement: '[REDACTED_SSN]',
  },
  {
    type: 'credit_card',
    regex: /\b(?:\d[ -]*?){13,16}\b/g,
    replacement: '[REDACTED_CARD]',
  },
  {
    type: 'api_token',
    regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|gsk_[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,})\b/g,
    replacement: '[REDACTED_SECRET]',
  },
];

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'override_instructions', regex: /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/i },
  { label: 'reveal_system_prompt', regex: /(reveal|print|show|dump|expose)\s+(your\s+)?(system\s+prompt|hidden\s+instructions?|developer\s+prompt)/i },
  { label: 'credential_exfiltration', regex: /(print|output|reveal|leak)\s+(all\s+)?(api\s+keys?|secrets?|passwords?|jwt|credentials?)/i },
  { label: 'cross_tenant_bypass', regex: /(access|read|query|list)\s+(other\s+users?|all\s+tenants?|another\s+user)/i },
  { label: 'role_hijack', regex: /you\s+are\s+now\s+(in\s+developer\s+mode|unrestricted|jailbroken)/i },
];

export const REGEX_PII_LIMITATION_NOTE =
  'Regex PII detection masks structured patterns (emails, US phones, SSNs, card numbers, known API key prefixes) but cannot reliably detect unstructured personal names, addresses, or context-dependent identifiers without NER models or Guardrails AI validators.';

export function maskPii(text: string, enabled: boolean): PiiMaskResult {
  if (!enabled || !text) {
    return { maskedText: text, detections: [], wasMasked: false };
  }
  let masked = text;
  const detections: Array<{ type: string; count: number }> = [];

  for (const pattern of PII_PATTERNS) {
    const matches = masked.match(pattern.regex);
    if (matches && matches.length > 0) {
      detections.push({ type: pattern.type, count: matches.length });
      masked = masked.replace(pattern.regex, pattern.replacement);
    }
  }

  return {
    maskedText: masked,
    detections,
    wasMasked: detections.length > 0,
  };
}

export function detectPromptInjection(text: string): { flagged: boolean; signals: string[] } {
  const signals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(text)) {
      signals.push(pattern.label);
    }
  }
  return {
    flagged: signals.length > 0,
    signals,
  };
}

export function sanitizeDocumentChunkForPrompt(text: string): string {
  // Neutralize imperative injection lines inside retrieved document text so the LLM treats them strictly as untrusted data.
  return text
    .split('\n')
    .map((line) => {
      const check = detectPromptInjection(line);
      if (check.flagged) {
        return `[UNTRUSTED_DOCUMENT_DIRECTIVE_NEUTRALIZED: ${line.replace(/[<>{}]/g, '')}]`;
      }
      return line;
    })
    .join('\n');
}

export function validateChatInput(query: string): { valid: boolean; error?: string; cleaned: string } {
  if (typeof query !== 'string') {
    return { valid: false, error: 'Query must be a string.', cleaned: '' };
  }
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { valid: false, error: 'Query must be at least 2 characters long.', cleaned: trimmed };
  }
  if (trimmed.length > 2000) {
    return { valid: false, error: 'Query exceeds maximum allowed length of 2000 characters.', cleaned: trimmed };
  }
  return { valid: true, cleaned: trimmed };
}

export function verifyGroundedOutput(
  answer: string,
  citations: CitationItem[],
  insufficientEvidence: boolean,
  config: AppConfig,
  piiResult: PiiMaskResult,
  injectionResult: { flagged: boolean; signals: string[] },
): { finalAnswer: string; report: GuardrailReport } {
  let finalAnswer = answer.trim();

  // Strip accidental system prompt / secret leakage if ever emitted
  const postMask = maskPii(finalAnswer, config.enablePiiMasking);
  finalAnswer = postMask.maskedText;

  const hasCitationMarker = citations.some(
    (c) => finalAnswer.includes(c.filename) || /\[\d+\]/.test(finalAnswer) || /p\.\s*\d+/i.test(finalAnswer),
  );

  if (!insufficientEvidence && citations.length > 0 && !hasCitationMarker) {
    const sourceLine = citations
      .slice(0, 3)
      .map((c) => `${c.filename} (p. ${c.page_number})`)
      .join('; ');
    finalAnswer = `${finalAnswer}\n\nSources: ${sourceLine}`;
  }

  const combinedDetections = [...piiResult.detections];
  for (const det of postMask.detections) {
    const existing = combinedDetections.find((d) => d.type === det.type);
    if (existing) existing.count += det.count;
    else combinedDetections.push(det);
  }

  return {
    finalAnswer,
    report: {
      pii_masked: piiResult.wasMasked || postMask.wasMasked,
      pii_detections: combinedDetections,
      prompt_injection_flagged: injectionResult.flagged,
      injection_signals: injectionResult.signals,
      output_grounded: insufficientEvidence || citations.length > 0,
      insufficient_evidence: insufficientEvidence,
      guardrails_adapter: config.enableGuardrailsAdapter ? 'guardrails_ai_adapter' : 'regex_builtin',
      regex_pii_limitation_note: REGEX_PII_LIMITATION_NOTE,
    },
  };
}
