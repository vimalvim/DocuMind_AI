import { sanitizeDocumentChunkForPrompt } from './guardrails.ts';
import type { DataStore } from './store.ts';
import type { CitationItem, DocumentChunkRecord } from './types.ts';

export interface ScoredChunk {
  chunk: DocumentChunkRecord;
  score: number;
}

export interface VectorStoreAdapter {
  readonly mode: 'lexical_bm25' | 'opensearch_knn';
  searchForUser(params: {
    userId: string;
    query: string;
    topK: number;
    documentIds?: string[];
  }): Promise<ScoredChunk[]>;
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
  'in', 'is', 'it', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were', 'what',
  'when', 'where', 'which', 'who', 'why', 'will', 'with', 'how', 'can', 'does', 'do',
  'this', 'these', 'those', 'their', 'about', 'into', 'your', 'our',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
}

export class LexicalBm25Retriever implements VectorStoreAdapter {
  // Explicitly labeled lexical_bm25 — never falsely labeled as semantic dense vector search.
  readonly mode = 'lexical_bm25' as const;

  constructor(private readonly store: DataStore) {}

  async searchForUser(params: {
    userId: string;
    query: string;
    topK: number;
    documentIds?: string[];
  }): Promise<ScoredChunk[]> {
    const chunks = this.store.getAllChunksForUser(params.userId, params.documentIds);
    if (chunks.length === 0) return [];

    const queryTokens = tokenize(params.query);
    if (queryTokens.length === 0) return [];

    const docTokensList = chunks.map((c) => tokenize(c.content));
    const totalDocs = chunks.length;
    const avgDocLen =
      docTokensList.reduce((sum, toks) => sum + toks.length, 0) / Math.max(1, totalDocs);

    // Document frequencies
    const df = new Map<string, number>();
    const uniqueQueryTokens = Array.from(new Set(queryTokens));
    for (const qTok of uniqueQueryTokens) {
      let count = 0;
      for (const dToks of docTokensList) {
        if (dToks.includes(qTok)) count++;
      }
      df.set(qTok, count);
    }

    const k1 = 1.5;
    const b = 0.75;
    const lowerQuery = params.query.toLowerCase();

    const scored: ScoredChunk[] = chunks.map((chunk, idx) => {
      const dToks = docTokensList[idx];
      const docLen = Math.max(1, dToks.length);
      const tfMap = new Map<string, number>();
      for (const tok of dToks) {
        tfMap.set(tok, (tfMap.get(tok) || 0) + 1);
      }

      let bm25 = 0;
      let matchedTerms = 0;
      for (const qTok of uniqueQueryTokens) {
        const tf = tfMap.get(qTok) || 0;
        if (tf === 0) continue;
        matchedTerms++;
        const docFreq = df.get(qTok) || 0;
        const idf = Math.log(1 + (totalDocs - docFreq + 0.5) / (docFreq + 0.5));
        const denom = tf + k1 * (1 - b + (b * docLen) / Math.max(1, avgDocLen));
        bm25 += idf * ((tf * (k1 + 1)) / denom);
      }

      // Normalize to [0, 1] combining coverage + BM25 magnitude + exact phrase boost
      const coverage = matchedTerms / uniqueQueryTokens.length;
      const phraseBoost = lowerQuery.length >= 6 && chunk.content.toLowerCase().includes(lowerQuery) ? 0.25 : 0;
      const bm25Norm = 1 - Math.exp(-bm25 / 2.2);
      const combinedScore = matchedTerms === 0 ? 0 : Math.min(1, 0.55 * coverage + 0.45 * bm25Norm + phraseBoost);

      return { chunk, score: Number(combinedScore.toFixed(4)) };
    });

    return scored
      .filter((item) => item.score > 0)
      .sort((a, bScore) => bScore.score - a.score)
      .slice(0, params.topK);
  }
}

export function assembleContextWithinBudget(params: {
  scoredChunks: ScoredChunk[];
  minRelevanceScore: number;
  tokenBudget: number;
}): {
  selected: ScoredChunk[];
  citations: CitationItem[];
  contextText: string;
  insufficientEvidence: boolean;
} {
  const qualifying = params.scoredChunks.filter((s) => s.score >= params.minRelevanceScore);
  if (qualifying.length === 0) {
    return {
      selected: [],
      citations: [],
      contextText: '',
      insufficientEvidence: true,
    };
  }

  const selected: ScoredChunk[] = [];
  let usedTokens = 0;

  for (const item of qualifying) {
    const nextTokens = item.chunk.token_estimate + 32;
    if (selected.length > 0 && usedTokens + nextTokens > params.tokenBudget) {
      break;
    }
    selected.push(item);
    usedTokens += nextTokens;
  }

  const citations: CitationItem[] = selected.map((item) => ({
    document_id: item.chunk.document_id,
    filename: item.chunk.filename,
    page_number: item.chunk.page_number,
    chunk_index: item.chunk.chunk_index,
    chunk_id: item.chunk.id,
    relevance_score: item.score,
    excerpt: item.chunk.content.slice(0, 280) + (item.chunk.content.length > 280 ? '...' : ''),
  }));

  const contextText = selected
    .map((item, i) => {
      const safeContent = sanitizeDocumentChunkForPrompt(item.chunk.content);
      return `[${i + 1}] Source: ${item.chunk.filename} | Page: ${item.chunk.page_number} | Chunk: ${item.chunk.chunk_index} | Score: ${item.score}\n<document_excerpt>\n${safeContent}\n</document_excerpt>`;
    })
    .join('\n\n');

  return {
    selected,
    citations,
    contextText,
    insufficientEvidence: false,
  };
}

// Validated document_search tool strictly restricted to authenticated user's documents
export async function executeDocumentSearchTool(params: {
  retriever: VectorStoreAdapter;
  authenticatedUserId: string;
  query: string;
  topK: number;
  documentIds?: string[];
}): Promise<ScoredChunk[]> {
  const boundedTopK = Math.max(1, Math.min(10, params.topK));
  return params.retriever.searchForUser({
    userId: params.authenticatedUserId,
    query: params.query.trim(),
    topK: boundedTopK,
    documentIds: params.documentIds,
  });
}
