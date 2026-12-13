import crypto from 'crypto';
import type { AppConfig } from './config.ts';
import {
  buildDocumentRecord,
  chunkTextPages,
  computeSha256,
  type StorageAdapter,
} from './ingestion.ts';
import type { DataStore } from './store.ts';
import type { UserRecord } from './types.ts';

const DEMO_DOCUMENTS = [
  {
    filename: 'Enterprise_Security_and_Data_Governance_Policy.txt',
    pages: [
      {
        pageNumber: 1,
        text: [
          'ACME ENTERPRISE INFORMATION SECURITY & DATA GOVERNANCE POLICY (Revision 3.2)',
          '1. Purpose and Scope: This policy establishes mandatory security controls for all corporate document repositories, retrieval-augmented generation (RAG) pipelines, and internal knowledge assistants operated by Acme Global Operations.',
          '2. Authentication and Access Control: All API endpoints require short-lived JSON Web Tokens (JWT) signed with HMAC-SHA256 or asymmetric RS256 keys. Passwords must be hashed using a memory-hard or salted key-derivation function (scrypt, Argon2id, or bcrypt with work factor >= 12). Role-Based Access Control (RBAC) enforces separation between standard analysts (user) and platform administrators (admin).',
          '3. Tenant Isolation: Every uploaded document, extracted chunk, embedding vector, and conversation history record must carry an immutable server-derived user_id ownership key. Client-supplied user identifiers in request payloads or query parameters must never override the authenticated token subject.',
        ].join('\n'),
      },
      {
        pageNumber: 2,
        text: [
          '4. Data Retention and Privacy Guardrails: Sensitive personal data including email addresses, telephone numbers, Social Security Numbers, and API credentials must be masked prior to outbound LLM transmission. Logs must never record raw document text, authentication tokens, passwords, or unmasked PII.',
          '5. Incident Response SLA: Critical security incidents (Severity 1) involving suspected unauthorized access must be escalated to the Security Operations Center within 15 minutes of detection, with initial containment completed within 60 minutes. Quarterly penetration testing and dependency vulnerability audits are mandatory before production release.',
          '6. Approved Document Formats: The ingestion pipeline accepts PDF (.pdf) and plain text (.txt) files up to 10 MB per upload. Duplicate files are detected via SHA-256 content checksums to ensure idempotent indexing.',
        ].join('\n'),
      },
    ],
  },
  {
    filename: 'Cloud_Reliability_and_RAG_Operations_Runbook.txt',
    pages: [
      {
        pageNumber: 1,
        text: [
          'CLOUD PLATFORM RELIABILITY & RAG OPERATIONS RUNBOOK',
          '1. Ingestion Chunking Standard: Documents are segmented using a default chunk_size of 700 characters and a chunk_overlap of 120 characters to preserve cross-sentence context across boundaries. Each chunk retains filename, page_number, document_id, chunk_index, and user_id metadata for verifiable citation rendering.',
          '2. Retrieval Threshold & Grounding Policy: Retrieval queries request the top-5 matching chunks within a 2,400-token context budget. If the highest relevance score falls below 0.18, the assistant must refuse to speculate and return an explicit insufficient-evidence response.',
          '3. Rate Limiting & Service Protection: Login endpoints enforce a strict threshold of 10 attempts per minute per IP, while chat inference routes enforce 25 requests per minute per authenticated user. Exceeded limits return HTTP 429 Too Many Requests with an explicit Retry-After header.',
        ].join('\n'),
      },
      {
        pageNumber: 2,
        text: [
          '4. Service Level Objectives (SLOs): Availability target for the API gateway and document search service is 99.9% monthly uptime. P95 retrieval latency target is under 450 milliseconds for indexed workspaces up to 50,000 chunks.',
          '5. Disaster Recovery: MySQL 8 transactional databases require automated daily snapshots with point-in-time recovery (PITR) enabled and a Recovery Point Objective (RPO) of 5 minutes. OpenSearch vector indices can be rebuilt deterministically from the persisted document_chunks table in MySQL.',
        ].join('\n'),
      },
    ],
  },
];

export async function provisionDevDemoUserAndCorpus(params: {
  store: DataStore;
  storage: StorageAdapter;
  config: AppConfig;
}): Promise<UserRecord> {
  const demoEmail = 'analyst@documind.local';
  let user = params.store.findUserByEmail(demoEmail);

  if (!user) {
    user = params.store.createUser({
      id: crypto.randomUUID(),
      email: demoEmail,
      full_name: 'Elena Vance (Sandbox Analyst)',
      role: 'user',
      password_hash: 'dev-demo-session-only',
      created_at: new Date().toISOString(),
      is_demo: true,
    });
  }

  const existingDocs = params.store.listDocumentsForUser(user.id, { page: 1, limit: 10 });
  if (existingDocs.total === 0) {
    for (const sample of DEMO_DOCUMENTS) {
      const fullText = sample.pages.map((p) => p.text).join('\f');
      const buf = Buffer.from(fullText, 'utf8');
      const checksum = computeSha256(buf);
      const docId = crypto.randomUUID();
      const storageKey = `${user.id}/${docId}-${sample.filename}`;
      await params.storage.save(user.id, storageKey, buf);

      const chunks = chunkTextPages({
        pages: sample.pages,
        documentId: docId,
        userId: user.id,
        filename: sample.filename,
        chunkSize: params.config.defaultChunkSize,
        chunkOverlap: params.config.defaultChunkOverlap,
      });

      const doc = buildDocumentRecord({
        id: docId,
        userId: user.id,
        filename: sample.filename,
        mimeType: 'text/plain',
        extension: '.txt',
        sizeBytes: buf.length,
        checksum,
        storageKey,
        pageCount: sample.pages.length,
        chunkCount: chunks.length,
        chunkSize: params.config.defaultChunkSize,
        chunkOverlap: params.config.defaultChunkOverlap,
      });

      params.store.createDocumentWithChunks(doc, chunks);
    }
  }

  return user;
}
