import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { extractText } from 'unpdf';
import type { DocumentChunkRecord, DocumentRecord } from './types.ts';

export interface StorageAdapter {
  save(userId: string, storageKey: string, buffer: Buffer): Promise<string>;
  delete(storageKey: string): Promise<void>;
}

export class LocalFileStorage implements StorageAdapter {
  private readonly baseDir: string;

  constructor(storageDir: string) {
    this.baseDir = path.resolve(storageDir);
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  private resolveSafePath(storageKey: string): string {
    const sanitizedKey = storageKey.replace(/^\/+/, '');
    const resolved = path.resolve(this.baseDir, sanitizedKey);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error('Invalid storage key path traversal attempt.');
    }
    return resolved;
  }

  async save(_userId: string, storageKey: string, buffer: Buffer): Promise<string> {
    const targetPath = this.resolveSafePath(storageKey);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, buffer);
    return storageKey;
  }

  async delete(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  }
}

export class IngestionValidationError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'application/octet-stream', // some browsers send octet-stream for .txt/.pdf; extension check still enforces type
]);

export function validateUploadedFile(params: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
  maxUploadMb: number;
}): { safeFilename: string; extension: '.pdf' | '.txt'; mimeType: string } {
  const rawName = path.basename(params.originalname || 'document.txt').replace(/[^\w.\- ]+/g, '_');
  const ext = path.extname(rawName).toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new IngestionValidationError(
      415,
      'UNSUPPORTED_FILE_TYPE',
      'Only PDF (.pdf) and plain text (.txt) files are supported.',
    );
  }

  const normalizedMime = (params.mimetype || '').split(';')[0].trim().toLowerCase();
  if (normalizedMime && !ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new IngestionValidationError(
      415,
      'UNSUPPORTED_MIME_TYPE',
      `Unsupported MIME type '${normalizedMime}'. Upload application/pdf or text/plain.`,
    );
  }

  const maxBytes = params.maxUploadMb * 1024 * 1024;
  if (params.size > maxBytes || params.buffer.length > maxBytes) {
    throw new IngestionValidationError(
      413,
      'FILE_TOO_LARGE',
      `File exceeds the maximum allowed size of ${params.maxUploadMb} MB.`,
    );
  }

  if (params.size === 0 || params.buffer.length === 0) {
    throw new IngestionValidationError(422, 'EMPTY_FILE', 'Uploaded file is empty.');
  }

  if (ext === '.pdf') {
    const header = params.buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new IngestionValidationError(
        422,
        'INVALID_PDF_HEADER',
        'File has a .pdf extension but does not contain a valid PDF header.',
      );
    }
  }

  return {
    safeFilename: rawName,
    extension: ext as '.pdf' | '.txt',
    mimeType: ext === '.pdf' ? 'application/pdf' : 'text/plain',
  };
}

export async function extractPagesFromBuffer(
  buffer: Buffer,
  extension: '.pdf' | '.txt',
): Promise<Array<{ pageNumber: number; text: string }>> {
  if (extension === '.txt') {
    const decoded = buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
    if (!decoded) {
      throw new IngestionValidationError(
        422,
        'NO_EXTRACTABLE_TEXT',
        'Text file contains no readable content.',
      );
    }
    // Split on form-feed if present, otherwise treat as logical pages of ~3500 chars
    const rawPages = decoded.includes('\f') ? decoded.split('\f') : [decoded];
    const pages = rawPages
      .map((p, idx) => ({ pageNumber: idx + 1, text: p.trim() }))
      .filter((p) => p.text.length > 0);
    if (pages.length === 0) {
      throw new IngestionValidationError(422, 'NO_EXTRACTABLE_TEXT', 'No readable text found.');
    }
    return pages;
  }

  // PDF extraction page-by-page using unpdf
  try {
    const uint8 = new Uint8Array(buffer);
    const result = await extractText(uint8, { mergePages: false });
    const rawPages = Array.isArray(result.text) ? result.text : [String(result.text || '')];
    const pages = rawPages
      .map((t, idx) => ({ pageNumber: idx + 1, text: String(t || '').replace(/\s+\n/g, '\n').trim() }))
      .filter((p) => p.text.length > 0);

    if (pages.length === 0) {
      throw new IngestionValidationError(
        422,
        'NO_EXTRACTABLE_TEXT',
        'No extractable text was found in this PDF (scanned image-only PDFs require OCR).',
      );
    }
    return pages;
  } catch (err) {
    if (err instanceof IngestionValidationError) throw err;
    throw new IngestionValidationError(
      422,
      'PDF_EXTRACTION_FAILED',
      'Failed to extract readable text from the uploaded PDF.',
    );
  }
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function chunkTextPages(params: {
  pages: Array<{ pageNumber: number; text: string }>;
  documentId: string;
  userId: string;
  filename: string;
  chunkSize: number;
  chunkOverlap: number;
}): DocumentChunkRecord[] {
  const chunkSize = Math.max(150, Math.min(4000, params.chunkSize));
  const overlap = Math.max(0, Math.min(Math.floor(chunkSize * 0.5), params.chunkOverlap));
  const step = Math.max(50, chunkSize - overlap);
  const now = new Date().toISOString();

  const chunks: DocumentChunkRecord[] = [];
  let globalIndex = 0;

  for (const page of params.pages) {
    const clean = page.text.replace(/\s+/g, ' ').trim();
    if (!clean) continue;

    if (clean.length <= chunkSize) {
      chunks.push({
        id: crypto.randomUUID(),
        document_id: params.documentId,
        user_id: params.userId,
        filename: params.filename,
        page_number: page.pageNumber,
        chunk_index: globalIndex++,
        content: clean,
        token_estimate: estimateTokens(clean),
        created_at: now,
      });
      continue;
    }

    let cursor = 0;
    while (cursor < clean.length) {
      let end = Math.min(clean.length, cursor + chunkSize);
      // Prefer snapping to a word boundary when not at end of page
      if (end < clean.length) {
        const lastSpace = clean.lastIndexOf(' ', end);
        if (lastSpace > cursor + Math.floor(chunkSize * 0.5)) {
          end = lastSpace;
        }
      }
      const slice = clean.slice(cursor, end).trim();
      if (slice.length > 0) {
        chunks.push({
          id: crypto.randomUUID(),
          document_id: params.documentId,
          user_id: params.userId,
          filename: params.filename,
          page_number: page.pageNumber,
          chunk_index: globalIndex++,
          content: slice,
          token_estimate: estimateTokens(slice),
          created_at: now,
        });
      }
      if (end >= clean.length) break;
      const nextCursor = Math.max(cursor + 1, end - overlap);
      cursor = nextCursor <= cursor ? cursor + step : nextCursor;
    }
  }

  return chunks;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function buildDocumentRecord(params: {
  id: string;
  userId: string;
  filename: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksum: string;
  storageKey: string;
  pageCount: number;
  chunkCount: number;
  chunkSize: number;
  chunkOverlap: number;
}): DocumentRecord {
  const now = new Date().toISOString();
  return {
    id: params.id,
    user_id: params.userId,
    filename: params.filename,
    mime_type: params.mimeType,
    extension: params.extension,
    size_bytes: params.sizeBytes,
    checksum_sha256: params.checksum,
    storage_key: params.storageKey,
    page_count: params.pageCount,
    chunk_count: params.chunkCount,
    chunk_size: params.chunkSize,
    chunk_overlap: params.chunkOverlap,
    status: 'indexed',
    error_message: null,
    created_at: now,
    updated_at: now,
  };
}
