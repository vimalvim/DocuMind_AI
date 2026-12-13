import fs from 'fs';
import path from 'path';
import type {
  ChatMessageRecord,
  ConversationRecord,
  DocumentChunkRecord,
  DocumentRecord,
  UserDto,
  UserRecord,
} from './types.ts';

interface PersistedData {
  users: UserRecord[];
  documents: DocumentRecord[];
  chunks: DocumentChunkRecord[];
  conversations: ConversationRecord[];
  messages: ChatMessageRecord[];
}

const EMPTY_DATA: PersistedData = {
  users: [],
  documents: [],
  chunks: [],
  conversations: [],
  messages: [],
};

export function toUserDto(user: UserRecord): UserDto {
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    created_at: user.created_at,
    ...(user.is_demo ? { is_demo: true } : {}),
  };
}

export class DataStore {
  private data: PersistedData;

  constructor(private readonly filePath: string, private readonly persistToDisk = true) {
    this.data = this.load();
  }

  private load(): PersistedData {
    if (!this.persistToDisk) {
      return structuredClone(EMPTY_DATA);
    }
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(this.filePath)) {
        return structuredClone(EMPTY_DATA);
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedData>;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    } catch {
      return structuredClone(EMPTY_DATA);
    }
  }

  private save(): void {
    if (!this.persistToDisk) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  clear(): void {
    this.data = structuredClone(EMPTY_DATA);
    this.save();
  }

  // Users
  createUser(user: UserRecord): UserRecord {
    this.data.users.push(user);
    this.save();
    return user;
  }

  findUserByEmail(email: string): UserRecord | undefined {
    const normalized = email.trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === normalized);
  }

  findUserById(id: string): UserRecord | undefined {
    return this.data.users.find((u) => u.id === id);
  }

  // Documents (strictly user-scoped)
  findDocumentByChecksumForUser(userId: string, checksum: string): DocumentRecord | undefined {
    return this.data.documents.find(
      (d) => d.user_id === userId && d.checksum_sha256 === checksum,
    );
  }

  createDocumentWithChunks(doc: DocumentRecord, chunks: DocumentChunkRecord[]): void {
    this.data.documents.push(doc);
    this.data.chunks.push(...chunks);
    this.save();
  }

  listDocumentsForUser(
    userId: string,
    opts: { page: number; limit: number; search?: string; status?: string },
  ): { items: DocumentRecord[]; total: number } {
    let filtered = this.data.documents.filter((d) => d.user_id === userId);
    if (opts.status && opts.status !== 'all') {
      filtered = filtered.filter((d) => d.status === opts.status);
    }
    if (opts.search && opts.search.trim()) {
      const q = opts.search.trim().toLowerCase();
      filtered = filtered.filter((d) => d.filename.toLowerCase().includes(q));
    }
    filtered.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const total = filtered.length;
    const start = (opts.page - 1) * opts.limit;
    return {
      items: filtered.slice(start, start + opts.limit),
      total,
    };
  }

  getDocumentForUser(userId: string, docId: string): DocumentRecord | undefined {
    return this.data.documents.find((d) => d.id === docId && d.user_id === userId);
  }

  getChunksForDocument(userId: string, docId: string): DocumentChunkRecord[] {
    return this.data.chunks
      .filter((c) => c.user_id === userId && c.document_id === docId)
      .sort((a, b) => a.chunk_index - b.chunk_index);
  }

  getAllChunksForUser(userId: string, documentIds?: string[]): DocumentChunkRecord[] {
    const idSet = documentIds && documentIds.length > 0 ? new Set(documentIds) : null;
    return this.data.chunks.filter(
      (c) => c.user_id === userId && (!idSet || idSet.has(c.document_id)),
    );
  }

  deleteDocumentForUser(userId: string, docId: string): DocumentRecord | null {
    const doc = this.getDocumentForUser(userId, docId);
    if (!doc) return null;
    this.data.documents = this.data.documents.filter(
      (d) => !(d.id === docId && d.user_id === userId),
    );
    this.data.chunks = this.data.chunks.filter(
      (c) => !(c.document_id === docId && c.user_id === userId),
    );
    this.save();
    return doc;
  }

  // Conversations & Messages (strictly user-scoped)
  createConversation(conv: ConversationRecord): ConversationRecord {
    this.data.conversations.push(conv);
    this.save();
    return conv;
  }

  getConversationForUser(userId: string, convId: string): ConversationRecord | undefined {
    return this.data.conversations.find((c) => c.id === convId && c.user_id === userId);
  }

  listConversationsForUser(
    userId: string,
    opts: { page: number; limit: number },
  ): { items: Array<ConversationRecord & { message_count: number; last_message_preview: string }>; total: number } {
    const filtered = this.data.conversations
      .filter((c) => c.user_id === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const total = filtered.length;
    const start = (opts.page - 1) * opts.limit;
    const items = filtered.slice(start, start + opts.limit).map((conv) => {
      const msgs = this.data.messages
        .filter((m) => m.conversation_id === conv.id && m.user_id === userId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      const last = msgs[msgs.length - 1];
      return {
        ...conv,
        message_count: msgs.length,
        last_message_preview: last ? last.content.slice(0, 120) : '',
      };
    });
    return { items, total };
  }

  getMessagesForConversation(userId: string, convId: string): ChatMessageRecord[] {
    return this.data.messages
      .filter((m) => m.conversation_id === convId && m.user_id === userId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  addMessage(msg: ChatMessageRecord): void {
    this.data.messages.push(msg);
    const conv = this.data.conversations.find(
      (c) => c.id === msg.conversation_id && c.user_id === msg.user_id,
    );
    if (conv) {
      conv.updated_at = msg.created_at;
    }
    this.save();
  }

  // Admin aggregate summary (never leaks raw document text or PII)
  getPlatformSummary() {
    return {
      total_users: this.data.users.length,
      total_documents: this.data.documents.length,
      total_chunks: this.data.chunks.length,
      total_conversations: this.data.conversations.length,
      total_messages: this.data.messages.length,
    };
  }
}
