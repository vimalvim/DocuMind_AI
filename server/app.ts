import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { loadConfig, type AppConfig } from './config.ts';
import {
  buildDocumentRecord,
  chunkTextPages,
  computeSha256,
  extractPagesFromBuffer,
  IngestionValidationError,
  LocalFileStorage,
  type StorageAdapter,
  validateUploadedFile,
} from './ingestion.ts';
import { buildOpenApiSpec } from './openapi.ts';
import { createOrchestrator } from './orchestrator.ts';
import { LexicalBm25Retriever } from './retrieval.ts';
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  hashPassword,
  logSafeEvent,
  requireRole,
  sendError,
  sendSuccess,
  signJwt,
  SlidingWindowRateLimiter,
  verifyPassword,
} from './security.ts';
import { provisionDevDemoUserAndCorpus } from './seed.ts';
import { DataStore, toUserDto } from './store.ts';

const signupSchema = z.object({
  email: z.string().trim().email('Valid email address is required.'),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(80),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include a letter.')
    .regex(/\d/, 'Password must include a number.'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required.'),
  password: z.string().min(1, 'Password is required.'),
});

const chatSchema = z.object({
  query: z.string().trim().min(2, 'Question must be at least 2 characters.').max(2000),
  conversation_id: z.string().uuid().optional().nullable(),
  document_ids: z.array(z.string().uuid()).max(20).optional(),
  top_k: z.number().int().min(1).max(10).optional(),
});

export interface AppDependencies {
  config?: AppConfig;
  store?: DataStore;
  storage?: StorageAdapter;
}

export function createDocuMindApp(deps: AppDependencies = {}) {
  const config = deps.config ?? loadConfig();
  const store = deps.store ?? new DataStore(config.dataFilePath, true);
  const storage = deps.storage ?? new LocalFileStorage(config.storageDir);
  const retriever = new LexicalBm25Retriever(store);
  const orchestrator = createOrchestrator(config, retriever);

  const loginLimiter = new SlidingWindowRateLimiter(
    config.loginRateLimitMax,
    config.rateLimitWindowMs,
  );
  const chatLimiter = new SlidingWindowRateLimiter(
    config.chatRateLimitMax,
    config.rateLimitWindowMs,
  );

  const requireAuth = createAuthMiddleware(config, (id) => store.findUserById(id));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxUploadMb * 1024 * 1024 + 1024, // allow custom 413 check
      files: 1,
    },
  });

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // Request ID + Safe Structured Logging
  app.use((req: Request, res: Response, next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    const incomingId = req.headers['x-request-id'];
    authReq.requestId =
      typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : crypto.randomUUID();
    res.setHeader('X-Request-Id', authReq.requestId);

    const start = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        logSafeEvent({
          requestId: authReq.requestId,
          level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
          message: 'http_request',
          method: req.method,
          path: req.path,
          status: res.statusCode,
          userId: authReq.user?.id,
          durationMs: Date.now() - start,
        });
      }
    });
    next();
  });

  // Health & Readiness
  app.get('/health', (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    return sendSuccess(
      res,
      200,
      {
        status: 'ok',
        service: 'documind-api',
        retrieval_mode: retriever.mode,
        orchestrator: orchestrator.name,
        llm_provider: config.llmProvider,
        dev_demo_enabled: config.enableDevDemo,
        pii_masking_enabled: config.enablePiiMasking,
        defaults: {
          chunk_size: config.defaultChunkSize,
          chunk_overlap: config.defaultChunkOverlap,
          max_upload_mb: config.maxUploadMb,
        },
      },
      authReq.requestId,
    );
  });

  // OpenAPI JSON
  app.get('/openapi.json', (_req: Request, res: Response) => {
    res.json(buildOpenApiSpec());
  });

  // Clean project ZIP archive (excludes node_modules, dist, .env, and secrets)
  app.get('/api/export/project.zip', (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const baseDir = path.resolve(process.cwd());
    const zipPath = path.resolve(baseDir, 'documind-ai-project.zip');
    if (!zipPath.startsWith(baseDir + path.sep) || !fs.existsSync(zipPath)) {
      return sendError(
        res,
        404,
        'ARCHIVE_NOT_FOUND',
        'Project ZIP archive has not been generated yet. Run npm run package:zip.',
        authReq.requestId,
      );
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="documind-ai-project.zip"');
    return res.sendFile(zipPath);
  });

  // Auth Routes
  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        422,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid signup details.',
        authReq.requestId,
        parsed.error.issues,
      );
    }

    const email = parsed.data.email.toLowerCase();
    if (store.findUserByEmail(email)) {
      return sendError(
        res,
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email address already exists.',
        authReq.requestId,
      );
    }

    const user = store.createUser({
      id: crypto.randomUUID(),
      email,
      full_name: parsed.data.full_name,
      role: 'user', // Always enforce standard role on public signup
      password_hash: hashPassword(parsed.data.password),
      created_at: new Date().toISOString(),
    });

    const token = signJwt(
      { sub: user.id, email: user.email, role: user.role },
      config.jwtSecret,
      config.jwtExpiresInSeconds,
    );

    return sendSuccess(
      res,
      201,
      {
        access_token: token,
        token_type: 'bearer',
        expires_in: config.jwtExpiresInSeconds,
        user: toUserDto(user),
      },
      authReq.requestId,
    );
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const clientIp = req.ip || 'unknown';
    const limitCheck = loginLimiter.check(`login:${clientIp}`);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
      return sendError(
        res,
        429,
        'RATE_LIMIT_EXCEEDED',
        `Too many login attempts. Retry after ${limitCheck.retryAfterSeconds} seconds.`,
        authReq.requestId,
      );
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        422,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid login payload.',
        authReq.requestId,
        parsed.error.issues,
      );
    }

    const user = store.findUserByEmail(parsed.data.email);
    if (!user || user.is_demo || !verifyPassword(parsed.data.password, user.password_hash)) {
      return sendError(
        res,
        401,
        'INVALID_CREDENTIALS',
        'Invalid email or password.',
        authReq.requestId,
      );
    }

    const token = signJwt(
      { sub: user.id, email: user.email, role: user.role },
      config.jwtSecret,
      config.jwtExpiresInSeconds,
    );

    return sendSuccess(
      res,
      200,
      {
        access_token: token,
        token_type: 'bearer',
        expires_in: config.jwtExpiresInSeconds,
        user: toUserDto(user),
      },
      authReq.requestId,
    );
  });

  // Dev-only demo sandbox route (disabled when NODE_ENV=production or ENABLE_DEV_DEMO=false)
  app.post('/api/auth/demo', async (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    if (!config.enableDevDemo) {
      return sendError(
        res,
        403,
        'DEMO_DISABLED',
        'Development sandbox login is disabled in production mode.',
        authReq.requestId,
      );
    }

    const user = await provisionDevDemoUserAndCorpus({ store, storage, config });
    const token = signJwt(
      { sub: user.id, email: user.email, role: user.role },
      config.jwtSecret,
      config.jwtExpiresInSeconds,
    );

    return sendSuccess(
      res,
      200,
      {
        access_token: token,
        token_type: 'bearer',
        expires_in: config.jwtExpiresInSeconds,
        user: toUserDto(user),
      },
      authReq.requestId,
    );
  });

  app.get('/api/auth/me', requireAuth as express.RequestHandler, (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    return sendSuccess(res, 200, { user: toUserDto(authReq.user!) }, authReq.requestId);
  });

  app.post('/api/auth/logout', requireAuth as express.RequestHandler, (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    return sendSuccess(res, 200, { logged_out: true }, authReq.requestId);
  });

  // Document Ingestion & Library Routes
  app.post(
    '/api/documents',
    requireAuth as express.RequestHandler,
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: unknown) => {
        const authReq = req as AuthenticatedRequest;
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return sendError(
              res,
              413,
              'FILE_TOO_LARGE',
              `File exceeds the maximum allowed size of ${config.maxUploadMb} MB.`,
              authReq.requestId,
            );
          }
          return sendError(res, 422, 'UPLOAD_ERROR', err.message, authReq.requestId);
        }
        if (err) {
          return next(err);
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      const authReq = req as AuthenticatedRequest;
      const user = authReq.user!;
      const file = req.file;

      if (!file) {
        return sendError(
          res,
          422,
          'MISSING_FILE',
          'Multipart form field "file" is required.',
          authReq.requestId,
        );
      }

      const chunkSizeRaw = Number.parseInt(String(req.body?.chunk_size || ''), 10);
      const chunkOverlapRaw = Number.parseInt(String(req.body?.chunk_overlap || ''), 10);
      const chunkSize = Number.isFinite(chunkSizeRaw) ? chunkSizeRaw : config.defaultChunkSize;
      const chunkOverlap = Number.isFinite(chunkOverlapRaw)
        ? chunkOverlapRaw
        : config.defaultChunkOverlap;

      if (chunkSize < 150 || chunkSize > 4000) {
        return sendError(
          res,
          422,
          'INVALID_CHUNK_SIZE',
          'chunk_size must be between 150 and 4000 characters.',
          authReq.requestId,
        );
      }
      if (chunkOverlap < 0 || chunkOverlap >= chunkSize) {
        return sendError(
          res,
          422,
          'INVALID_CHUNK_OVERLAP',
          'chunk_overlap must be >= 0 and strictly less than chunk_size.',
          authReq.requestId,
        );
      }

      try {
        const validated = validateUploadedFile({
          originalname: file.originalname,
          mimetype: file.mimetype,
          size: file.size,
          buffer: file.buffer,
          maxUploadMb: config.maxUploadMb,
        });

        const checksum = computeSha256(file.buffer);
        const duplicate = store.findDocumentByChecksumForUser(user.id, checksum);
        if (duplicate) {
          return sendError(
            res,
            409,
            'DUPLICATE_DOCUMENT',
            `This file has already been ingested as "${duplicate.filename}".`,
            authReq.requestId,
            { existing_document: duplicate },
          );
        }

        const pages = await extractPagesFromBuffer(file.buffer, validated.extension);
        const docId = crypto.randomUUID();
        const storageKey = `${user.id}/${docId}-${validated.safeFilename}`;
        await storage.save(user.id, storageKey, file.buffer);

        const chunks = chunkTextPages({
          pages,
          documentId: docId,
          userId: user.id,
          filename: validated.safeFilename,
          chunkSize,
          chunkOverlap,
        });

        const doc = buildDocumentRecord({
          id: docId,
          userId: user.id,
          filename: validated.safeFilename,
          mimeType: validated.mimeType,
          extension: validated.extension,
          sizeBytes: file.size,
          checksum,
          storageKey,
          pageCount: pages.length,
          chunkCount: chunks.length,
          chunkSize,
          chunkOverlap,
        });

        store.createDocumentWithChunks(doc, chunks);
        return sendSuccess(res, 201, { document: doc }, authReq.requestId);
      } catch (err) {
        if (err instanceof IngestionValidationError) {
          return sendError(res, err.statusCode, err.code, err.message, authReq.requestId);
        }
        return sendError(
          res,
          500,
          'INGESTION_FAILED',
          'Unexpected error during document ingestion.',
          authReq.requestId,
        );
      }
    },
  );

  app.get('/api/documents', requireAuth as express.RequestHandler, (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '12'), 10) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    const result = store.listDocumentsForUser(authReq.user!.id, { page, limit, search, status });
    const totalPages = Math.max(1, Math.ceil(result.total / limit));

    return sendSuccess(
      res,
      200,
      { documents: result.items },
      authReq.requestId,
      { page, limit, total: result.total, total_pages: totalPages },
    );
  });

  app.get('/api/documents/:id', requireAuth as express.RequestHandler, (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const doc = store.getDocumentForUser(authReq.user!.id, String(req.params.id));
    if (!doc) {
      return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found.', authReq.requestId);
    }
    const chunks = store.getChunksForDocument(authReq.user!.id, doc.id);
    return sendSuccess(res, 200, { document: doc, chunks }, authReq.requestId);
  });

  app.get(
    '/api/documents/:id/status',
    requireAuth as express.RequestHandler,
    (req: Request, res: Response) => {
      const authReq = req as AuthenticatedRequest;
      const doc = store.getDocumentForUser(authReq.user!.id, String(req.params.id));
      if (!doc) {
        return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found.', authReq.requestId);
      }
      return sendSuccess(
        res,
        200,
        {
          id: doc.id,
          filename: doc.filename,
          status: doc.status,
          page_count: doc.page_count,
          chunk_count: doc.chunk_count,
          checksum_sha256: doc.checksum_sha256,
          error_message: doc.error_message,
          retrieval_mode: retriever.mode,
          updated_at: doc.updated_at,
        },
        authReq.requestId,
      );
    },
  );

  app.delete(
    '/api/documents/:id',
    requireAuth as express.RequestHandler,
    async (req: Request, res: Response) => {
      const authReq = req as AuthenticatedRequest;
      const deleted = store.deleteDocumentForUser(authReq.user!.id, String(req.params.id));
      if (!deleted) {
        return sendError(res, 404, 'DOCUMENT_NOT_FOUND', 'Document not found.', authReq.requestId);
      }
      await storage.delete(deleted.storage_key);
      return sendSuccess(
        res,
        200,
        { deleted: true, document_id: deleted.id },
        authReq.requestId,
      );
    },
  );

  // RAG Chat & Conversations
  app.post('/api/chat', requireAuth as express.RequestHandler, async (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const user = authReq.user!;

    const limitCheck = chatLimiter.check(`chat:${user.id}`);
    if (!limitCheck.allowed) {
      res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
      return sendError(
        res,
        429,
        'RATE_LIMIT_EXCEEDED',
        `Chat rate limit reached. Retry after ${limitCheck.retryAfterSeconds} seconds.`,
        authReq.requestId,
      );
    }

    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        422,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Invalid chat request.',
        authReq.requestId,
        parsed.error.issues,
      );
    }

    let conversation = parsed.data.conversation_id
      ? store.getConversationForUser(user.id, parsed.data.conversation_id)
      : undefined;

    if (parsed.data.conversation_id && !conversation) {
      return sendError(
        res,
        404,
        'CONVERSATION_NOT_FOUND',
        'Conversation not found in your workspace.',
        authReq.requestId,
      );
    }

    // Verify all requested document_ids belong strictly to authenticated user
    if (parsed.data.document_ids && parsed.data.document_ids.length > 0) {
      for (const docId of parsed.data.document_ids) {
        if (!store.getDocumentForUser(user.id, docId)) {
          return sendError(
            res,
            404,
            'DOCUMENT_NOT_FOUND',
            `Document ${docId} was not found in your workspace.`,
            authReq.requestId,
          );
        }
      }
    }

    const now = new Date().toISOString();
    if (!conversation) {
      conversation = store.createConversation({
        id: crypto.randomUUID(),
        user_id: user.id,
        title: parsed.data.query.slice(0, 72),
        created_at: now,
        updated_at: now,
      });
    }

    const ragResult = await orchestrator.run({
      userId: user.id,
      query: parsed.data.query,
      documentIds: parsed.data.document_ids,
      topK: parsed.data.top_k,
    });

    const userMsg = {
      id: crypto.randomUUID(),
      conversation_id: conversation.id,
      user_id: user.id,
      role: 'user' as const,
      content: parsed.data.query,
      citations: [],
      tool_calls: [],
      created_at: new Date().toISOString(),
    };
    store.addMessage(userMsg);

    const assistantMsg = {
      id: crypto.randomUUID(),
      conversation_id: conversation.id,
      user_id: user.id,
      role: 'assistant' as const,
      content: ragResult.answer,
      citations: ragResult.citations,
      tool_calls: ragResult.toolCalls,
      guardrail_report: ragResult.guardrailReport,
      retrieval_mode: ragResult.retrievalMode,
      orchestrator: ragResult.orchestrator,
      llm_provider: ragResult.llmProvider,
      created_at: new Date(Date.now() + 1).toISOString(),
    };
    store.addMessage(assistantMsg);

    return sendSuccess(
      res,
      200,
      {
        conversation_id: conversation.id,
        message: assistantMsg,
        answer: ragResult.answer,
        citations: ragResult.citations,
        tool_calls: ragResult.toolCalls,
        guardrail_report: ragResult.guardrailReport,
        retrieval_mode: ragResult.retrievalMode,
        orchestrator: ragResult.orchestrator,
        llm_provider: ragResult.llmProvider,
      },
      authReq.requestId,
    );
  });

  app.get(
    '/api/conversations',
    requireAuth as express.RequestHandler,
    (req: Request, res: Response) => {
      const authReq = req as AuthenticatedRequest;
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || '20'), 10) || 20));
      const result = store.listConversationsForUser(authReq.user!.id, { page, limit });
      const totalPages = Math.max(1, Math.ceil(result.total / limit));

      return sendSuccess(
        res,
        200,
        { conversations: result.items },
        authReq.requestId,
        { page, limit, total: result.total, total_pages: totalPages },
      );
    },
  );

  app.get(
    '/api/conversations/:id',
    requireAuth as express.RequestHandler,
    (req: Request, res: Response) => {
      const authReq = req as AuthenticatedRequest;
      const conv = store.getConversationForUser(authReq.user!.id, String(req.params.id));
      if (!conv) {
        return sendError(
          res,
          404,
          'CONVERSATION_NOT_FOUND',
          'Conversation not found.',
          authReq.requestId,
        );
      }
      const messages = store.getMessagesForConversation(authReq.user!.id, conv.id);
      return sendSuccess(res, 200, { conversation: conv, messages }, authReq.requestId);
    },
  );

  // Admin-only RBAC verification route
  app.get(
    '/api/admin/audit',
    requireAuth as express.RequestHandler,
    requireRole('admin') as express.RequestHandler,
    (req: Request, res: Response) => {
      const authReq = req as AuthenticatedRequest;
      return sendSuccess(
        res,
        200,
        {
          summary: store.getPlatformSummary(),
          note: 'Aggregate counts only. Raw tenant document content and PII are never exposed.',
        },
        authReq.requestId,
      );
    },
  );

  // Unknown API routes -> JSON 404
  app.use('/api', (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    return sendError(
      res,
      404,
      'ROUTE_NOT_FOUND',
      `Endpoint ${req.method} ${req.originalUrl} does not exist.`,
      authReq.requestId,
    );
  });

  // Global error handler
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    const message = err instanceof Error ? err.message : 'Internal server error.';
    if (err instanceof SyntaxError && 'body' in err) {
      return sendError(res, 400, 'MALFORMED_JSON', 'Invalid JSON request body.', authReq.requestId);
    }
    logSafeEvent({
      requestId: authReq.requestId || 'unknown',
      level: 'error',
      message: 'unhandled_server_error',
      method: req.method,
      path: req.path,
      status: 500,
    });
    return sendError(
      res,
      500,
      'INTERNAL_SERVER_ERROR',
      config.nodeEnv === 'production' ? 'An unexpected error occurred.' : message,
      authReq.requestId || crypto.randomUUID(),
    );
  });

  return { app, config, store, storage, loginLimiter, chatLimiter };
}
