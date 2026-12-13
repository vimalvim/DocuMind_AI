import crypto from 'crypto';
import path from 'path';

export type LlmProvider = 'groq' | 'ollama' | 'gemini' | 'none';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  dataFilePath: string;
  storageDir: string;
  maxUploadMb: number;
  defaultChunkSize: number;
  defaultChunkOverlap: number;
  topK: number;
  minRelevanceScore: number;
  contextTokenBudget: number;
  llmProvider: LlmProvider;
  groqApiKey: string;
  groqModel: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  geminiApiKey: string;
  geminiModel: string;
  enableDevDemo: boolean;
  enableStrandsAdapter: boolean;
  enableGuardrailsAdapter: boolean;
  enablePiiMasking: boolean;
  loginRateLimitMax: number;
  chatRateLimitMax: number;
  rateLimitWindowMs: number;
}

const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function resolveLlmProvider(): LlmProvider {
  const explicit = (process.env.LLM_PROVIDER || '').trim().toLowerCase();
  if (explicit === 'groq' || explicit === 'ollama' || explicit === 'gemini' || explicit === 'none') {
    return explicit;
  }
  if (process.env.GROQ_API_KEY) return 'groq';
  if (process.env.OLLAMA_BASE_URL) return 'ollama';
  return 'none';
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const baseDataDir = path.resolve(process.env.DATA_DIR || '/tmp/documind-data');

  return {
    port: parsePositiveInt(process.env.PORT, 3000),
    nodeEnv,
    jwtSecret: process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
      ? process.env.JWT_SECRET.trim()
      : EPHEMERAL_JWT_SECRET,
    jwtExpiresInSeconds: parsePositiveInt(process.env.JWT_EXPIRES_IN_SECONDS, 60 * 60 * 8),
    dataFilePath: path.join(baseDataDir, 'store.json'),
    storageDir: path.join(baseDataDir, 'uploads'),
    maxUploadMb: parsePositiveInt(process.env.MAX_UPLOAD_MB, 10),
    defaultChunkSize: parsePositiveInt(process.env.CHUNK_SIZE, 700),
    defaultChunkOverlap: parseNonNegativeInt(process.env.CHUNK_OVERLAP, 120),
    topK: parsePositiveInt(process.env.RETRIEVAL_TOP_K, 5),
    minRelevanceScore: Number.parseFloat(process.env.MIN_RELEVANCE_SCORE || '0.18') || 0.18,
    contextTokenBudget: parsePositiveInt(process.env.CONTEXT_TOKEN_BUDGET, 2400),
    llmProvider: resolveLlmProvider(),
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || '',
    ollamaModel: process.env.OLLAMA_MODEL || 'llama3.2',
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    enableDevDemo: nodeEnv !== 'production' && process.env.ENABLE_DEV_DEMO !== 'false',
    enableStrandsAdapter: process.env.ENABLE_STRANDS_ADAPTER === 'true',
    enableGuardrailsAdapter: process.env.ENABLE_GUARDRAILS_ADAPTER === 'true',
    enablePiiMasking: process.env.ENABLE_PII_MASKING !== 'false',
    loginRateLimitMax: parsePositiveInt(process.env.LOGIN_RATE_LIMIT_MAX, 10),
    chatRateLimitMax: parsePositiveInt(process.env.CHAT_RATE_LIMIT_MAX, 25),
    rateLimitWindowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
  };
}
