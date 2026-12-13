export function buildOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'DocuMind AI — Enterprise Document Intelligence API',
      version: '1.0.0',
      description:
        'Tenant-isolated RAG platform with PDF/TXT ingestion, configurable chunking, BM25/OpenSearch retrieval, PII guardrails, and verifiable source citations.',
    },
    servers: [{ url: '/', description: 'Current workspace origin' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    paths: {
      '/health': {
        get: {
          summary: 'Service health and readiness check',
          responses: { '200': { description: 'Healthy service status and active adapters' } },
        },
      },
      '/api/auth/signup': {
        post: {
          summary: 'Register a new tenant account',
          responses: {
            '201': { description: 'User created with JWT access token' },
            '409': { description: 'Email already registered' },
            '422': { description: 'Validation error' },
          },
        },
      },
      '/api/auth/login': {
        post: {
          summary: 'Authenticate and receive JWT access token',
          responses: {
            '200': { description: 'Authenticated user and JWT token' },
            '401': { description: 'Invalid credentials' },
            '422': { description: 'Validation error' },
            '429': { description: 'Rate limit exceeded (includes Retry-After header)' },
          },
        },
      },
      '/api/auth/me': {
        get: {
          summary: 'Get authenticated user profile',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Current user DTO' },
            '401': { description: 'Missing or invalid JWT' },
          },
        },
      },
      '/api/auth/logout': {
        post: {
          summary: 'End client session',
          security: [{ bearerAuth: [] }],
          responses: { '200': { description: 'Session terminated' } },
        },
      },
      '/api/documents': {
        post: {
          summary: 'Upload and ingest a PDF or TXT document',
          security: [{ bearerAuth: [] }],
          responses: {
            '201': { description: 'Document ingested and chunked' },
            '401': { description: 'Unauthorized' },
            '409': { description: 'Duplicate document checksum for this user' },
            '413': { description: 'File exceeds maximum upload limit' },
            '415': { description: 'Unsupported file extension or MIME type' },
            '422': { description: 'Empty file or unreadable content' },
          },
        },
        get: {
          summary: 'List authenticated user documents with pagination and search',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Paginated list of user documents' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/documents/{id}': {
        get: {
          summary: 'Get document metadata and extracted chunks for authenticated owner',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Document detail with chunk previews' },
            '401': { description: 'Unauthorized' },
            '404': { description: 'Document not found in user workspace' },
          },
        },
        delete: {
          summary: 'Delete document, stored file, and indexed chunks',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Document deleted' },
            '401': { description: 'Unauthorized' },
            '404': { description: 'Document not found in user workspace' },
          },
        },
      },
      '/api/documents/{id}/status': {
        get: {
          summary: 'Get document ingestion status and chunking telemetry',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Ingestion status payload' },
            '401': { description: 'Unauthorized' },
            '404': { description: 'Document not found' },
          },
        },
      },
      '/api/chat': {
        post: {
          summary: 'Ask a grounded question against authenticated user documents',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Grounded answer, citations, tool trace, and guardrail report' },
            '401': { description: 'Unauthorized' },
            '422': { description: 'Invalid query payload' },
            '429': { description: 'Rate limit exceeded (includes Retry-After header)' },
          },
        },
      },
      '/api/conversations': {
        get: {
          summary: 'List authenticated user conversation threads',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Paginated conversation list' },
            '401': { description: 'Unauthorized' },
          },
        },
      },
      '/api/conversations/{id}': {
        get: {
          summary: 'Get conversation messages and citations for authenticated owner',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Conversation thread and message history' },
            '401': { description: 'Unauthorized' },
            '404': { description: 'Conversation not found' },
          },
        },
      },
      '/api/admin/audit': {
        get: {
          summary: 'Admin-only aggregate platform metrics (RBAC demonstration)',
          security: [{ bearerAuth: [] }],
          responses: {
            '200': { description: 'Aggregate counts without raw tenant content' },
            '401': { description: 'Unauthorized' },
            '403': { description: 'Forbidden — admin role required' },
          },
        },
      },
    },
  };
}
